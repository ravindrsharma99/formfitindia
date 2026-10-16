"""Saved-history service (Phase 2, opt-in).

Metadata is always stored for opted-in users. Output bytes are only written to
short-lived temp storage when ``HISTORY_STORE_OUTPUTS`` is enabled, and are
deleted after the retention window.
"""
from __future__ import annotations

from datetime import timedelta
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.storage import storage
from app.models.history import ProcessingRecord, utcnow
from app.models.user import User


def _expiry():
    return utcnow() + timedelta(hours=settings.history_retention_hours)


def _as_aware(value):
    """SQLite returns naive datetimes; treat them as UTC for comparisons."""
    if value is None:
        return None
    if value.tzinfo is None:
        from datetime import timezone

        return value.replace(tzinfo=timezone.utc)
    return value


def add_record(
    db: Session,
    *,
    user: User,
    tool_id: str,
    status: str = "success",
    original_filename: str | None = None,
    result_filename: str | None = None,
    result_size: int | None = None,
    error_message: str | None = None,
    output_bytes: bytes | None = None,
    output_suffix: str = "",
) -> ProcessingRecord:
    """Create a history record, optionally persisting the output briefly."""
    output_path: str | None = None
    if (
        status == "success"
        and output_bytes
        and settings.history_store_outputs
        and user.save_history
    ):
        stored = storage.write_bytes(output_bytes, output_suffix)
        output_path = str(stored.path)

    record = ProcessingRecord(
        user_id=user.id,
        tool_id=tool_id,
        status=status,
        original_filename=original_filename,
        result_filename=result_filename,
        result_size=result_size if result_size is not None else (len(output_bytes) if output_bytes else None),
        error_message=error_message,
        output_path=output_path,
        expires_at=_expiry() if output_path else None,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def list_records(db: Session, user_id: int, *, limit: int = 50, offset: int = 0) -> tuple[list[ProcessingRecord], int]:
    base = select(ProcessingRecord).where(ProcessingRecord.user_id == user_id)
    rows = (
        db.execute(base.order_by(ProcessingRecord.created_at.desc()).limit(limit).offset(offset))
        .scalars()
        .all()
    )
    total = len(db.execute(base).scalars().all())
    return list(rows), total


def get_record(db: Session, user_id: int, record_id: int) -> ProcessingRecord | None:
    record = db.get(ProcessingRecord, record_id)
    if record is None or record.user_id != user_id:
        return None
    return record


def is_downloadable(record: ProcessingRecord) -> bool:
    if not record.output_path:
        return False
    expires_at = _as_aware(record.expires_at)
    if expires_at is not None and expires_at < utcnow():
        return False
    return Path(record.output_path).exists()


def read_output(record: ProcessingRecord) -> bytes | None:
    if not is_downloadable(record) or record.output_path is None:
        return None
    try:
        return Path(record.output_path).read_bytes()
    except OSError:
        return None


def delete_record(db: Session, user_id: int, record_id: int) -> bool:
    record = get_record(db, user_id, record_id)
    if record is None:
        return False
    if record.output_path:
        storage.cleanup([Path(record.output_path)])
    db.delete(record)
    db.commit()
    return True


def prune_expired(db: Session) -> int:
    """Remove records whose stored output has expired."""
    now = utcnow()
    rows = (
        db.execute(
            select(ProcessingRecord).where(
                ProcessingRecord.output_path.is_not(None),
                ProcessingRecord.expires_at.is_not(None),
                ProcessingRecord.expires_at < now,
            )
        )
        .scalars()
        .all()
    )
    for record in rows:
        if record.output_path:
            storage.cleanup([Path(record.output_path)])
        record.output_path = None
        record.expires_at = None
    if rows:
        db.commit()
    return len(rows)
