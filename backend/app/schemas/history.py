"""Saved-history schemas."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class HistoryItem(BaseModel):
    model_config = {"from_attributes": True}

    id: int
    tool_id: str
    status: str
    original_filename: str | None = None
    result_filename: str | None = None
    result_size: int | None = None
    error_message: str | None = None
    downloadable: bool = False
    created_at: datetime
    expires_at: datetime | None = None


class HistoryList(BaseModel):
    items: list[HistoryItem]
    total: int


class AnalyticsEntry(BaseModel):
    tool: str
    count: int


class AnalyticsResponse(BaseModel):
    total_runs: int
    entries: list[AnalyticsEntry]
