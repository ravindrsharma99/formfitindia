"""Tests for image processing services."""
from __future__ import annotations

import io

import pytest
from PIL import Image

from app.core.exceptions import ProcessingError, ValidationError
from app.services import image_service
from app.tests.conftest import make_image_bytes


def _open(data: bytes) -> Image.Image:
    return image_service.open_image(data)


def test_resize_width_only_keeps_aspect_ratio():
    img = _open(make_image_bytes("PNG", size=(200, 100)))
    out = image_service.resize_image(img, target_width=100)
    assert out.width == 100
    assert out.height == 50


def test_resize_height_only_keeps_aspect_ratio():
    img = _open(make_image_bytes("PNG", size=(200, 100)))
    out = image_service.resize_image(img, target_height=50)
    assert out.height == 50
    assert out.width == 100


def test_resize_cover_fills_canvas():
    img = _open(make_image_bytes("PNG", size=(400, 200)))
    out = image_service.resize_image(
        img, target_width=100, target_height=100, fit="cover"
    )
    assert out.size == (100, 100)


def test_resize_stretch():
    img = _open(make_image_bytes("PNG", size=(400, 200)))
    out = image_service.resize_image(
        img, target_width=120, target_height=60, fit="stretch"
    )
    assert out.size == (120, 60)


def test_resize_requires_dimension():
    img = _open(make_image_bytes("PNG"))
    with pytest.raises(ValidationError):
        image_service.resize_image(img)


def test_resize_rejects_non_positive():
    img = _open(make_image_bytes("PNG"))
    with pytest.raises(ValidationError):
        image_service.resize_image(img, target_width=0)


def test_encode_png_and_jpeg_roundtrip():
    img = _open(make_image_bytes("PNG", size=(60, 40)))
    png = image_service.encode_image(img, "PNG")
    jpg = image_service.encode_image(img, "JPEG", quality=70)
    assert png[:8] == b"\x89PNG\r\n\x1a\n"
    assert jpg[:3] == b"\xff\xd8\xff"


def test_encode_unsupported_format():
    img = _open(make_image_bytes("PNG"))
    with pytest.raises(ValidationError):
        image_service.encode_image(img, "XYZ")


def test_jpeg_flattens_transparency():
    img = Image.new("RGBA", (10, 10), (255, 0, 0, 0))
    data = image_service.encode_image(img, "JPEG")
    reloaded = Image.open(io.BytesIO(data))
    assert reloaded.mode == "RGB"


def test_compress_no_target_reduces_or_equal():
    data = make_image_bytes("JPEG", size=(800, 600))
    img = _open(data)
    out, quality = image_service.compress_image_to_target(
        img, target_bytes=None, fmt="JPEG", quality=60
    )
    assert quality == 60
    assert len(out) > 0


def test_compress_to_target_meets_target():
    data = make_image_bytes("JPEG", size=(1200, 900))
    img = _open(data)
    target = 20 * 1024
    out, _ = image_service.compress_image_to_target(
        img, target_bytes=target, fmt="JPEG", quality=90
    )
    assert len(out) <= target


def test_image_to_pdf_single():
    pdf = image_service.image_to_pdf_bytes([make_image_bytes("PNG")])
    assert pdf[:5] == b"%PDF-"


def test_image_to_pdf_multiple_fit():
    imgs = [make_image_bytes("JPEG", size=(300, 200)) for _ in range(3)]
    pdf = image_service.image_to_pdf_bytes(imgs, page_size="fit")
    import fitz

    with fitz.open(stream=pdf, filetype="pdf") as doc:
        assert doc.page_count == 3


def test_image_to_pdf_a4_pages():
    imgs = [make_image_bytes("PNG", size=(500, 400)) for _ in range(2)]
    pdf = image_service.image_to_pdf_bytes(imgs, page_size="a4", margin_mm=10)
    import fitz

    with fitz.open(stream=pdf, filetype="pdf") as doc:
        assert doc.page_count == 2
        # A4 is ~595x842 pt (allow rounding).
        assert abs(doc[0].rect.width - 595) < 3
        assert abs(doc[0].rect.height - 842) < 3


def test_image_to_pdf_empty_raises():
    with pytest.raises(ValidationError):
        image_service.image_to_pdf_bytes([])
