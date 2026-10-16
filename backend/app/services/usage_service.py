"""Anonymised tool-usage counters (Phase 2 analytics).

Records only *which* tool ran and how many times — never any file content.
Safe to call when the database is disabled (it becomes a no-op).
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import session_factory
from app.models.usage import ToolUsage


def normalize_tool_id(path: str) -> str:
    """Map an API path to a stable analytics id, e.g. ``pdf/merge``."""
    path = path.split("?", 1)[0]
    marker = "/api/v1/"
    if marker in path:
        path = path.split(marker, 1)[1]
    return path.strip("/")


def record_tool_usage(tool_id: str) -> None:
    factory = session_factory()
    if factory is None:
        return
    with factory() as db:
        row = db.execute(
            select(ToolUsage).where(ToolUsage.tool_id == tool_id)
        ).scalar_one_or_none()
        if row is None:
            row = ToolUsage(tool_id=tool_id, count=0)
            db.add(row)
        row.count += 1
        db.commit()


def usage_analytics(db: Session) -> tuple[int, list[tuple[str, int]]]:
    rows = (
        db.execute(select(ToolUsage).order_by(ToolUsage.count.desc()))
        .scalars()
        .all()
    )
    total = sum(r.count for r in rows)
    return total, [(r.tool_id, r.count) for r in rows]
