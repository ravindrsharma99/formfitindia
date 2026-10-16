"""Job-queue endpoints (Phase 2)."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, File, Form, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.deps import get_optional_user, require_session
from app.core.exceptions import NotFoundError, ValidationError
from app.models.user import User
from app.schemas.jobs import JobStatus, QueueableTool
from app.services import job_service, job_tasks
from app.utils.uploads import read_upload

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("/tools", response_model=list[QueueableTool])
async def queueable_tools() -> list[QueueableTool]:
    return [
        QueueableTool(id=tool_id, name=name, accepts=accepts)
        for tool_id, (name, accepts, _handler) in job_tasks.TASKS.items()
    ]


@router.post("", response_model=JobStatus, status_code=202)
async def create_job(
    tool_id: str = Form(...),
    params: str = Form("{}"),
    files: list[UploadFile] = File(...),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(require_session),
) -> JobStatus:
    try:
        parsed = json.loads(params or "{}")
    except json.JSONDecodeError as exc:
        raise ValidationError("params must be valid JSON.") from exc
    if not isinstance(parsed, dict):
        raise ValidationError("params must be a JSON object.")

    payloads: list[tuple[str, bytes]] = []
    for upload in files:
        data = await read_upload(upload)
        payloads.append((upload.filename or "input", data))

    job = job_service.enqueue(
        db,
        tool_id=tool_id,
        inputs=payloads,
        params=parsed,
        user_id=user.id if user else None,
    )
    return JobStatus.model_validate(job)


@router.get("/{job_id}", response_model=JobStatus)
async def get_job(job_id: str, db: Session = Depends(require_session)) -> JobStatus:
    job = job_service.get(db, job_id)
    if job is None:
        raise NotFoundError("Job not found.")
    return JobStatus.model_validate(job)


@router.get("/{job_id}/result")
async def get_result(job_id: str, db: Session = Depends(require_session)) -> Response:
    job = job_service.get(db, job_id)
    if job is None:
        raise NotFoundError("Job not found.")
    data = job_service.read_result(job)
    if data is None:
        raise NotFoundError("The result is not ready or has expired.")
    filename = job.result_filename or "formfit-result"
    return Response(
        content=data,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
