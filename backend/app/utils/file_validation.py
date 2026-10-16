"""File type detection and validation based on actual content (magic bytes).

Extensions are never trusted. We sniff the leading bytes of the stream and,
where relevant, cross-check with the Pillow/PyMuPDF parsers.
"""
from __future__ import annotations

import io
from typing import Final

from PIL import Image, UnidentifiedImageError

from app.core.exceptions import EmptyFileError, UnsupportedFileTypeError

# --- Magic byte signatures ---
_PNG: Final = b"\x89PNG\r\n\x1a\n"
_JPEG: Final = b"\xff\xd8\xff"
_GIF87: Final = b"GIF87a"
_GIF89: Final = b"GIF89a"
_BMP: Final = b"BM"
_TIFF_LE: Final = b"II*\x00"
_TIFF_BE: Final = b"MM\x00*"
_WEBP_RIFF: Final = b"RIFF"
_WEBP_TAG: Final = b"WEBP"

PDF_SIGNATURE: Final = b"%PDF-"
ZIP_SIGNATURES: Final = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")

IMAGE_MIME_BY_FORMAT: Final = {
    "PNG": "image/png",
    "JPEG": "image/jpeg",
    "GIF": "image/gif",
    "BMP": "image/bmp",
    "TIFF": "image/tiff",
    "WEBP": "image/webp",
}

# Formats we support for *encoding* (saving).
SUPPORTED_OUTPUT_IMAGE_FORMATS: Final = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "WEBP": ".webp",
    "BMP": ".bmp",
    "TIFF": ".tiff",
}

PDF_MIME: Final = "application/pdf"


def is_pdf(data: bytes) -> bool:
    return data[:5] == PDF_SIGNATURE


def is_zip(data: bytes) -> bool:
    return any(data.startswith(sig) for sig in ZIP_SIGNATURES)


def is_image(data: bytes) -> bool:
    if data.startswith((_PNG, _JPEG, _GIF87, _GIF89, _BMP, _TIFF_LE, _TIFF_BE)):
        return True
    if data.startswith(_WEBP_RIFF) and data[8:12] == _WEBP_TAG:
        return True
    return False


def detect_image_format(data: bytes) -> str | None:
    """Return the Pillow format name for image bytes, or None if not an image."""
    if not data:
        return None
    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = img.format
            # Force decoding of the header/frame to catch truncated/corrupt data.
            img.verify()
        return fmt
    except (UnidentifiedImageError, OSError, ValueError):
        return None


def _check_not_empty(data: bytes) -> None:
    if not data:
        raise EmptyFileError("The uploaded file is empty.")


def validate_pdf_bytes(data: bytes, *, filename: str = "file.pdf") -> None:
    """Validate that bytes are a real PDF."""
    _check_not_empty(data)
    if not is_pdf(data):
        raise UnsupportedFileTypeError(
            f"'{filename}' is not a valid PDF file. Please upload a PDF."
        )
    # Deeper check: ensure a PDF parser can read a trailer/page tree.
    try:
        import fitz  # PyMuPDF

        with fitz.open(stream=data, filetype="pdf") as doc:
            if doc.page_count <= 0:
                raise UnsupportedFileTypeError(
                    f"'{filename}' contains no readable pages."
                )
    except UnsupportedFileTypeError:
        raise
    except Exception as exc:  # noqa: BLE001 - convert parser errors to 4xx
        raise UnsupportedFileTypeError(
            f"'{filename}' appears to be a corrupt or unsupported PDF."
        ) from exc


def validate_image_bytes(data: bytes, *, filename: str = "image") -> str:
    """Validate image bytes and return the detected format name."""
    _check_not_empty(data)
    if not is_image(data):
        raise UnsupportedFileTypeError(
            f"'{filename}' is not a supported image (PNG, JPG, WEBP, GIF, BMP, TIFF)."
        )
    fmt = detect_image_format(data)
    if fmt is None:
        raise UnsupportedFileTypeError(
            f"'{filename}' looks like an image but could not be decoded."
        )
    if fmt.upper() not in IMAGE_MIME_BY_FORMAT:
        raise UnsupportedFileTypeError(
            f"Image format '{fmt}' is not supported."
        )
    return fmt.upper()
