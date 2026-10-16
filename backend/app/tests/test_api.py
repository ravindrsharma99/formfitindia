"""End-to-end API tests for the Phase 1 tools."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.tests.conftest import make_image_bytes, make_locked_pdf_bytes, make_pdf_bytes

client = TestClient(app)


def _files(field: str, items: list[tuple[str, bytes, str]]):
    return [(field, (name, data, mime)) for name, data, mime in items]


def test_health():
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert "version" in body


# --- Image compressor ---

def test_compress_success():
    data = make_image_bytes("JPEG", size=(900, 700))
    r = client.post(
        "/api/v1/image/compress",
        files=_files("file", [("photo.jpg", data, "image/jpeg")]),
        data={"quality": "50"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "image/jpeg"
    assert r.content[:3] == b"\xff\xd8\xff"


def test_compress_with_target_kb():
    data = make_image_bytes("JPEG", size=(1600, 1200))
    r = client.post(
        "/api/v1/image/compress",
        files=_files("file", [("photo.jpg", data, "image/jpeg")]),
        data={"target_kb": "15"},
    )
    assert r.status_code == 200, r.text
    assert len(r.content) <= 15 * 1024


def test_compress_rejects_text_file():
    r = client.post(
        "/api/v1/image/compress",
        files=_files("file", [("note.txt", b"hello world", "text/plain")]),
    )
    assert r.status_code == 415
    assert r.json()["error"]["code"] == "unsupported_file_type"


def test_compress_rejects_oversized(monkeypatch):
    monkeypatch.setattr(settings, "max_upload_size_mb", 1)
    # Random noise does not compress, guaranteeing a file well over 1 MB.
    import os as _os

    from PIL import Image

    img = Image.frombytes("RGB", (1600, 1600), _os.urandom(1600 * 1600 * 3))
    import io as _io

    buf = _io.BytesIO()
    img.save(buf, format="PNG")
    big = buf.getvalue()
    assert len(big) > 1024 * 1024  # sanity: over 1 MB
    r = client.post(
        "/api/v1/image/compress",
        files=_files("file", [("big.png", big, "image/png")]),
    )
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "file_too_large"


def test_compress_invalid_target_kb():
    data = make_image_bytes("PNG")
    r = client.post(
        "/api/v1/image/compress",
        files=_files("file", [("a.png", data, "image/png")]),
        data={"target_kb": "0"},
    )
    assert r.status_code == 400


# --- Photo resizer ---

def test_resize_success():
    data = make_image_bytes("PNG", size=(400, 300))
    r = client.post(
        "/api/v1/image/resize",
        files=_files("file", [("a.png", data, "image/png")]),
        data={"width": "200", "keep_aspect_ratio": "true"},
    )
    assert r.status_code == 200, r.text
    from PIL import Image
    import io

    img = Image.open(io.BytesIO(r.content))
    assert img.width == 200
    assert img.height == 150


def test_resize_requires_dimension():
    data = make_image_bytes("PNG")
    r = client.post(
        "/api/v1/image/resize",
        files=_files("file", [("a.png", data, "image/png")]),
    )
    assert r.status_code == 400


def test_resize_rejects_bad_fit():
    data = make_image_bytes("PNG")
    r = client.post(
        "/api/v1/image/resize",
        files=_files("file", [("a.png", data, "image/png")]),
        data={"width": "100", "fit": "squish"},
    )
    assert r.status_code == 400


# --- Image to PDF ---

def test_image_to_pdf_success():
    files = _files(
        "files",
        [
            ("a.png", make_image_bytes("PNG"), "image/png"),
            ("b.png", make_image_bytes("PNG"), "image/png"),
        ],
    )
    r = client.post("/api/v1/image/to-pdf", files=files, data={"page_size": "a4"})
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert r.content[:5] == b"%PDF-"


def test_image_to_pdf_rejects_bad_file():
    files = _files("files", [("a.png", b"not an image", "image/png")])
    r = client.post("/api/v1/image/to-pdf", files=files)
    assert r.status_code == 415


# --- Merge PDF ---

def test_merge_pdf_success():
    a = make_pdf_bytes(2)
    b = make_pdf_bytes(3)
    files = _files(
        "files",
        [("a.pdf", a, "application/pdf"), ("b.pdf", b, "application/pdf")],
    )
    r = client.post("/api/v1/pdf/merge", files=files)
    assert r.status_code == 200, r.text
    assert r.content[:5] == b"%PDF-"

    import fitz

    with fitz.open(stream=r.content, filetype="pdf") as doc:
        assert doc.page_count == 5


def test_merge_requires_two_files():
    a = make_pdf_bytes(1)
    files = _files("files", [("a.pdf", a, "application/pdf")])
    r = client.post("/api/v1/pdf/merge", files=files)
    assert r.status_code == 400


def test_merge_rejects_invalid_pdf():
    a = make_pdf_bytes(1)
    files = _files(
        "files",
        [("a.pdf", a, "application/pdf"), ("bad.pdf", b"xxxx", "application/pdf")],
    )
    r = client.post("/api/v1/pdf/merge", files=files)
    assert r.status_code == 415
    assert r.json()["error"]["code"] == "unsupported_file_type"


def test_merge_rejects_password_protected_pdf():
    a = make_pdf_bytes(1)
    locked = make_locked_pdf_bytes()
    files = _files(
        "files",
        [("a.pdf", a, "application/pdf"), ("locked.pdf", locked, "application/pdf")],
    )
    r = client.post("/api/v1/pdf/merge", files=files)
    assert r.status_code == 400
    body = r.json()["error"]
    assert body["code"] == "password_protected"
    assert "locked.pdf" in body["message"]


def test_pdf_info_endpoint():
    a = make_pdf_bytes(3)
    files = _files("file", [("a.pdf", a, "application/pdf")])
    r = client.post("/api/v1/pdf/info", files=files)
    assert r.status_code == 200
    assert r.json()["meta"]["page_count"] == 3
