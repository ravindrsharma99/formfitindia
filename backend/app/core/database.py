"""Database setup for persistent metadata only.

Phase 1 stored no user files. Phase 2 adds optional accounts, saved-history
metadata and a job queue — still metadata-first, with any stored output being
short-lived and user scoped.

The DB is optional: if `DB_ENABLED` is false the app runs fully without a
database. PostgreSQL is used in production; SQLite is supported for local
development and the test-suite (``sqlite:///:memory:``).
"""
from __future__ import annotations

import logging
from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    pass


_engine = None
_SessionLocal: sessionmaker[Session] | None = None
_init_failed = False


def _import_models() -> None:
    """Import models so they register on ``Base.metadata``."""
    from app.models import (  # noqa: F401
        email_verification,
        history,
        job,
        password_reset,
        usage,
        user,
    )


def build_engine(url: str | None = None):
    """Create a SQLAlchemy engine configured for the given URL."""
    url = url or settings.database_url
    kwargs: dict = {"pool_pre_ping": True, "future": True}
    if url.startswith("sqlite"):
        # SQLite needs a shared connection for in-memory DBs and no thread
        # affinity for TestClient's threadpool.
        kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in url or url in ("sqlite://", "sqlite:///"):
            from sqlalchemy.pool import StaticPool

            kwargs["poolclass"] = StaticPool
    return create_engine(url, **kwargs)


def init_engine(url: str | None = None) -> None:
    """Create the engine and, best-effort, the tables it expects.

    Never raises. The API must keep serving the stateless tools even when the
    database is unreachable — a paused free-tier Supabase project, a transient
    outage, or a typo in `DATABASE_URL`. In that case the engine stays unset:
    DB-backed endpoints take their existing "no database" path and
    `/api/v1/health` reports `database="error"` until the process restarts with
    a working connection.
    """
    global _engine, _SessionLocal, _init_failed
    target = url or settings.database_url
    if url is None and (not settings.db_enabled or not settings.database_url):
        return
    if not target:
        return
    try:
        engine = build_engine(target)
        _import_models()
        # Tables may already exist (Alembic owns the schema — see
        # backend/alembic/versions), so this must not be fatal.
        Base.metadata.create_all(bind=engine)
    except Exception:  # noqa: BLE001
        _engine = None
        _SessionLocal = None
        _init_failed = True
        logger.warning(
            "Database unreachable at startup; account, history and job features "
            "are off until this service restarts with a working DATABASE_URL.",
            exc_info=True,
        )
        return
    _engine = engine
    _SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    _init_failed = False


def dispose_engine() -> None:
    """Tear down the engine (used between tests)."""
    global _engine, _SessionLocal, _init_failed
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None
    _init_failed = False


def get_session() -> Generator[Session | None, None, None]:
    if _SessionLocal is None:
        yield None
        return
    session = _SessionLocal()
    try:
        yield session
    finally:
        session.close()


def session_factory() -> sessionmaker[Session] | None:
    return _SessionLocal


def db_status() -> str:
    if not settings.db_enabled or not settings.database_url:
        return "disabled"
    if _engine is None:
        # Enabled and configured, but the engine could not be built or the
        # database refused the startup connection.
        return "error" if _init_failed else "not_initialized"
    try:
        with _engine.connect() as conn:
            conn.exec_driver_sql("SELECT 1")
        return "connected"
    except Exception:  # noqa: BLE001
        return "error"
