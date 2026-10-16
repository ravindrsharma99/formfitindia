"""Email-a-document endpoint (Phase 2).

Sends a document and/or a message to a recipient. Requires SMTP to be
configured; the endpoint returns a clear 503 otherwise.
"""
from __future__ import annotations

from fastapi import APIRouter, File, Form, UploadFile

from app.core.exceptions import ValidationError
from app.schemas.auth import MessageResponse, _clean_email
from app.services import email_service
from app.utils.uploads import read_upload

router = APIRouter(prefix="/email", tags=["email"])


@router.post("/document", response_model=MessageResponse)
async def email_document(
    recipient: str = Form(...),
    subject: str = Form("Your FormFit India document"),
    message: str = Form(""),
    file: UploadFile | None = File(None),
    text: str | None = Form(None),
) -> MessageResponse:
    """Email a document attachment and/or a short message."""
    try:
        recipient = _clean_email(recipient)
    except ValueError as exc:
        raise ValidationError("Enter a valid recipient email address.") from exc

    body = (text if text is not None else message) or ""
    if file is None and not body.strip():
        raise ValidationError("Provide a file or some text to email.")

    attachments: list[tuple[str, bytes, str]] | None = None
    if file is not None:
        data = await read_upload(file)
        attachments = [
            (
                file.filename or "document",
                data,
                file.content_type or "application/octet-stream",
            )
        ]

    await email_service.send_email(
        recipient,
        subject or "Your FormFit India document",
        body.strip() or "Please find the attached document.",
        attachments,
    )
    return MessageResponse(message=f"Document emailed to {recipient}.")
