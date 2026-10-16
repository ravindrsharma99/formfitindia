"""Job-queue schemas."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class JobStatus(BaseModel):
    model_config = {"from_attributes": True}

    id: str
    tool_id: str
    status: str
    progress: int
    result_filename: str | None = None
    result_size: int | None = None
    error_message: str | None = None
    created_at: datetime
    expires_at: datetime | None = None


class QueueableTool(BaseModel):
    id: str
    name: str
    accepts: str
