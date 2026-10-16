"""Shared FastAPI dependencies (auth, database availability)."""
from __future__ import annotations

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_session
from app.core.exceptions import AuthError, ServiceUnavailableError
from app.core.security import decode_access_token
from app.models.user import User

_bearer = HTTPBearer(auto_error=False)


def require_session(db: Session | None = Depends(get_session)) -> Session:
    """Return a live DB session or fail clearly when the DB is unavailable."""
    if db is None:
        raise ServiceUnavailableError(
            "This feature requires the database. Set DB_ENABLED=true and "
            "DATABASE_URL to enable accounts and saved history."
        )
    return db


def require_database() -> None:
    """Guard for endpoints that need the optional database."""
    if not settings.db_enabled or not settings.database_url:
        raise ServiceUnavailableError(
            "This feature requires the database. Set DB_ENABLED=true and "
            "DATABASE_URL to enable accounts and saved history."
        )


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session | None = Depends(get_session),
) -> User | None:
    if credentials is None or db is None:
        return None
    subject = decode_access_token(credentials.credentials)
    if subject is None or not subject.isdigit():
        return None
    user = db.get(User, int(subject))
    if user is None or not user.is_active:
        return None
    return user


def get_current_user(user: User | None = Depends(get_optional_user)) -> User:
    if user is None:
        raise AuthError("Sign in to continue.")
    return user
