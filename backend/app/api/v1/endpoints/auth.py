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
from app.core.deps import get_current_user, get_optional_user, require_session
from app.core.exceptions import (
    AppError,
    AuthError,
    ConflictError,
    EmailNotVerifiedError,
    ValidationError,
)
from app.core.security import create_access_token, hash_password, verify_password
from app.models.email_verification import EmailVerificationToken
from app.models.password_reset import PasswordResetToken
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    RegisterResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    ResendVerificationResponse,
    TokenResponse,
    UpdateProfileRequest,
    UserPublic,
    VerifyEmailRequest,
    VerifyEmailResponse,
)
from app.services import email_service

logger = logging.getLogger("formfit")

router = APIRouter(prefix="/auth", tags=["auth"])

# Deliberately identical for every request so account existence is never leaked.
_RESET_MESSAGE = (
    "If an account exists for that email, we've sent password reset instructions."
)

# Same reasoning as _RESET_MESSAGE, for the signed-out resend-verification path.
_RESEND_MESSAGE = (
    "If that email address has an unconfirmed account, we've sent it a fresh "
    "confirmation link."
)


def _hash_token(token: str) -> str:
    """Tokens are stored hashed, so a database leak cannot be replayed."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _dev_token(token: str, delivered: bool) -> str | None:
    """Hand back the raw token only in local development without working mail."""
    return token if (settings.debug and not delivered) else None


def _verification_is_enforced() -> bool:
    """Confirmation only blocks sign-in when it is switched on *and* mail works.

    Tying enforcement to a working mail setup means a broken SMTP configuration
    can never lock everybody out of their account.
    """
    return settings.email_verification_required and email_service.is_configured()


def _issue_email_verification(user: User, db: Session) -> str:
    """Create a fresh verification token, invalidating any still outstanding."""
    stale = db.execute(
        select(EmailVerificationToken).where(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.used.is_(False),
        )
    ).scalars().all()
    for record in stale:
        record.used = True

    token = secrets.token_urlsafe(32)
    db.add(
        EmailVerificationToken(
            user_id=user.id,
            token_hash=_hash_token(token),
            expires_at=datetime.now(timezone.utc)
            + timedelta(minutes=settings.email_verification_expire_minutes),
        )
    )
    db.commit()
    return token


async def _send_verification_email(user: User, token: str) -> bool:
    """Deliver the verification link. Never raises: sign-up must not depend on it."""
    verify_url = f"{settings.frontend_base_url}/verify-email?token={token}"
    subject, body = email_service.build_verification_email(verify_url)
    if not email_service.is_configured():
        logger.info("Email verification link for %s: %s", user.email, verify_url)
        return False
    try:
        await email_service.send_email(user.email, subject, body)
        return True
    except AppError as exc:
        logger.warning("Verification email to %s failed: %s", user.email, exc.message)
        return False


@router.post(
    "/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED
)
async def register(
    payload: RegisterRequest, db: Session = Depends(require_session)
) -> RegisterResponse:
    """Create an account and email a verification link.

    Sign-up always succeeds: the verification message is best-effort, so a
    missing or broken SMTP setup can never block registration.
    """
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
        email_verified=False,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:  # race on the unique email index
        db.rollback()
        raise ConflictError("An account with this email already exists.") from exc
    db.refresh(user)

    verification_token = _issue_email_verification(user, db)
    sent = await _send_verification_email(user, verification_token)

    token = create_access_token(user.id)
    return RegisterResponse(
        access_token=token,
        user=UserPublic.model_validate(user),
        email_verification_sent=sent,
        dev_token=_dev_token(verification_token, sent),
        email_verification_required=_verification_is_enforced(),
    )


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: Session = Depends(require_session)) -> TokenResponse:
    user = db.execute(select(User).where(User.email == payload.email)).scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise AuthError("Incorrect email or password.")
    if not user.is_active:
        raise AuthError("This account is disabled.")
    # Only enforce verification when mail actually works, so a broken SMTP setup
    # can never lock everybody out of their account.
    if _verification_is_enforced() and not user.email_verified:
        raise EmailNotVerifiedError(
            "Please confirm your email address before signing in — open the "
            "link we emailed you, or request a fresh one below."
        )

    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserPublic.model_validate(user))


@router.post("/verify-email", response_model=VerifyEmailResponse)
async def verify_email(
    payload: VerifyEmailRequest, db: Session = Depends(require_session)
) -> VerifyEmailResponse:
    """Redeem an email-verification link. Needs no session: the link is the proof."""
    record = db.execute(
        select(EmailVerificationToken).where(
            EmailVerificationToken.token_hash == _hash_token(payload.token)
        )
    ).scalar_one_or_none()
    if record is None:
        raise ValidationError("This verification link is invalid or has expired.")

    user = db.get(User, record.user_id)
    if user is None:
        raise ValidationError("This verification link is invalid or has expired.")

    # Idempotent: mail clients pre-fetch links and people double-click, so
    # confirming an already-confirmed address is a success, not an error.
    if user.email_verified:
        return VerifyEmailResponse(
            message="This email address is already confirmed.",
            email=user.email,
            email_verified=True,
        )

    if record.used or _as_aware(record.expires_at) < datetime.now(timezone.utc):
        raise ValidationError("This verification link is invalid or has expired.")

    user.email_verified = True
    record.used = True
    db.add(user)
    db.add(record)
    db.commit()

    return VerifyEmailResponse(
        message="Thanks — your email address is confirmed.",
        email=user.email,
        email_verified=True,
    )


@router.post("/resend-verification", response_model=ResendVerificationResponse)
async def resend_verification(
    payload: ResendVerificationRequest | None = None,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(require_session),
) -> ResendVerificationResponse:
    """Email a fresh verification link.

    Works signed in or signed out. Signed-out matters: unconfirmed users are
    blocked from signing in, so a lost session would otherwise strand them with
    no way to request a new link. For signed-out callers the response is
    identical whether or not the address has a pending account, so this cannot
    be used to discover who has an account here.
    """
    if user is not None:
        if user.email_verified:
            return ResendVerificationResponse(
                message="Your email address is already confirmed.", delivered=False
            )
        token = _issue_email_verification(user, db)
        delivered = await _send_verification_email(user, token)
        return ResendVerificationResponse(
            message=(
                "We've sent a fresh confirmation link to your inbox."
                if delivered
                else "We couldn't send the confirmation email right now. Please try again later."
            ),
            delivered=delivered,
            dev_token=_dev_token(token, delivered),
        )

    email = payload.email if payload else None
    if not email:
        raise ValidationError("Enter the email address you signed up with.")

    account = db.execute(
        select(User).where(User.email == email)
    ).scalar_one_or_none()

    delivered = False
    dev_token: str | None = None
    attempted = (
        account is not None and account.is_active and not account.email_verified
    )
    if attempted:
        token = _issue_email_verification(account, db)
        delivered = await _send_verification_email(account, token)
        dev_token = _dev_token(token, delivered)

    return ResendVerificationResponse(
        # Sending nothing (unknown or already-confirmed address) is reported the
        # same as a successful send, so the answer never reveals account state.
        message=_RESEND_MESSAGE,
        delivered=delivered or not attempted,
        dev_token=dev_token,
    )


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
        token_hash = _hash_token(token)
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
    token_hash = _hash_token(payload.token)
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
