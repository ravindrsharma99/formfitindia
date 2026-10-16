"""Tests for the PDF page-preview endpoint used by the live editors.

The preview renders a single page to a small PNG and reports the document's
total page count through the ``X-Page-Count`` header so the client can
paginate.
"""
from __future__ import annotations

import io

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.services import pdf_service
from app.tests.conftest import make_pdf_bytes

client = TestClient(app)

PDF_MIME = "application/pdf"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _files(name: str, data: bytes, mime: str = PDF_MIME) -> dict:
    return {"file": (name, data, mime)}


def _open_png(data: bytes) -> Image.Image:
    return Image.open(io.BytesIO(data))


def test_preview_returns_png_with_page_count():
    r = client.post(
        "/api/v1/pdf/preview",
        files=_files("doc.pdf", make_pdf_bytes(3)),
        data={"page": "2", "dpi": "110"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "image/png"
    assert r.headers["content-disposition"] == 'inline; filename="preview.png"'
    assert r.headers["x-page-count"] == "3"
    assert "X-Page-Count" in r.headers["access-control-expose-headers"]
    assert r.content.startswith(PNG_SIGNATURE)

    with _open_png(r.content) as img:
        assert img.format == "PNG"
        # A4 page at ~110 dpi is roughly 900 px wide: sane, not tiny, not huge.
        assert 400 <= img.width <= 1400
        assert 400 <= img.height <= 2000


def test_preview_page_out_of_range_rejected():
    r = client.post(
        "/api/v1/pdf/preview",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"page": "5"},
    )
    assert 400 <= r.status_code < 500
    assert r.json()["error"]["code"] == "validation_error"
    assert "out of range" in r.json()["error"]["message"]


def test_preview_dpi_clamped_and_downscaled():
    # An absurd dpi is clamped, and the pixmap is downscaled to max_width.
    r = client.post(
        "/api/v1/pdf/preview",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"dpi": "100000"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["x-page-count"] == "1"
    assert r.content.startswith(PNG_SIGNATURE)
    with _open_png(r.content) as img:
        assert img.width <= 1400
        assert img.width >= 100
        assert img.height >= 100


def test_preview_service_defaults_to_png():
    out = pdf_service.render_page_preview("doc.pdf", make_pdf_bytes(1))
    assert out.startswith(PNG_SIGNATURE)
    with _open_png(out) as img:
        assert img.format == "PNG"
        assert img.width > 0 and img.height > 0
