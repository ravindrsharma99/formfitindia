"""Tests for the PDF page-thumbnails endpoint used by the visual page manager.

The endpoint returns a small PNG (as a data URL) for every page so the client
can render a grid of page previews and act on individual pages (delete,
rotate, reorder).
"""
from __future__ import annotations

import base64
import io

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.tests.conftest import make_pdf_bytes

client = TestClient(app)

PDF_MIME = "application/pdf"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _files(name: str, data: bytes, mime: str = PDF_MIME) -> dict:
    return {"file": (name, data, mime)}


def test_thumbnails_returns_one_per_page():
    r = client.post(
        "/api/v1/pdf/thumbnails",
        files=_files("doc.pdf", make_pdf_bytes(3)),
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["page_count"] == 3
    assert body["shown"] == 3
    pages = body["pages"]
    assert [p["page"] for p in pages] == [1, 2, 3]

    for page in pages:
        assert page["data_url"].startswith("data:image/png;base64,")
        raw = base64.b64decode(page["data_url"].split(",", 1)[1])
        assert raw.startswith(PNG_SIGNATURE)
        with Image.open(io.BytesIO(raw)) as img:
            assert img.format == "PNG"
            assert page["width"] == img.width
            assert page["height"] == img.height


def test_thumbnails_respect_max_width():
    r = client.post(
        "/api/v1/pdf/thumbnails",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"max_width": "120"},
    )
    assert r.status_code == 200, r.text
    for page in r.json()["pages"]:
        assert page["width"] <= 121  # allow a rounding pixel


def test_thumbnails_reject_non_pdf():
    r = client.post(
        "/api/v1/pdf/thumbnails",
        files=_files("notes.txt", b"just some text", "text/plain"),
    )
    assert 400 <= r.status_code < 500
