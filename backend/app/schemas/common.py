"""Pydantic response schemas."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class ToolInfo(BaseModel):
    id: str
    name: str
    category: str
    description: str


class FileInfo(BaseModel):
    name: str = Field(..., description="Sanitized original filename")
    size_bytes: int
    mime_type: str


class ProcessingResult(BaseModel):
    ok: bool = True
    message: str = "Processing complete."
    output: FileInfo | None = None
    meta: dict[str, Any] = Field(default_factory=dict)


class ErrorDetail(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorDetail


class HealthResponse(BaseModel):
    status: str
    version: str
    environment: str
    database: str
