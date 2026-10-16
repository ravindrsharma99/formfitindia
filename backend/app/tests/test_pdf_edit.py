"""Tests for the Phase 3 PDF editing tools.

These exercise the metadata, crop, annotate, grayscale, N-up, flatten,
remove-annotations, extract-images and page-size endpoints through the API,
plus a few service-level checks.
"""
from __future__ import annotations

import io
import zipfile

import fitz
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import pdf_service
from app.tests.conftest import make_image_bytes, make_pdf_bytes

client = TestClient(app)

PDF_MIME = "application/pdf"


def _files(name: str, data: bytes, mime: str = PDF_MIME) -> dict:
    return {"file": (name, data, mime)}


def _pdf_with_image(pages: int = 1) -> bytes:
    """A PDF whose pages each embed a small PNG."""
    doc = fitz.open()
    img = make_image_bytes("PNG", size=(120, 90), color=(10, 120, 200))
    for i in range(pages):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 100), f"image page {i + 1}")
        page.insert_image(fitz.Rect(72, 140, 300, 300), stream=img)
    data = doc.tobytes()
    doc.close()
    return data


def _pdf_with_annotation(pages: int = 1) -> bytes:
    """A PDF whose pages each carry a free-text annotation."""
    doc = fitz.open()
    for i in range(pages):
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 100), f"annotated page {i + 1}")
        annot = page.add_freetext_annot(fitz.Rect(72, 140, 320, 180), f"note {i + 1}")
        annot.update()
    data = doc.tobytes()
    doc.close()
    return data


def _assert_pdf(response) -> None:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.content[:5] == b"%PDF-"


def _open(data: bytes) -> fitz.Document:
    return fitz.open(stream=data, filetype="pdf")


# --------------------------------------------------------------------------- #
# Metadata
# --------------------------------------------------------------------------- #


def test_metadata_get_returns_json():
    r = client.post("/api/v1/pdf/metadata", files=_files("doc.pdf", make_pdf_bytes(2)))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["meta"]["page_count"] == 2
    assert body["meta"]["title"] == ""


def test_metadata_set_returns_updated_pdf():
    r = client.post(
        "/api/v1/pdf/metadata",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"mode": "set", "title": "My Title", "author": "Ada"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.metadata["title"] == "My Title"
        assert doc.metadata["author"] == "Ada"


def test_metadata_fields_imply_set_mode():
    # Supplying a field without an explicit mode should write the metadata.
    r = client.post(
        "/api/v1/pdf/metadata",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"subject": "Quarterly report"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.metadata["subject"] == "Quarterly report"


def test_metadata_set_without_fields_rejected():
    r = client.post(
        "/api/v1/pdf/metadata",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"mode": "set"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_metadata_invalid_mode_rejected():
    r = client.post(
        "/api/v1/pdf/metadata",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"mode": "frobnicate"},
    )
    assert r.status_code == 400


def test_metadata_rejects_non_pdf():
    r = client.post(
        "/api/v1/pdf/metadata",
        files=_files("note.txt", b"hello world", "text/plain"),
    )
    assert r.status_code == 415


# --------------------------------------------------------------------------- #
# Crop
# --------------------------------------------------------------------------- #


def test_crop_valid_produces_pdf():
    r = client.post(
        "/api/v1/pdf/crop",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"left": "10", "top": "10", "right": "500", "bottom": "700"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 2
        assert doc[0].rect.width == pytest.approx(490, abs=1)


def test_crop_negative_rejected():
    r = client.post(
        "/api/v1/pdf/crop",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"left": "-5", "top": "0", "right": "500", "bottom": "700"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_crop_beyond_page_width_rejected():
    r = client.post(
        "/api/v1/pdf/crop",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"left": "0", "top": "0", "right": "1000", "bottom": "700"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_crop_empty_area_rejected():
    r = client.post(
        "/api/v1/pdf/crop",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"left": "100", "top": "100", "right": "100", "bottom": "200"},
    )
    assert r.status_code == 400


def test_crop_page_selection_out_of_range_rejected():
    r = client.post(
        "/api/v1/pdf/crop",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={
            "left": "10",
            "top": "10",
            "right": "500",
            "bottom": "700",
            "pages": "9",
        },
    )
    assert r.status_code == 400


# --------------------------------------------------------------------------- #
# Annotate
# --------------------------------------------------------------------------- #


def test_annotate_adds_annotation():
    r = client.post(
        "/api/v1/pdf/annotate",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={
            "text": "Please review",
            "page": "1",
            "x": "72",
            "y": "150",
            "font_size": "14",
            "color": "ff0000",
        },
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert len(list(doc[0].annots() or [])) >= 1


def test_annotate_empty_text_rejected():
    r = client.post(
        "/api/v1/pdf/annotate",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"text": "   "},
    )
    assert r.status_code == 400


def test_annotate_bad_color_rejected():
    r = client.post(
        "/api/v1/pdf/annotate",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"text": "hi", "color": "not-a-color"},
    )
    assert r.status_code == 400


# --------------------------------------------------------------------------- #
# Grayscale
# --------------------------------------------------------------------------- #


def test_grayscale_produces_pdf():
    r = client.post(
        "/api/v1/pdf/grayscale", files=_files("doc.pdf", make_pdf_bytes(2))
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 2


def test_grayscale_service_returns_pdf():
    out = pdf_service.grayscale_pdf("doc.pdf", make_pdf_bytes(1), dpi=72)
    assert out[:5] == b"%PDF-"


# --------------------------------------------------------------------------- #
# N-up
# --------------------------------------------------------------------------- #


def test_nup_reduces_page_count():
    r = client.post(
        "/api/v1/pdf/n-up",
        files=_files("doc.pdf", make_pdf_bytes(6)),
        data={"cols": "3", "rows": "2"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 1


def test_nup_partial_last_sheet():
    r = client.post(
        "/api/v1/pdf/n-up",
        files=_files("doc.pdf", make_pdf_bytes(7)),
        data={"cols": "3", "rows": "2"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 2


@pytest.mark.parametrize("grid", [{"cols": "0", "rows": "1"}, {"cols": "9", "rows": "1"}])
def test_nup_invalid_grid_rejected(grid):
    r = client.post(
        "/api/v1/pdf/n-up",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data=grid,
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


# --------------------------------------------------------------------------- #
# Flatten
# --------------------------------------------------------------------------- #


def test_flatten_produces_pdf():
    r = client.post("/api/v1/pdf/flatten", files=_files("doc.pdf", make_pdf_bytes(2)))
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 2


def test_flatten_burns_annotations():
    r = client.post(
        "/api/v1/pdf/flatten", files=_files("a.pdf", _pdf_with_annotation(1))
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert len(list(doc[0].annots() or [])) == 0


# --------------------------------------------------------------------------- #
# Remove annotations
# --------------------------------------------------------------------------- #


def test_remove_annotations_all_pages():
    r = client.post(
        "/api/v1/pdf/remove-annotations",
        files=_files("a.pdf", _pdf_with_annotation(2)),
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 2
        assert len(list(doc[0].annots() or [])) == 0
        assert len(list(doc[1].annots() or [])) == 0


def test_remove_annotations_page_selection():
    r = client.post(
        "/api/v1/pdf/remove-annotations",
        files=_files("a.pdf", _pdf_with_annotation(2)),
        data={"pages": "1"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert len(list(doc[0].annots() or [])) == 0
        assert len(list(doc[1].annots() or [])) == 1


def test_remove_annotations_bad_selection_rejected():
    r = client.post(
        "/api/v1/pdf/remove-annotations",
        files=_files("a.pdf", _pdf_with_annotation(1)),
        data={"pages": "99"},
    )
    assert r.status_code == 400


# --------------------------------------------------------------------------- #
# Extract images
# --------------------------------------------------------------------------- #


def test_extract_images_returns_zip():
    r = client.post(
        "/api/v1/pdf/extract-images", files=_files("a.pdf", _pdf_with_image(2))
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/zip"
    assert int(r.headers["x-image-count"]) >= 1
    with zipfile.ZipFile(io.BytesIO(r.content)) as archive:
        assert archive.namelist()
        assert archive.read(archive.namelist()[0])[:4] in (
            b"\x89PNG",
            b"\xff\xd8\xff\xe0",
        )


def test_extract_images_text_only_rejected():
    r = client.post(
        "/api/v1/pdf/extract-images", files=_files("a.pdf", make_pdf_bytes(2))
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"
    assert "No embedded images" in r.json()["error"]["message"]


# --------------------------------------------------------------------------- #
# Page size
# --------------------------------------------------------------------------- #


def test_page_size_a4():
    r = client.post(
        "/api/v1/pdf/page-size",
        files=_files("a.pdf", make_pdf_bytes(2)),
        data={"target": "a4"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 2
        assert doc[0].rect.width == pytest.approx(595, abs=1)
        assert doc[0].rect.height == pytest.approx(842, abs=1)


def test_page_size_letter_landscape():
    r = client.post(
        "/api/v1/pdf/page-size",
        files=_files("a.pdf", make_pdf_bytes(1)),
        data={"target": "letter", "orientation": "landscape"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc[0].rect.width == pytest.approx(792, abs=1)
        assert doc[0].rect.height == pytest.approx(612, abs=1)


def test_page_size_fit_keeps_page():
    r = client.post(
        "/api/v1/pdf/page-size",
        files=_files("a.pdf", make_pdf_bytes(1)),
        data={"target": "fit"},
    )
    _assert_pdf(r)


def test_page_size_invalid_target_rejected():
    r = client.post(
        "/api/v1/pdf/page-size",
        files=_files("a.pdf", make_pdf_bytes(1)),
        data={"target": "poster"},
    )
    assert r.status_code == 400


def test_page_size_invalid_orientation_rejected():
    r = client.post(
        "/api/v1/pdf/page-size",
        files=_files("a.pdf", make_pdf_bytes(1)),
        data={"target": "a4", "orientation": "diagonal"},
    )
    assert r.status_code == 400
