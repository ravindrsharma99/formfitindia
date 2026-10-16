"""Tests for the extended Phase 1 tool set (images + PDFs)."""
from __future__ import annotations

import io
import zipfile

from PIL import Image

from app.services import image_service, pdf_service
from app.tests.conftest import make_image_bytes, make_pdf_bytes


# --------------------------------------------------------------------------- #
# Image: rotate / flip
# --------------------------------------------------------------------------- #


def test_rotate_90_swaps_dimensions():
    img = image_service.open_image(make_image_bytes("PNG", size=(60, 40)))
    out = image_service.rotate_flip(img, rotate=90)
    assert out.size == (40, 60)


def test_flip_horizontal():
    img = Image.new("RGB", (2, 1))
    img.putpixel((0, 0), (255, 0, 0))
    img.putpixel((1, 0), (0, 0, 255))
    out = image_service.rotate_flip(img, flip_horizontal=True)
    assert out.getpixel((0, 0)) == (0, 0, 255)


def test_rotate_invalid_angle():
    import pytest

    from app.core.exceptions import ValidationError

    img = image_service.open_image(make_image_bytes("PNG"))
    with pytest.raises(ValidationError):
        image_service.rotate_flip(img, rotate=45)


# --------------------------------------------------------------------------- #
# Image: crop
# --------------------------------------------------------------------------- #


def test_crop_basic():
    img = image_service.open_image(make_image_bytes("PNG", size=(100, 80)))
    out = image_service.crop_image(img, left=10, top=10, right=60, bottom=50)
    assert out.size == (50, 40)


def test_crop_out_of_range():
    import pytest

    from app.core.exceptions import ValidationError

    img = image_service.open_image(make_image_bytes("PNG", size=(100, 80)))
    with pytest.raises(ValidationError):
        image_service.crop_image(img, left=0, top=0, right=200, bottom=50)


# --------------------------------------------------------------------------- #
# Image: convert / dpi / print sheet
# --------------------------------------------------------------------------- #


def test_convert_png_to_jpeg_bytes():
    img = image_service.open_image(make_image_bytes("PNG"))
    out = image_service.encode_image(img, "JPEG")
    assert out[:3] == b"\xff\xd8\xff"


def test_dpi_written_to_png():
    img = image_service.open_image(make_image_bytes("PNG"))
    data = image_service.encode_image(img, "PNG", dpi=300)
    reloaded = Image.open(io.BytesIO(data))
    dpi = reloaded.info.get("dpi", (0, 0))
    assert round(dpi[0]) == 300


def test_build_print_sheet_copies():
    img = image_service.open_image(make_image_bytes("PNG", size=(200, 260)))
    sheet = image_service.build_print_sheet(img, rows=4, cols=2, dpi=72)
    # 6x4 inch at 72 dpi => 432 x 288 px
    assert sheet.size == (432, 288)
    assert sheet.mode == "RGB"


def test_build_print_sheet_validation():
    import pytest

    from app.core.exceptions import ValidationError

    img = image_service.open_image(make_image_bytes("PNG", size=(200, 260)))
    with pytest.raises(ValidationError):
        image_service.build_print_sheet(img, rows=0, cols=2)


def test_print_sheet_to_pdf():
    img = image_service.open_image(make_image_bytes("PNG", size=(150, 200)))
    sheet = image_service.build_print_sheet(img, rows=2, cols=2, dpi=72)
    pdf = image_service.image_to_pdf_from_pil(sheet, dpi=72)
    assert pdf[:5] == b"%PDF-"


# --------------------------------------------------------------------------- #
# PDF: compress
# --------------------------------------------------------------------------- #


def test_compress_pdf_returns_pdf():
    out = pdf_service.compress_pdf("doc.pdf", make_pdf_bytes(3), level="medium")
    assert out[:5] == b"%PDF-"
    import fitz

    with fitz.open(stream=out, filetype="pdf") as doc:
        assert doc.page_count == 3


def test_compress_pdf_invalid_level():
    import pytest

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.compress_pdf("doc.pdf", make_pdf_bytes(1), level="extreme")


# --------------------------------------------------------------------------- #
# PDF: extract / delete / reorder / rotate
# --------------------------------------------------------------------------- #


def test_extract_pages():
    out = pdf_service.extract_pages("doc.pdf", make_pdf_bytes(5), "2,4")
    import fitz

    with fitz.open(stream=out, filetype="pdf") as doc:
        assert doc.page_count == 2


def test_delete_pages():
    out = pdf_service.delete_pages("doc.pdf", make_pdf_bytes(5), "1")
    import fitz

    with fitz.open(stream=out, filetype="pdf") as doc:
        assert doc.page_count == 4


def test_delete_all_pages_rejected():
    import pytest

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.delete_pages("doc.pdf", make_pdf_bytes(2), "1-2")


def test_reorder_pages():
    out = pdf_service.reorder_pages("doc.pdf", make_pdf_bytes(3), [3, 1, 2])
    import fitz

    with fitz.open(stream=out, filetype="pdf") as doc:
        assert doc.page_count == 3


def test_reorder_incomplete_order():
    import pytest

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.reorder_pages("doc.pdf", make_pdf_bytes(3), [1, 2])


def test_rotate_all_pages():
    out = pdf_service.rotate_pages("doc.pdf", make_pdf_bytes(2), 90)
    import fitz

    with fitz.open(stream=out, filetype="pdf") as doc:
        assert doc[0].rotation == 90


def test_rotate_zero_rejected():
    import pytest

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.rotate_pages("doc.pdf", make_pdf_bytes(1), 0)


# --------------------------------------------------------------------------- #
# PDF: split / page numbers / watermark / to images
# --------------------------------------------------------------------------- #


def test_split_by_ranges():
    outputs = pdf_service.split_pdf("doc.pdf", make_pdf_bytes(4), "1-2;3-4")
    assert len(outputs) == 2
    import fitz

    with fitz.open(stream=outputs[0][1], filetype="pdf") as doc:
        assert doc.page_count == 2


def test_split_each_page_when_empty():
    outputs = pdf_service.split_pdf("doc.pdf", make_pdf_bytes(3), "")
    assert len(outputs) == 3


def test_add_page_numbers():
    out = pdf_service.add_page_numbers(
        "doc.pdf", make_pdf_bytes(2), position="bottom-center", start=1
    )
    assert out[:5] == b"%PDF-"


def test_add_page_numbers_invalid_position():
    import pytest

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.add_page_numbers("doc.pdf", make_pdf_bytes(1), position="middle")


def test_add_watermark():
    out = pdf_service.add_watermark(
        "doc.pdf", make_pdf_bytes(1), text="CONFIDENTIAL", opacity=0.3
    )
    assert out[:5] == b"%PDF-"


def test_add_watermark_empty_text():
    import pytest

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.add_watermark("doc.pdf", make_pdf_bytes(1), text="  ")


def test_pdf_to_images():
    images = pdf_service.pdf_to_images("doc.pdf", make_pdf_bytes(3), dpi=72)
    assert len(images) == 3
    assert images[0][0].endswith(".jpg")
    assert images[0][1][:3] == b"\xff\xd8\xff"


def test_pdf_to_images_invalid_format():
    import pytest

    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.pdf_to_images("doc.pdf", make_pdf_bytes(1), fmt="GIF")


# --------------------------------------------------------------------------- #
# API smoke tests for new endpoints
# --------------------------------------------------------------------------- #


def _api_client():
    from fastapi.testclient import TestClient

    from app.main import app

    return TestClient(app)


def test_api_convert_image():
    client = _api_client()
    r = client.post(
        "/api/v1/image/convert",
        files={"file": ("a.png", make_image_bytes("PNG"), "image/png")},
        data={"output_format": "JPEG", "quality": "80"},
    )
    assert r.status_code == 200, r.text
    assert r.content[:3] == b"\xff\xd8\xff"


def test_api_rotate_image():
    client = _api_client()
    r = client.post(
        "/api/v1/image/rotate",
        files={"file": ("a.png", make_image_bytes("PNG", size=(60, 40)), "image/png")},
        data={"rotate": "90", "output_format": "PNG"},
    )
    assert r.status_code == 200, r.text
    img = Image.open(io.BytesIO(r.content))
    assert img.size == (40, 60)


def test_api_crop_image():
    client = _api_client()
    r = client.post(
        "/api/v1/image/crop",
        files={"file": ("a.png", make_image_bytes("PNG", size=(100, 80)), "image/png")},
        data={"left": "10", "top": "10", "right": "60", "bottom": "50"},
    )
    assert r.status_code == 200, r.text
    img = Image.open(io.BytesIO(r.content))
    assert img.size == (50, 40)


def test_api_change_dpi():
    client = _api_client()
    r = client.post(
        "/api/v1/image/dpi",
        files={"file": ("a.png", make_image_bytes("PNG"), "image/png")},
        data={"dpi": "300", "output_format": "PNG"},
    )
    assert r.status_code == 200, r.text
    assert r.headers.get("x-dpi") == "300"


def test_api_print_sheet_pdf():
    client = _api_client()
    r = client.post(
        "/api/v1/image/print-sheet",
        files={"file": ("a.png", make_image_bytes("PNG", size=(200, 260)), "image/png")},
        data={"rows": "4", "cols": "2", "dpi": "72", "output": "pdf"},
    )
    assert r.status_code == 200, r.text
    assert r.content[:5] == b"%PDF-"


def test_api_split_pdf_zip():
    client = _api_client()
    r = client.post(
        "/api/v1/pdf/split",
        files={"file": ("a.pdf", make_pdf_bytes(4), "application/pdf")},
        data={"ranges": "1-2;3-4"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(io.BytesIO(r.content)) as archive:
        assert len(archive.namelist()) == 2


def test_api_watermark_pdf():
    client = _api_client()
    r = client.post(
        "/api/v1/pdf/watermark",
        files={"file": ("a.pdf", make_pdf_bytes(2), "application/pdf")},
        data={"text": "DRAFT", "opacity": "0.2"},
    )
    assert r.status_code == 200, r.text
    assert r.content[:5] == b"%PDF-"


def test_api_pdf_to_jpg_zip():
    client = _api_client()
    r = client.post(
        "/api/v1/pdf/to-jpg",
        files={"file": ("a.pdf", make_pdf_bytes(3), "application/pdf")},
        data={"dpi": "72"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/zip"


def test_api_compress_pdf():
    client = _api_client()
    r = client.post(
        "/api/v1/pdf/compress",
        files={"file": ("a.pdf", make_pdf_bytes(2), "application/pdf")},
        data={"level": "medium"},
    )
    assert r.status_code == 200, r.text
    assert r.content[:5] == b"%PDF-"
