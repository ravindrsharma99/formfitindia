"""Schemas for the office (spreadsheet / document) endpoints."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class CellStyle(BaseModel):
    """Optional per-cell formatting for spreadsheet writers.

    All fields are optional so a caller can override just the bits it cares
    about; unknown/unsupported values are ignored by the writers.
    """

    bold: bool | None = None
    italic: bool | None = None
    underline: bool | None = None
    font_size: float | None = None
    color: str | None = None  # text colour "#rrggbb"
    fill: str | None = None  # background "#rrggbb"
    align: Literal["left", "center", "right"] | None = None
    valign: Literal["top", "middle", "bottom"] | None = None
    number_format: str | None = None


class SheetData(BaseModel):
    name: str
    rows: list[list[Any]] = Field(default_factory=list)
    styles: dict[str, CellStyle] | None = None
    col_widths: list[float | None] | None = None
    frozen_rows: int | None = None
    frozen_cols: int | None = None


class SpreadsheetReadResult(BaseModel):
    ok: bool = True
    filename: str
    format: str
    sheets: list[SheetData]
    active_sheet: int = 0
    truncated: bool = False


class SpreadsheetWriteRequest(BaseModel):
    format: Literal["xlsx", "csv", "xls", "pdf", "json"]
    sheets: list[SheetData]
    filename: str | None = None


class DocumentReadResult(BaseModel):
    ok: bool = True
    filename: str
    format: str = "docx"
    html: str
    text: str
    words: int = 0


class DocumentWriteRequest(BaseModel):
    format: Literal["docx", "html", "txt", "pdf", "markdown"]
    html: str
    filename: str | None = None
