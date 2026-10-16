"""Schemas for the utility endpoints (QR codes, etc.)."""
from __future__ import annotations

from pydantic import BaseModel


class QrRequest(BaseModel):
    data: str
    size: int = 320
    margin: int = 2
    fill_color: str = "#000000"
    back_color: str = "#ffffff"
