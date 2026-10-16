"""Tests for PDF processing services."""
from __future__ import annotations

import pytest

from app.core.exceptions import (
    PasswordProtectedError,
    ProcessingError,
    UnsupportedFileTypeError,
    ValidationError,
)
from app.services import pdf_service
from app.tests.conftest import make_image_bytes, make_locked_pdf_bytes, make_pdf_bytes


def test_merge_two_pdfs():
    a = make_pdf_bytes(2, "A")
    b = make_pdf_bytes(3, "B")
    merged = pdf_service.merge_pdfs([("a.pdf", a), ("b.pdf", b)])
    assert merged[:5] == b"%PDF-"

    import fitz

    with fitz.open(stream=merged, filetype="pdf") as doc:
        assert doc.page_count == 5


def test_merge_requires_two():
    a = make_pdf_bytes(1)
    with pytest.raises(ValidationError):
        pdf_service.merge_pdfs([("a.pdf", a)])


def test_merge_rejects_non_pdf():
    a = make_pdf_bytes(1)
    with pytest.raises(UnsupportedFileTypeError):
        pdf_service.merge_pdfs([("a.pdf", a), ("image.pdf", make_image_bytes("PNG"))])


def test_merge_rejects_corrupt_pdf():
    a = make_pdf_bytes(1)
    corrupt = b"%PDF-1.4\nthis is not really a pdf body"
    with pytest.raises(UnsupportedFileTypeError):
        pdf_service.merge_pdfs([("a.pdf", a), ("bad.pdf", corrupt)])


def test_merge_rejects_password_protected_pdf():
    a = make_pdf_bytes(1)
    locked = make_locked_pdf_bytes()
    with pytest.raises(PasswordProtectedError) as exc:
        pdf_service.merge_pdfs([("a.pdf", a), ("locked.pdf", locked)])
    # The message should name the offending file so the user knows which one.
    assert "locked.pdf" in str(exc.value)


def test_pdf_info_rejects_password_protected_pdf():
    with pytest.raises(PasswordProtectedError):
        pdf_service.pdf_info("locked.pdf", make_locked_pdf_bytes())


def test_pdf_info():
    info = pdf_service.pdf_info("doc.pdf", make_pdf_bytes(4))
    assert info["page_count"] == 4
    assert info["width"] > 0 and info["height"] > 0


def test_parse_page_selection_basic():
    assert pdf_service.parse_page_selection("1,3,5", 10) == [0, 2, 4]


def test_parse_page_selection_range():
    assert pdf_service.parse_page_selection("2-4", 10) == [1, 2, 3]


def test_parse_page_selection_mixed_dedup():
    assert pdf_service.parse_page_selection("1,1,3-4", 10) == [0, 2, 3]


def test_parse_page_selection_out_of_range():
    with pytest.raises(ValidationError):
        pdf_service.parse_page_selection("99", 3)


def test_parse_page_selection_invalid_range():
    with pytest.raises(ValidationError):
        pdf_service.parse_page_selection("5-2", 10)


def test_parse_page_selection_empty():
    with pytest.raises(ValidationError):
        pdf_service.parse_page_selection("", 3)


def test_parse_page_selection_garbage():
    with pytest.raises(ValidationError):
        pdf_service.parse_page_selection("abc", 3)
