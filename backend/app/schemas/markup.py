"""Schemas for the manual markup batch (``POST /pdf/markup``).

The editor keeps every mark in the browser and posts them as one batch when the
user applies their changes. Geometry is expressed in PDF points relative to the
top-left of the page *as the reader sees it* — that is, after any ``/Rotate`` —
which is exactly the area covered by the preview image the user drew on.
"""
from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

MarkupKind = Literal[
    "text",
    "image",
    "rect",
    "ellipse",
    "line",
    "arrow",
    "freehand",
    "highlight",
    "underline",
    "strikeout",
    "whiteout",
    "link",
]

#: Kinds positioned by a single rectangle.
RECT_KINDS = frozenset(
    {
        "text",
        "image",
        "rect",
        "ellipse",
        "line",
        "arrow",
        "highlight",
        "underline",
        "strikeout",
        "whiteout",
        "link",
    }
)

#: Kinds drawn from one corner of their box to the other, where the rectangle may
#: run backwards to record the direction the user dragged.
_DIRECTIONAL_KINDS = frozenset({"line", "arrow"})

FontFamily = Literal["helvetica", "times", "courier"]


class MarkupItem(BaseModel):
    """One mark: a shape, a piece of text, an image or a link."""

    model_config = ConfigDict(extra="forbid")

    kind: MarkupKind
    #: 1-based page number.
    page: int = Field(default=1, ge=1)
    #: ``(left, top, right, bottom)`` in points.
    rect: tuple[float, float, float, float] | None = None
    #: Freehand path, as ``(x, y)`` points.
    points: list[tuple[float, float]] | None = Field(default=None, max_length=4000)

    text: str | None = Field(default=None, max_length=5000)
    #: A ``data:image/...;base64,...`` URL (or bare base64).
    image: str | None = None
    url: str | None = Field(default=None, max_length=2000)
    link_page: int | None = Field(default=None, ge=1)

    font: FontFamily = "helvetica"
    font_size: float = Field(default=12.0, ge=4.0, le=288.0)
    bold: bool = False
    italic: bool = False
    align: Literal["left", "center", "right"] = "left"

    color: str = "#000000"
    fill: str | None = None
    fill_opacity: float = Field(default=1.0, ge=0.0, le=1.0)
    stroke_opacity: float = Field(default=1.0, ge=0.0, le=1.0)
    stroke_width: float = Field(default=2.0, ge=0.0, le=72.0)

    @model_validator(mode="after")
    def _check(self) -> "MarkupItem":
        if self.kind == "freehand":
            if not self.points:
                raise ValueError("A freehand mark needs at least one point.")
        elif self.kind in RECT_KINDS:
            if self.rect is None:
                raise ValueError(f"A '{self.kind}' mark needs a rectangle.")
            if not all(math.isfinite(value) for value in self.rect):
                raise ValueError("Mark coordinates must be finite numbers.")
            # Lines and arrows are drawn from (left, top) to (right, bottom), so
            # their rectangle is allowed to run "backwards" to encode the direction
            # the user dragged (an arrow may point up-left as easily as down-right).
            # Every other mark is positioned by a normalised box.
            if self.kind not in _DIRECTIONAL_KINDS:
                left, top, right, bottom = self.rect
                if right < left or bottom < top:
                    raise ValueError(
                        "A mark's rectangle must be (left, top, right, bottom)."
                    )

        if self.kind == "text" and not (self.text or "").strip():
            raise ValueError("A text mark needs some text.")
        if self.kind == "image" and not (self.image or "").strip():
            raise ValueError("An image mark needs an image.")
        if self.kind == "link" and not (self.url or "").strip() and self.link_page is None:
            raise ValueError("A link mark needs a web address or a target page.")
        return self


class MarkupPayload(BaseModel):
    """The batch of marks to burn into the document."""

    model_config = ConfigDict(extra="forbid")

    items: list[MarkupItem] = Field(default_factory=list, max_length=500)
