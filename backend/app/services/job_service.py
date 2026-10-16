"""Job queue service (Phase 2).

Jobs are persisted (so they survive a restart) and processed by an in-process
worker with bounded concurrency. Inputs and results live in temp storage and are
swept on a TTL.
"""
from __future__ import annotations

import io
import json
import uuid
import zipfile
from datetime import timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import ValidationError
from app.core.storage import storage
from app.models.job import Job, utcnow
from app.services import job_tasks


def enqueue(
    db: Session,
    *,
    tool_id: str,
    inputs: list[tuple[str, bytes]],
    params: dict,
    user_id: int | None = None,
) -> Job:
    if not job_tasks.is_supported(tool_id):
        raise ValidationError(f"'{tool_id}' is not a queueable tool.")
    if not inputs:
        raise ValidationError("At least one input file is required.")

    stored = []
    for name, data in inputs:
        temp = storage.write_bytes(data, Path(name).suffix)
        stored.append({"name": name, "path": str(temp.path)})

    job = Job(
        id=uuid.uuid4().hex,
        user_id=user_id,
        tool_id=tool_id,
        status="queued",
        progress=0,
        inputs=json.dumps(stored),
        params=json.dumps(params),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def get(db: Session, job_id: str) -> Job | None:
    return db.get(Job, job_id)


def _load_inputs(job: Job) -> list[tuple[str, bytes]]:
    entries = json.loads(job.inputs or "[]")
    inputs: list[tuple[str, bytes]] = []
    for entry in entries:
        path = Path(entry["path"])
        if path.exists():
            inputs.append((entry["name"], path.read_bytes()))
    return inputs


def _cleanup_inputs(job: Job) -> None:
    entries = json.loads(job.inputs or "[]")
    storage.cleanup([Path(e["path"]) for e in entries])


def _pack(outputs: list[tuple[str, bytes]]) -> tuple[str, bytes]:
    if len(outputs) == 1:
        return outputs[0]
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in outputs:
            archive.writestr(name, data)
    return "formfit-result.zip", buffer.getvalue()


def process_job(db: Session, job: Job) -> None:
    """Run a single job to completion, recording success or failure."""
    handler = job_tasks.get_handler(job.tool_id)
    if handler is None:
        job.status = "error"
        job.error_message = f"Unknown tool '{job.tool_id}'."
        db.commit()
        return

    job.status = "processing"
    job.progress = 10
    db.commit()
    try:
        inputs = _load_inputs(job)
        params = json.loads(job.params or "{}")
        outputs = handler(inputs, params)
        filename, data = _pack(outputs)
        stored = storage.write_bytes(data, Path(filename).suffix)
        job.result_path = str(stored.path)
        job.result_filename = filename
        job.result_size = len(data)
        job.status = "done"
        job.progress = 100
        job.expires_at = utcnow() + timedelta(seconds=settings.job_result_ttl_seconds)
    except Exception as exc:  # noqa: BLE001 - report any failure to the client
        job.status = "error"
        job.error_message = str(exc) or "Processing failed."
        job.progress = 0
    finally:
        _cleanup_inputs(job)
        db.commit()


def process_pending(db: Session, limit: int = 5) -> int:
    jobs = (
        db.execute(select(Job).where(Job.status == "queued").order_by(Job.created_at).limit(limit))
        .scalars()
        .all()
    )
    for job in jobs:
        process_job(db, job)
    return len(jobs)


def read_result(job: Job) -> bytes | None:
    if job.status != "done" or not job.result_path:
        return None
    path = Path(job.result_path)
    if not path.exists():
        return None
    return path.read_bytes()


def cleanup_expired(db: Session) -> int:
    now = utcnow()
    jobs = (
        db.execute(
            select(Job).where(
                Job.result_path.is_not(None),
                Job.expires_at.is_not(None),
                Job.expires_at < now,
            )
        )
        .scalars()
        .all()
    )
    for job in jobs:
        if job.result_path:
            storage.cleanup([Path(job.result_path)])
        job.result_path = None
        job.result_filename = None
    if jobs:
        db.commit()
    return len(jobs)
