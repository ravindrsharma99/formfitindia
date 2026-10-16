"""Auth request/response schemas."""
from __future__ import annotations

import re
from datetime import datetime

from pydantic import BaseModel, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _clean_email(value: str) -> str:
    value = (value or "").strip().lower()
    if len(value) > 255 or not _EMAIL_RE.match(value):
        raise ValueError("Enter a valid email address.")
    return value


class RegisterRequest(BaseModel):
    email: str
    password: str = Field(min_length=8, max_length=128)
    display_name: str | None = Field(default=None, max_length=120)

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str) -> str:
        return _clean_email(value)


class LoginRequest(BaseModel):
    email: str
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str) -> str:
        return _clean_email(value)


class UserPublic(BaseModel):
    model_config = {"from_attributes": True}

    id: int
    email: str
    display_name: str | None = None
    save_history: bool
    email_verified: bool
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class RegisterResponse(TokenResponse):
    """Registration always succeeds; the verification email is best-effort.

    ``email_verification_sent`` is false when SMTP is unavailable or delivery
    failed, and ``dev_token`` carries the raw link target in local development
    (``DEBUG=true`` without SMTP) so the flow can be exercised without mail.
    """

    email_verification_sent: bool = False
    dev_token: str | None = None


class UpdateProfileRequest(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    save_history: bool | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def _validate_email(cls, value: str) -> str:
        return _clean_email(value)


class ForgotPasswordResponse(BaseModel):
    message: str
    delivered: bool
    # Only populated in debug when email is not configured (local testing).
    dev_token: str | None = None


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=1, max_length=256)


class VerifyEmailResponse(BaseModel):
    message: str
    email: str
    email_verified: bool = True


class ResendVerificationResponse(BaseModel):
    message: str
    delivered: bool
    # Only populated in debug when email is not configured (local testing).
    dev_token: str | None = None


class MessageResponse(BaseModel):
    message: str
