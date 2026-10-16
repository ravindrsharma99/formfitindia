"""Tests for file validation utilities."""
from __future__ import annotations

import pytest

from app.core.exceptions import EmptyFileError, UnsupportedFileTypeError
from app.tests.conftest import make_image_bytes, make_pdf_bytes
from app.utils.file_validation import (
    detect_image_format,
    is_image,
    is_pdf,
    validate_image_bytes,
    validate_pdf_bytes,
)


def test_detect_png():
    assert is_image(make_image_bytes("PNG"))
    assert detect_image_format(make_image_bytes("PNG")) == "PNG"


def test_detect_jpeg():
    assert is_image(make_image_bytes("JPEG"))
    assert detect_image_format(make_image_bytes("JPEG")) == "JPEG"


def test_detect_webp():
    assert detect_image_format(make_image_bytes("WEBP")) == "WEBP"


def test_is_pdf():
    assert is_pdf(make_pdf_bytes())
    assert not is_pdf(b"not a pdf at all")


def test_validate_pdf_rejects_non_pdf():
    with pytest.raises(UnsupportedFileTypeError):
        validate_pdf_bytes(b"just some text", filename="notes.txt")


def test_validate_pdf_rejects_empty():
    with pytest.raises(EmptyFileError):
        validate_pdf_bytes(b"", filename="empty.pdf")


def test_validate_pdf_rejects_fake_extension():
    # A PNG renamed to .pdf must still be rejected (content-based validation).
    with pytest.raises(UnsupportedFileTypeError):
        validate_pdf_bytes(make_image_bytes("PNG"), filename="fake.pdf")


def test_validate_image_rejects_pdf():
    with pytest.raises(UnsupportedFileTypeError):
        validate_image_bytes(make_pdf_bytes(), filename="doc.pdf")


def test_validate_image_rejects_garbage():
    with pytest.raises(UnsupportedFileTypeError):
        validate_image_bytes(b"\x00\x01\x02\x03 random", filename="x.png")


def test_validate_image_rejects_empty():
    with pytest.raises(EmptyFileError):
        validate_image_bytes(b"", filename="x.png")


def test_validate_image_truncated():
    # Take a valid PNG and truncate it: detection should fail.
    data = make_image_bytes("PNG")
    truncated = data[: len(data) // 2]
    with pytest.raises(UnsupportedFileTypeError):
        validate_image_bytes(truncated, filename="half.png")


def test_validate_image_ok():
    fmt = validate_image_bytes(make_image_bytes("JPEG"), filename="photo.jpg")
    assert fmt == "JPEG"
