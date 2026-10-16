"""Shared pytest fixtures."""
from __future__ import annotations

import io
import os
import sys
from pathlib import Path

import pytest
from PIL import Image

# Ensure the backend package root is importable.
BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("DB_ENABLED", "false")


def make_image_bytes(
    fmt: str = "PNG",
    size: tuple[int, int] = (100, 80),
    color: tuple[int, int, int] = (200, 30, 30),
    mode: str = "RGB",
) -> bytes:
    img = Image.new(mode, size, color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def make_pdf_bytes(pages: int = 2, text: str = "FormFit") -> bytes:
    import fitz

    doc = fitz.open()
    for i in range(pages):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 100), f"{text} page {i + 1}")
    data = doc.tobytes()
    doc.close()
    return data


def make_locked_pdf_bytes(pages: int = 1, user_pw: str = "secret") -> bytes:
    """A password-protected PDF (requires a password to open)."""
    import fitz

    doc = fitz.open()
    for i in range(pages):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 100), f"locked page {i + 1}")
    data = doc.tobytes(
        encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="owner", user_pw=user_pw
    )
    doc.close()
    return data


@pytest.fixture
def png_bytes() -> bytes:
    return make_image_bytes("PNG")


@pytest.fixture
def jpeg_bytes() -> bytes:
    return make_image_bytes("JPEG")


@pytest.fixture
def pdf_bytes() -> bytes:
    return make_pdf_bytes(2)
