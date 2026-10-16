"""Authentication endpoints (Phase 2)."""
from __future__ import annotations

import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user, require_session
from app.core.exceptions import AppError, AuthError, ConflictError, ValidationError
from app.core.security import create_access_token, hash_password, verify_password
from app.models.password_reset import PasswordResetToken
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserPublic,
)
from app.services import email_service

logger = logging.getLogger("formfit")

router = APIRouter(prefix="/auth", tags=["auth"])

# Deliberately identical for every request so account existence is never leaked.
_RESET_MESSAGE = (
    "If an account exists for that email, we've sent password reset instructions."
)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest, db: Session = Depends(require_session)
) -> TokenResponse:
    existing = db.execute(
        select(User).where(User.email == payload.email)
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("An account with this email already exists.")

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        display_name=(payload.display_name or "").strip() or None,
        save_history=False,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:  # race on the unique email index
        db.rollback()
        raise ConflictError("An account with this email already exists.") from exc
    db.refresh(user)

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserPublic.model_validate(user))


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: Session = Depends(require_session)) -> TokenResponse:
    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise AuthError("Incorrect email or password.")
    if not user.is_active:
        raise AuthError("This account is disabled.")

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserPublic.model_validate(user))


@router.get("/me", response_model=UserPublic)
async def me(user: User = Depends(get_current_user)) -> UserPublic:
    return UserPublic.model_validate(user)


@router.patch("/me", response_model=UserPublic)
async def update_me(
    payload: UpdateProfileRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(require_session),
) -> UserPublic:
    if payload.display_name is not None:
        user.display_name = payload.display_name.strip() or None
    if payload.save_history is not None:
        user.save_history = payload.save_history
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserPublic.model_validate(user)


@router.post("/change-password", response_model=MessageResponse)
async def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(require_session),
) -> MessageResponse:
    """Change the signed-in user's password after verifying the current one."""
    if not verify_password(payload.current_password, user.password_hash):
        raise AuthError("Your current password is incorrect.")
    if payload.current_password == payload.new_password:
        raise ValidationError(
            "Choose a new password that is different from your current one."
        )
    user.password_hash = hash_password(payload.new_password)
    db.add(user)
    db.commit()
    return MessageResponse(message="Your password has been updated.")


def _as_aware(value: datetime) -> datetime:
    """SQLite returns naive datetimes; treat them as UTC for comparisons."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
async def forgot_password(
    payload: ForgotPasswordRequest, db: Session = Depends(require_session)
) -> ForgotPasswordResponse:
    """Start a password reset. Never reveals whether the account exists."""
    user = db.execute(
        select(User).where(User.email == payload.email)
    ).scalar_one_or_none()

    delivered = False
    dev_token: str | None = None

    if user is not None and user.is_active:
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        expires_at = datetime.now(timezone.utc) + timedelta(
            minutes=settings.password_reset_expire_minutes
        )
        db.add(
            PasswordResetToken(
                user_id=user.id, token_hash=token_hash, expires_at=expires_at
            )
        )
        db.commit()

        reset_url = f"{settings.frontend_base_url}/reset-password?token={token}"
        subject, body = email_service.build_reset_email(reset_url)
        if email_service.is_configured():
            try:
                await email_service.send_email(user.email, subject, body)
                delivered = True
            except AppError as exc:  # keep the response generic even if SMTP fails
                logger.warning("Password reset email failed: %s", exc.message)
        else:
            logger.info("Password reset link for %s: %s", user.email, reset_url)
            if settings.debug:
                dev_token = token

    return ForgotPasswordResponse(
        message=_RESET_MESSAGE, delivered=delivered, dev_token=dev_token
    )


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    payload: ResetPasswordRequest, db: Session = Depends(require_session)
) -> MessageResponse:
    token_hash = hashlib.sha256(payload.token.encode("utf-8")).hexdigest()
    record = db.execute(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == token_hash,
            PasswordResetToken.used.is_(False),
        )
    ).scalar_one_or_none()

    now = datetime.now(timezone.utc)
    if record is None or _as_aware(record.expires_at) < now:
        raise ValidationError("This reset link is invalid or has expired.")

    user = db.get(User, record.user_id)
    if user is None:
        raise ValidationError("This reset link is invalid or has expired.")

    user.password_hash = hash_password(payload.new_password)
    record.used = True
    db.add(user)
    db.add(record)
    db.commit()

    return MessageResponse(message="Your password has been reset. You can now sign in.")
