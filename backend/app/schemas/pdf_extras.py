"""Schemas for the extended PDF tools (compare and bookmarks)."""
from __future__ import annotations

from pydantic import BaseModel, Field


class PdfCompareResult(BaseModel):
    ok: bool = True
    pages_a: int
    pages_b: int
    identical: bool
    added: list[int] = Field(default_factory=list)
    removed: list[int] = Field(default_factory=list)
    changed: list[int] = Field(default_factory=list)
    summary: str = ""
    diff: str = ""


class PdfBookmark(BaseModel):
    level: int
    title: str
    page: int


class PdfBookmarksResult(BaseModel):
    ok: bool = True
    toc: list[PdfBookmark] = Field(default_factory=list)
