"""Database setup for persistent metadata only.

Phase 1 stored no user files. Phase 2 adds optional accounts, saved-history
metadata and a job queue — still metadata-first, with any stored output being
short-lived and user scoped.

The DB is optional: if `DB_ENABLED` is false the app runs fully without a
database. PostgreSQL is used in production; SQLite is supported for local
development and the test-suite (``sqlite:///:memory:``).
"""
from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


_engine = None
_SessionLocal: sessionmaker[Session] | None = None


def _import_models() -> None:
    """Import models so they register on ``Base.metadata``."""
    from app.models import history, job, password_reset, usage, user  # noqa: F401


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
    global _engine, _SessionLocal
    target = url or settings.database_url
    if url is None and (not settings.db_enabled or not settings.database_url):
        return
    if not target:
        return
    _engine = build_engine(target)
    _SessionLocal = sessionmaker(bind=_engine, autoflush=False, autocommit=False)
    _import_models()
    Base.metadata.create_all(bind=_engine)


def dispose_engine() -> None:
    """Tear down the engine (used between tests)."""
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
    _engine = None
    _SessionLocal = None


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
        return "not_initialized"
    try:
        with _engine.connect() as conn:
            conn.exec_driver_sql("SELECT 1")
        return "connected"
    except Exception:  # noqa: BLE001
        return "error"
