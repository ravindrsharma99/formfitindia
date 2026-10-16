"""Saved-history and usage-analytics endpoints (Phase 2)."""
from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_session
from app.core.exceptions import NotFoundError, ValidationError
from app.models.user import User
from app.schemas.history import AnalyticsEntry, AnalyticsResponse, HistoryItem, HistoryList
from app.services import history_service, usage_service
from app.utils.uploads import read_upload

router = APIRouter(prefix="/history", tags=["history"])


def _to_item(record) -> HistoryItem:
    item = HistoryItem.model_validate(record)
    item.downloadable = history_service.is_downloadable(record)
    return item


@router.post("", response_model=HistoryItem, status_code=201)
async def create_record(
    tool_id: str = Form(...),
    status: str = Form("success"),
    original_filename: str | None = Form(None),
    result_filename: str | None = Form(None),
    error_message: str | None = Form(None),
    file: UploadFile | None = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(require_session),
) -> HistoryItem:
    if status not in ("success", "error"):
        raise ValidationError("Status must be 'success' or 'error'.")
    if not tool_id.strip():
        raise ValidationError("tool_id is required.")

    output_bytes = None
    output_suffix = ""
    if file is not None and status == "success":
        output_bytes = await read_upload(file)
        output_suffix = Path(result_filename or file.filename or "").suffix

    record = history_service.add_record(
        db,
        user=user,
        tool_id=tool_id.strip(),
        status=status,
        original_filename=original_filename,
        result_filename=result_filename,
        error_message=error_message,
        output_bytes=output_bytes,
        output_suffix=output_suffix,
    )
    return _to_item(record)


@router.get("", response_model=HistoryList)
async def list_history(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(require_session),
) -> HistoryList:
    records, total = history_service.list_records(db, user.id, limit=limit, offset=offset)
    return HistoryList(items=[_to_item(r) for r in records], total=total)


@router.get("/analytics", response_model=AnalyticsResponse)
async def analytics(db: Session = Depends(require_session)) -> AnalyticsResponse:
    total, entries = usage_service.usage_analytics(db)
    return AnalyticsResponse(
        total_runs=total,
        entries=[AnalyticsEntry(tool=t, count=c) for t, c in entries],
    )


@router.get("/{record_id}/download")
async def download_record(
    record_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(require_session),
) -> Response:
    record = history_service.get_record(db, user.id, record_id)
    if record is None:
        raise NotFoundError("History entry not found.")
    data = history_service.read_output(record)
    if data is None:
        raise NotFoundError("This result is no longer available (it may have expired).")
    filename = record.result_filename or "formfit-result"
    return Response(
        content=data,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete("/{record_id}", status_code=204)
async def delete_record(
    record_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(require_session),
) -> Response:
    if not history_service.delete_record(db, user.id, record_id):
        raise NotFoundError("History entry not found.")
    return Response(status_code=204)
