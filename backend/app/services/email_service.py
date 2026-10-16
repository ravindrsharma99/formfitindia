"""Outbound email delivery (Phase 2, optional).

Uses only the standard library (``smtplib`` + ``email.message``) so there is no
extra dependency. The service is optional by design: when SMTP is not
configured it raises a clear ``ServiceUnavailableError`` so callers can degrade
gracefully (for example, the password-reset endpoint logs the link instead).
"""
from __future__ import annotations

import asyncio
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings
from app.core.exceptions import ProcessingError, ServiceUnavailableError

logger = logging.getLogger("formfit")

# (filename, bytes, mime) triples.
Attachment = tuple[str, bytes, str]


def is_configured() -> bool:
    """True when SMTP is enabled and a host is set."""
    return settings.smtp_configured


def _redact(address: str) -> str:
    """Mask the local part of an address for logging."""
    if "@" not in address:
        return "***"
    local, _, domain = address.partition("@")
    shown = local[:1] if local else ""
    return f"{shown}***@{domain}"


def _build_message(
    to: str, subject: str, body: str, attachments: list[Attachment] | None
) -> EmailMessage:
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    for filename, data, mime in attachments or []:
        maintype, _, subtype = (mime or "").partition("/")
        message.add_attachment(
            data,
            maintype=maintype or "application",
            subtype=subtype or "octet-stream",
            filename=filename,
        )
    return message


def _send_sync(
    to: str, subject: str, body: str, attachments: list[Attachment] | None
) -> None:
    """Blocking SMTP send; always run via a worker thread."""
    message = _build_message(to, subject, body, attachments)
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30) as smtp:
        if settings.smtp_use_tls:
            smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


async def send_email(
    to: str,
    subject: str,
    body: str,
    attachments: list[Attachment] | None = None,
) -> bool:
    """Send an email, returning True on success.

    Raises ``ServiceUnavailableError`` when SMTP is not configured and
    ``ProcessingError`` when the SMTP server rejects the message. The blocking
    network call runs in a worker thread so the event loop is never blocked.
    """
    if not is_configured():
        raise ServiceUnavailableError(
            "Email is not configured (set SMTP_* env vars)."
        )

    if settings.debug:
        preview = " ".join((body or "").split())
        logger.debug(
            "Email preview -> %s | subject=%r | body=%r",
            _redact(to),
            subject,
            preview[:160],
        )

    try:
        await asyncio.to_thread(_send_sync, to, subject, body, attachments)
    except (smtplib.SMTPException, OSError) as exc:
        raise ProcessingError(f"Could not send email: {exc}") from exc
    return True


def build_reset_email(reset_url: str) -> tuple[str, str]:
    """Return the (subject, body) for a password-reset email."""
    subject = "Reset your FormFit India password"
    body = (
        "We received a request to reset your FormFit India password.\n\n"
        f"Reset it here (link expires in {settings.password_reset_expire_minutes} "
        "minutes):\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email. "
        "Your password will not change until you use the link above.\n\n"
        "— FormFit India"
    )
    return subject, body


def build_verification_email(verify_url: str) -> tuple[str, str]:
    """Return the (subject, body) for an email-verification message."""
    subject = "Confirm your FormFit India email address"
    minutes = settings.email_verification_expire_minutes
    window = f"{minutes // 60} hours" if minutes >= 120 else f"{minutes} minutes"
    if settings.email_verification_required:
        tail = (
            "You will need to confirm this address before you can sign in again, "
            "and it is also how we would reach you about password resets."
        )
    else:
        tail = (
            "Confirming is optional, but it is the only way we can email you "
            "about password resets, so it is worth doing now."
        )
    body = (
        "Thanks for creating a FormFit India account.\n\n"
        f"Confirm this email address here (link expires in {window}):\n"
        f"{verify_url}\n\n"
        f"{tail}\n\n"
        "— FormFit India"
    )
    return subject, body
