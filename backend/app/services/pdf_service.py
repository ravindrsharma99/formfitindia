"""PDF processing helpers built on PyMuPDF (fitz) and pypdf."""
from __future__ import annotations

import base64
import datetime
import difflib
import io
import math

import fitz
from pypdf import PdfReader, PdfWriter

from app.core.exceptions import PasswordProtectedError, ProcessingError, ValidationError
from app.utils.file_validation import validate_pdf_bytes


def _require_bytes(name: str, data: bytes) -> None:
    validate_pdf_bytes(data, filename=name)


def _password_message(name: str) -> str:
    return (
        f"'{name}' is password protected. Remove its password first (open the file "
        "with its password, then save an unlocked copy) and try again."
    )


def _ensure_readable(reader: "PdfReader", name: str) -> None:
    """Decrypt `reader` when possible, raising a clear error when it is locked.

    Note: pypdf does not raise when the empty password fails — it returns
    ``PasswordType.NOT_DECRYPTED``, which is falsy. Checking the return value is
    what turns a locked PDF into a helpful message instead of a generic failure.
    """
    if not reader.is_encrypted:
        return
    try:
        status = reader.decrypt("")
    except Exception as exc:  # noqa: BLE001
        raise PasswordProtectedError(_password_message(name)) from exc
    if not status:
        raise PasswordProtectedError(_password_message(name))


def merge_pdfs(files: list[tuple[str, bytes]]) -> bytes:
    """Merge multiple PDFs (in order) into a single PDF.

    `files` is a list of (filename, bytes).
    """
    if len(files) < 2:
        raise ValidationError("Provide at least two PDF files to merge.")

    writer = PdfWriter()
    for name, data in files:
        _require_bytes(name, data)
        reader = PdfReader(io.BytesIO(data))
        _ensure_readable(reader, name)
        try:
            for page in reader.pages:
                writer.add_page(page)
        except Exception as exc:  # noqa: BLE001
            raise ProcessingError(f"Failed to read pages from '{name}'.") from exc

    out = io.BytesIO()
    try:
        writer.write(out)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to write the merged PDF.") from exc
    finally:
        writer.close()
    return out.getvalue()


def pdf_info(name: str, data: bytes) -> dict:
    _require_bytes(name, data)
    reader = PdfReader(io.BytesIO(data))
    _ensure_readable(reader, name)
    page_count = len(reader.pages)
    first = reader.pages[0]
    width = float(first.mediabox.width)
    height = float(first.mediabox.height)
    encrypted = reader.is_encrypted
    return {
        "page_count": page_count,
        "width": width,
        "height": height,
        "encrypted": encrypted,
        "size_bytes": len(data),
    }


def parse_page_selection(spec: str, page_count: int) -> list[int]:
    """Parse a 1-based page selection like '1,3,5-7' into 0-based indices."""
    if not spec or not spec.strip():
        raise ValidationError("No pages were selected.")
    indices: list[int] = []
    seen: set[int] = set()
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            try:
                start_s, end_s = part.split("-", 1)
                start, end = int(start_s), int(end_s)
            except ValueError as exc:
                raise ValidationError(f"Invalid page range '{part}'.") from exc
            if start > end:
                raise ValidationError(f"Invalid page range '{part}' (start > end).")
            rng = range(start, end + 1)
        else:
            try:
                rng = [int(part)]
            except ValueError as exc:
                raise ValidationError(f"Invalid page number '{part}'.") from exc
        for p in rng:
            if p < 1 or p > page_count:
                raise ValidationError(
                    f"Page {p} is out of range (document has {page_count} pages)."
                )
            idx = p - 1
            if idx not in seen:
                seen.add(idx)
                indices.append(idx)
    if not indices:
        raise ValidationError("No valid pages were selected.")
    return indices


# --------------------------------------------------------------------------- #
# Higher-level PDF tools
# --------------------------------------------------------------------------- #


def _open_doc(name: str, data: bytes) -> "fitz.Document":
    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError(f"Could not open '{name}'.") from exc
    if doc.is_encrypted and not doc.authenticate(""):
        doc.close()
        raise PasswordProtectedError(_password_message(name))
    if doc.needs_pass:
        doc.close()
        raise PasswordProtectedError(_password_message(name))
    return doc


def _page_count(data: bytes) -> int:
    with fitz.open(stream=data, filetype="pdf") as doc:
        return doc.page_count


def _write_doc(doc: "fitz.Document", **kwargs) -> bytes:
    try:
        return doc.tobytes(**kwargs)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to write the PDF.") from exc


def compress_pdf(name: str, data: bytes, level: str = "medium") -> bytes:
    """Reduce PDF size by cleaning up and recompressing streams.

    * ``low``   – deduplicate and deflate streams.
    * ``medium``– the above plus garbage collection of unused objects.
    * ``high``  – the above plus font subsetting.
    """
    validate_pdf_bytes(data, filename=name)
    if level not in ("low", "medium", "high"):
        raise ValidationError("Compression level must be low, medium or high.")

    doc = _open_doc(name, data)
    try:
        if level == "high":
            try:
                doc.subset_fonts()
            except Exception:  # noqa: BLE001 - subsetting is best-effort
                pass
        garbage = 2 if level == "low" else 4
        return doc.tobytes(garbage=garbage, deflate=True, clean=True)
    finally:
        doc.close()


def extract_pages(name: str, data: bytes, spec: str) -> bytes:
    """Return a new PDF containing only the selected pages."""
    validate_pdf_bytes(data, filename=name)
    total = _page_count(data)
    indices = parse_page_selection(spec, total)
    src = _open_doc(name, data)
    out = fitz.open()
    try:
        for idx in indices:
            out.insert_pdf(src, from_page=idx, to_page=idx)
        return out.tobytes(garbage=3, deflate=True)
    finally:
        out.close()
        src.close()


def delete_pages(name: str, data: bytes, spec: str) -> bytes:
    """Return a new PDF with the selected pages removed."""
    validate_pdf_bytes(data, filename=name)
    total = _page_count(data)
    if total == 0:
        raise ProcessingError("The PDF has no pages.")
    remove = set(parse_page_selection(spec, total))
    keep = [i for i in range(total) if i not in remove]
    if not keep:
        raise ValidationError("You cannot delete every page.")
    src = _open_doc(name, data)
    out = fitz.open()
    try:
        for idx in keep:
            out.insert_pdf(src, from_page=idx, to_page=idx)
        return out.tobytes(garbage=3, deflate=True)
    finally:
        out.close()
        src.close()


def reorder_pages(name: str, data: bytes, order: list[int]) -> bytes:
    """Return a new PDF with pages in the given 1-based order."""
    validate_pdf_bytes(data, filename=name)
    total = _page_count(data)
    if sorted(order) != list(range(1, total + 1)):
        raise ValidationError(
            f"Order must include each page exactly once (1-{total})."
        )
    src = _open_doc(name, data)
    out = fitz.open()
    try:
        for page_no in order:
            idx = page_no - 1
            out.insert_pdf(src, from_page=idx, to_page=idx)
        return out.tobytes(garbage=3, deflate=True)
    finally:
        out.close()
        src.close()


def rotate_pages(name: str, data: bytes, degrees: int, spec: str | None = None) -> bytes:
    """Rotate all pages, or only the pages in `spec`."""
    validate_pdf_bytes(data, filename=name)
    if degrees % 90 != 0:
        raise ValidationError("Rotation must be a multiple of 90 degrees.")
    degrees = degrees % 360
    if degrees == 0:
        raise ValidationError("Choose 90, 180 or 270 degrees.")
    doc = _open_doc(name, data)
    try:
        if spec and spec.strip():
            indices = parse_page_selection(spec, doc.page_count)
        else:
            indices = list(range(doc.page_count))
        for idx in indices:
            page = doc[idx]
            page.set_rotation((page.rotation + degrees) % 360)
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def split_pdf(name: str, data: bytes, ranges: str) -> list[tuple[str, bytes]]:
    """Split into multiple PDFs.

    `ranges` is a semicolon-separated list of page selections, e.g.
    "1-2;3;4-5". If empty, each page becomes its own file.
    """
    validate_pdf_bytes(data, filename=name)
    total = _page_count(data)
    src = _open_doc(name, data)
    outputs: list[tuple[str, bytes]] = []
    try:
        if not ranges.strip():
            groups = [str(i) for i in range(1, total + 1)]
        else:
            groups = [g.strip() for g in ranges.split(";") if g.strip()]
        if not groups:
            raise ValidationError("No page ranges were provided.")
        for i, group in enumerate(groups, start=1):
            indices = parse_page_selection(group, total)
            out = fitz.open()
            for idx in indices:
                out.insert_pdf(src, from_page=idx, to_page=idx)
            outputs.append((f"split-{i:02d}.pdf", out.tobytes(garbage=3, deflate=True)))
            out.close()
        return outputs
    finally:
        src.close()


def add_page_numbers(
    name: str,
    data: bytes,
    *,
    position: str = "bottom-center",
    start: int = 1,
    template: str = "{n}",
) -> bytes:
    """Stamp page numbers onto every page."""
    validate_pdf_bytes(data, filename=name)
    if position not in (
        "bottom-center",
        "bottom-right",
        "bottom-left",
        "top-center",
        "top-right",
        "top-left",
    ):
        raise ValidationError("Invalid page number position.")
    doc = _open_doc(name, data)
    try:
        for i, page in enumerate(doc):
            number = start + i
            text = template.replace("{n}", str(number)).replace("{total}", str(doc.page_count))
            rect = page.rect
            font_size = 11
            text_width = fitz.get_text_length(text, fontname="helv", fontsize=font_size)
            margin = 24
            if "left" in position:
                x = margin
            elif "right" in position:
                x = rect.width - margin - text_width
            else:
                x = (rect.width - text_width) / 2
            y = margin + font_size if position.startswith("top") else rect.height - margin
            page.insert_text(
                (x, y),
                text,
                fontsize=font_size,
                fontname="helv",
                color=(0.1, 0.1, 0.1),
            )
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def add_watermark(
    name: str,
    data: bytes,
    *,
    text: str,
    opacity: float = 0.2,
    angle: int = 45,
    font_size: int = 48,
) -> bytes:
    """Stamp a diagonal text watermark on every page."""
    validate_pdf_bytes(data, filename=name)
    if not text.strip():
        raise ValidationError("Watermark text cannot be empty.")
    opacity = max(0.02, min(1.0, opacity))
    angle = angle % 360
    doc = _open_doc(name, data)
    font = fitz.Font("helv")
    try:
        for page in doc:
            rect = page.rect
            text_width = font.text_length(text, fontsize=font_size)
            anchor = fitz.Point(
                max(8.0, (rect.width - text_width) / 2),
                rect.height / 2 + font_size * 0.35,
            )
            tw = fitz.TextWriter(rect)
            tw.append(anchor, text, font=font, fontsize=font_size)
            rad = math.radians(angle)
            matrix = fitz.Matrix(
                math.cos(rad), math.sin(rad), -math.sin(rad), math.cos(rad), 0, 0
            )
            tw.write_text(
                page, color=(0.5, 0.5, 0.5), opacity=opacity, morph=(anchor, matrix)
            )
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def pdf_to_images(
    name: str, data: bytes, *, dpi: int = 150, fmt: str = "JPEG", quality: int = 85
) -> list[tuple[str, bytes]]:
    """Render every PDF page to an image."""
    validate_pdf_bytes(data, filename=name)
    fmt = fmt.upper()
    if fmt not in ("JPEG", "PNG"):
        raise ValidationError("Output format must be JPEG or PNG.")
    dpi = max(36, min(600, dpi))
    quality = max(1, min(100, quality))
    doc = _open_doc(name, data)
    results: list[tuple[str, bytes]] = []
    try:
        for i, page in enumerate(doc, start=1):
            pix = page.get_pixmap(dpi=dpi)
            if fmt == "JPEG":
                img_bytes = pix.tobytes("jpeg", jpg_quality=quality)
                ext = "jpg"
            else:
                img_bytes = pix.tobytes("png")
                ext = "png"
            results.append((f"page-{i:03d}.{ext}", img_bytes))
            pix = None
        return results
    finally:
        doc.close()


# --------------------------------------------------------------------------- #
# Phase 2 tools
# --------------------------------------------------------------------------- #

# PDF permission bits (ISO 32000-1, table 22).
_PERM_PRINT = 4
_PERM_MODIFY = 8
_PERM_COPY = 16
_PERM_ANNOTATE = 32
_PERM_FORM = 256
_PERM_ACCESSIBILITY = 512
_PERM_ASSEMBLE = 1024
_PERM_PRINT_HQ = 2048


def unlock_pdf(name: str, data: bytes, password: str = "") -> bytes:
    """Remove password protection from a PDF using its known password."""
    validate_pdf_bytes(data, filename=name)
    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError(f"Could not open '{name}'.") from exc
    try:
        if doc.needs_pass and not doc.authenticate(password or ""):
            raise ValidationError(
                "Incorrect password. Enter the password used to protect this PDF."
            )
        # Saving without an `encryption` argument writes a decrypted copy.
        return _write_doc(doc)
    finally:
        doc.close()


def protect_pdf(
    name: str,
    data: bytes,
    *,
    user_password: str,
    owner_password: str | None = None,
    allow_printing: bool = True,
    allow_copying: bool = True,
    allow_modifying: bool = True,
) -> bytes:
    """Return an AES-256 encrypted copy of the PDF."""
    validate_pdf_bytes(data, filename=name)
    if not user_password:
        raise ValidationError("A password is required to protect the PDF.")
    if len(user_password) > 128:
        raise ValidationError("The password is too long (max 128 characters).")

    doc = _open_doc(name, data)  # rejects already-encrypted inputs with a clear message
    permissions = -1  # all permissions
    if not allow_printing:
        permissions &= ~(_PERM_PRINT | _PERM_PRINT_HQ)
    if not allow_copying:
        permissions &= ~(_PERM_COPY | _PERM_ACCESSIBILITY)
    if not allow_modifying:
        permissions &= ~(_PERM_MODIFY | _PERM_ANNOTATE | _PERM_FORM | _PERM_ASSEMBLE)
    try:
        return _write_doc(
            doc,
            encryption=fitz.PDF_ENCRYPT_AES_256,
            user_pw=user_password,
            owner_pw=owner_password or user_password,
            permissions=permissions,
        )
    finally:
        doc.close()


def extract_text(name: str, data: bytes, *, spec: str | None = None) -> str:
    """Extract the embedded text layer from a PDF (page selection optional)."""
    validate_pdf_bytes(data, filename=name)
    total = _page_count(data)
    indices = parse_page_selection(spec, total) if spec else list(range(total))
    doc = _open_doc(name, data)
    try:
        chunks: list[str] = []
        for i in indices:
            page = doc[i]
            text = page.get_text("text").strip()
            if text:
                chunks.append(text)
        return "\n\n".join(chunks)
    finally:
        doc.close()


def redact_pdf(name: str, data: bytes, *, terms: list[str], spec: str | None = None) -> bytes:
    """Black out every occurrence of the given terms and remove the text."""
    validate_pdf_bytes(data, filename=name)
    cleaned = [t for t in (terms or []) if t and t.strip()]
    if not cleaned:
        raise ValidationError("Enter at least one word or phrase to redact.")
    total = _page_count(data)
    indices = set(parse_page_selection(spec, total) if spec else range(total))
    doc = _open_doc(name, data)
    try:
        matches = 0
        for i in range(total):
            if i not in indices:
                continue
            page = doc[i]
            for term in cleaned:
                rects = page.search_for(term)
                for rect in rects:
                    page.add_redact_annot(rect)
                    matches += 1
            if matches:
                page.apply_redactions()
        if matches == 0:
            raise ValidationError("None of the given terms were found in the PDF.")
        return _write_doc(doc, garbage=4, deflate=True)
    finally:
        doc.close()


def sign_pdf(
    name: str,
    data: bytes,
    *,
    signature: bytes,
    page_number: int = 1,
    x: float | None = None,
    y: float | None = None,
    width: float | None = None,
) -> bytes:
    """Stamp a signature image onto a page (coordinates in points)."""
    validate_pdf_bytes(data, filename=name)
    if not signature:
        raise ValidationError("A signature image is required.")
    doc = _open_doc(name, data)
    try:
        total = doc.page_count
        index = max(1, min(total, page_number)) - 1
        page = doc[index]
        pw, ph = page.rect.width, page.rect.height
        sig_w = width if width and width > 0 else pw * 0.25
        # Preserve aspect ratio using the image's intrinsic size.
        try:
            pix = fitz.Pixmap(signature)
            ratio = pix.height / pix.width if pix.width else 0.4
        except Exception:  # noqa: BLE001
            ratio = 0.4
        sig_h = sig_w * ratio
        left = x if x is not None else pw - sig_w - 36
        top = y if y is not None else ph - sig_h - 36
        rect = fitz.Rect(left, top, left + sig_w, top + sig_h)
        page.insert_image(rect, stream=signature, overlay=True, keep_proportion=True)
        return _write_doc(doc, garbage=4, deflate=True)
    finally:
        doc.close()


# --------------------------------------------------------------------------- #
# Phase 3 tools
# --------------------------------------------------------------------------- #

# Editable document-info fields (PDF standard keys understood by fitz).
_METADATA_FIELDS = ("title", "author", "subject", "keywords", "creator")

# Standard paper sizes in points (width, height) for portrait orientation.
_PAPER_SIZES: dict[str, tuple[float, float]] = {
    "a4": (595.276, 841.89),
    "letter": (612.0, 792.0),
    "legal": (612.0, 1008.0),
}

_RASTER_DPI = 150


def get_metadata(name: str, data: bytes) -> dict:
    """Return the document information dictionary as a plain dict."""
    validate_pdf_bytes(data, filename=name)
    doc = _open_doc(name, data)
    try:
        md = doc.metadata or {}
        result = {field: (md.get(field) or "") for field in _METADATA_FIELDS}
        result["producer"] = md.get("producer") or ""
        result["format"] = md.get("format") or ""
        result["page_count"] = doc.page_count
        return result
    finally:
        doc.close()


def set_metadata(name: str, data: bytes, metadata: dict) -> bytes:
    """Set the given document-info fields, preserving unmentioned ones."""
    validate_pdf_bytes(data, filename=name)
    if not metadata:
        raise ValidationError("Provide at least one metadata field to set.")
    doc = _open_doc(name, data)
    try:
        current = dict(doc.metadata or {})
        for field in _METADATA_FIELDS:
            if field in metadata and metadata[field] is not None:
                current[field] = str(metadata[field])
        doc.set_metadata(current)
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def crop_pdf(
    name: str,
    data: bytes,
    left: float,
    top: float,
    right: float,
    bottom: float,
    *,
    pages: str = "",
) -> bytes:
    """Set the crop box of every page (or a page selection) in points."""
    validate_pdf_bytes(data, filename=name)
    if left < 0 or top < 0:
        raise ValidationError("Crop coordinates cannot be negative.")
    if right <= left or bottom <= top:
        raise ValidationError(
            "The crop area is empty. Ensure right is greater than left and "
            "bottom is greater than top."
        )
    doc = _open_doc(name, data)
    try:
        total = doc.page_count
        indices = (
            parse_page_selection(pages, total)
            if pages and pages.strip()
            else list(range(total))
        )
        rects: list[tuple[int, "fitz.Rect"]] = []
        for i in indices:
            page = doc[i]
            w, h = page.rect.width, page.rect.height
            if right > w + 0.01 or bottom > h + 0.01:
                raise ValidationError(
                    f"The crop area exceeds page {i + 1} "
                    f"({w:.0f} x {h:.0f} pt). Keep the coordinates inside the page."
                )
            rects.append((i, fitz.Rect(min(left, w), min(top, h), min(right, w), min(bottom, h))))
        for i, rect in rects:
            doc[i].set_cropbox(rect)
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def _parse_hex_color(value: str) -> tuple[float, float, float]:
    """Parse '#rrggbb' / 'rrggbb' (or a few names) into a 0-1 RGB tuple."""
    text = (value or "").strip().lstrip("#").lower()
    named = {
        "black": "000000",
        "white": "ffffff",
        "red": "ff0000",
        "green": "008000",
        "blue": "0000ff",
        "grey": "808080",
        "gray": "808080",
    }
    text = named.get(text, text)
    if len(text) == 3:
        text = "".join(ch * 2 for ch in text)
    if len(text) != 6:
        raise ValidationError("Color must be a hex value such as 'ff0000'.")
    try:
        r, g, b = (int(text[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    except ValueError as exc:
        raise ValidationError("Color must be a hex value such as 'ff0000'.") from exc
    return (r, g, b)


def annotate_pdf(
    name: str,
    data: bytes,
    text: str,
    page: int,
    x: float | None = None,
    y: float | None = None,
    font_size: int = 12,
    color_hex: str = "000000",
) -> bytes:
    """Add a free-text comment annotation to a single page."""
    validate_pdf_bytes(data, filename=name)
    if not text or not text.strip():
        raise ValidationError("Annotation text cannot be empty.")
    font_size = max(6, min(96, int(font_size)))
    color = _parse_hex_color(color_hex)
    doc = _open_doc(name, data)
    try:
        total = doc.page_count
        index = max(1, min(total, int(page))) - 1
        target = doc[index]
        px = x if x is not None else 36.0
        py = y if y is not None else 36.0
        width = fitz.get_text_length(text, fontname="helv", fontsize=font_size) + 10
        height = font_size * 1.8
        rect = fitz.Rect(px, py, px + max(width, font_size * 3), py + height)
        annot = target.add_freetext_annot(
            rect, text, fontsize=font_size, text_color=color
        )
        try:
            annot.set_info(title="FormFit")
        except Exception:  # noqa: BLE001 - info is cosmetic
            pass
        annot.update()
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def grayscale_pdf(name: str, data: bytes, *, dpi: int = _RASTER_DPI) -> bytes:
    """Convert every page to grayscale by rasterising and rebuilding."""
    validate_pdf_bytes(data, filename=name)
    dpi = max(36, min(600, dpi))
    src = _open_doc(name, data)
    out = fitz.open()
    try:
        for page in src:
            pix = page.get_pixmap(dpi=dpi, colorspace=fitz.csRGB)
            gray = fitz.Pixmap(fitz.csGRAY, pix)
            png = gray.tobytes("png")
            new_page = out.new_page(width=page.rect.width, height=page.rect.height)
            new_page.insert_image(new_page.rect, stream=png)
            pix = gray = None
        return _write_doc(out, garbage=3, deflate=True)
    finally:
        out.close()
        src.close()


def nup_pdf(name: str, data: bytes, cols: int = 2, rows: int = 1) -> bytes:
    """Arrange pages N-up onto larger sheets (cols x rows pages per sheet)."""
    validate_pdf_bytes(data, filename=name)
    if not (1 <= int(cols) <= 8) or not (1 <= int(rows) <= 8):
        raise ValidationError("Columns and rows must each be between 1 and 8.")
    cols, rows = int(cols), int(rows)
    per_sheet = cols * rows
    src = _open_doc(name, data)
    out = fitz.open()
    try:
        if src.page_count == 0:
            raise ProcessingError("The PDF has no pages.")
        max_w = max(page.rect.width for page in src)
        max_h = max(page.rect.height for page in src)
        for start in range(0, src.page_count, per_sheet):
            sheet = out.new_page(width=max_w * cols, height=max_h * rows)
            for slot in range(per_sheet):
                idx = start + slot
                if idx >= src.page_count:
                    break
                col, row = slot % cols, slot // cols
                x0, y0 = col * max_w, row * max_h
                cell = fitz.Rect(x0, y0, x0 + max_w, y0 + max_h)
                sheet.show_pdf_page(cell, src, idx)
        return _write_doc(out, garbage=3, deflate=True)
    finally:
        out.close()
        src.close()


def flatten_pdf(name: str, data: bytes, *, dpi: int = _RASTER_DPI) -> bytes:
    """Burn annotations and form fields into the page content.

    Each page is rendered (annotations included) and reinserted as an image,
    guaranteeing nothing editable remains.
    """
    validate_pdf_bytes(data, filename=name)
    dpi = max(36, min(600, dpi))
    src = _open_doc(name, data)
    out = fitz.open()
    try:
        for page in src:
            pix = page.get_pixmap(dpi=dpi, annots=True)
            png = pix.tobytes("png")
            new_page = out.new_page(width=page.rect.width, height=page.rect.height)
            new_page.insert_image(new_page.rect, stream=png)
            pix = None
        return _write_doc(out, garbage=3, deflate=True)
    finally:
        out.close()
        src.close()


def remove_annotations(name: str, data: bytes, pages: str = "") -> bytes:
    """Remove all annotations from the selected pages (or every page)."""
    validate_pdf_bytes(data, filename=name)
    doc = _open_doc(name, data)
    try:
        total = doc.page_count
        indices = (
            parse_page_selection(pages, total)
            if pages and pages.strip()
            else list(range(total))
        )
        for i in indices:
            page = doc[i]
            for annot in list(page.annots() or []):
                try:
                    page.delete_annot(annot)
                except Exception:  # noqa: BLE001 - skip undeletable annots
                    continue
        return _write_doc(doc, garbage=4, deflate=True)
    finally:
        doc.close()


def extract_images(name: str, data: bytes) -> list[tuple[str, bytes]]:
    """Extract every unique embedded image from the PDF."""
    validate_pdf_bytes(data, filename=name)
    doc = _open_doc(name, data)
    results: list[tuple[str, bytes]] = []
    try:
        seen: set[int] = set()
        counter = 0
        for pno in range(doc.page_count):
            for info in doc.get_page_images(pno, full=True):
                xref = int(info[0])
                if xref <= 0 or xref in seen:
                    continue
                seen.add(xref)
                try:
                    extracted = doc.extract_image(xref)
                except Exception:  # noqa: BLE001 - unreadable image, skip it
                    continue
                raw = extracted.get("image")
                if not raw:
                    continue
                counter += 1
                ext = (extracted.get("ext") or "png").lower()
                results.append((f"image-{counter:03d}.{ext}", raw))
        if not results:
            raise ValidationError("No embedded images found.")
        return results
    finally:
        doc.close()


def convert_page_size(
    name: str,
    data: bytes,
    target: str = "a4",
    *,
    orientation: str = "portrait",
) -> bytes:
    """Scale every page to a standard paper size, preserving aspect ratio."""
    validate_pdf_bytes(data, filename=name)
    target = (target or "a4").strip().lower()
    orientation = (orientation or "portrait").strip().lower()
    if orientation not in ("portrait", "landscape"):
        raise ValidationError("Orientation must be portrait or landscape.")
    if target == "fit":
        doc = _open_doc(name, data)
        try:
            return _write_doc(doc, garbage=3, deflate=True)
        finally:
            doc.close()
    if target not in _PAPER_SIZES:
        raise ValidationError("Target size must be a4, letter, legal or fit.")
    w, h = _PAPER_SIZES[target]
    if orientation == "landscape":
        w, h = h, w
    src = _open_doc(name, data)
    out = fitz.open()
    try:
        for page in src:
            new_page = out.new_page(width=w, height=h)
            sw, sh = page.rect.width, page.rect.height
            scale = min(w / sw, h / sh) if sw and sh else 1.0
            dw, dh = sw * scale, sh * scale
            x0, y0 = (w - dw) / 2, (h - dh) / 2
            new_page.show_pdf_page(
                fitz.Rect(x0, y0, x0 + dw, y0 + dh), src, page.number
            )
        return _write_doc(out, garbage=3, deflate=True)
    finally:
        out.close()
        src.close()


# --------------------------------------------------------------------------- #
# Phase 4 tools
# --------------------------------------------------------------------------- #

# A line is treated as a heading when it is short, has no sentence-ending
# punctuation and contains at least one letter.
_HEADING_MAX_LEN = 60
_SENTENCE_ENDINGS = ".!?,;:"

# Caps for a single spreadsheet sheet produced from a PDF.
_XLSX_MAX_ROWS = 200
_XLSX_MAX_COLS = 40

_COMPARE_DIFF_LIMIT = 20000


def _page_text(page: "fitz.Page") -> str:
    """Return a page's text layer with trailing whitespace removed."""
    return page.get_text("text").strip()


def _looks_like_heading(line: str) -> bool:
    text = line.strip()
    if not text or len(text) > _HEADING_MAX_LEN:
        return False
    if text[-1] in _SENTENCE_ENDINGS:
        return False
    return any(ch.isalpha() for ch in text)


def pdf_to_docx(name: str, data: bytes) -> bytes:
    """Convert a PDF's text layer into a Word (``.docx``) document.

    Each page becomes a run of paragraphs separated by a page break. Short
    lines that do not end in punctuation are treated as headings.
    """
    from docx import Document

    validate_pdf_bytes(data, filename=name)
    doc = _open_doc(name, data)
    try:
        document = Document()
        for pno in range(doc.page_count):
            if pno > 0:
                document.add_page_break()
            for raw in _page_text(doc[pno]).splitlines():
                line = raw.strip()
                if not line:
                    continue
                if _looks_like_heading(line):
                    document.add_heading(line, level=1)
                else:
                    document.add_paragraph(line)
        buffer = io.BytesIO()
        try:
            document.save(buffer)
        except Exception as exc:  # noqa: BLE001
            raise ProcessingError("Failed to build the .docx file.") from exc
        return buffer.getvalue()
    finally:
        doc.close()


def _xlsx_cell(value: object) -> object:
    if value is None or value == "":
        return None
    if isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def pdf_to_xlsx(name: str, data: bytes) -> bytes:
    """Convert a PDF into a spreadsheet.

    Tables detected with PyMuPDF each become a sheet named ``Page{n}`` (single
    table on a page) or ``Page{n}_Table{m}``. When no tables are found the page
    text is written line-by-line to a single ``Text`` sheet.
    """
    import openpyxl

    validate_pdf_bytes(data, filename=name)
    doc = _open_doc(name, data)
    try:
        page_texts: list[str] = []
        tables_by_page: dict[int, list[list[list[object]]]] = {}
        for pno in range(doc.page_count):
            page = doc[pno]
            text = _page_text(page)
            if text:
                page_texts.append(text)
            try:
                found = page.find_tables()
            except Exception:  # noqa: BLE001 - table detection is best-effort
                found = None
            for table in (found.tables if found else []):
                try:
                    rows = table.extract() or []
                except Exception:  # noqa: BLE001 - unreadable table, skip it
                    continue
                if rows:
                    tables_by_page.setdefault(pno + 1, []).append(rows)

        if not tables_by_page and not page_texts:
            raise ValidationError(
                "No extractable text or tables were found in this PDF."
            )

        workbook = openpyxl.Workbook()
        workbook.remove(workbook.active)

        if tables_by_page:
            for pno in sorted(tables_by_page):
                page_tables = tables_by_page[pno]
                for m, rows in enumerate(page_tables, start=1):
                    title = f"Page {pno}" if len(page_tables) == 1 else f"Page{pno}_Table{m}"
                    sheet = workbook.create_sheet(title)
                    for r, row in enumerate(rows[:_XLSX_MAX_ROWS], start=1):
                        for c, value in enumerate(row[:_XLSX_MAX_COLS], start=1):
                            cell_value = _xlsx_cell(value)
                            if cell_value is None:
                                continue
                            sheet.cell(row=r, column=c, value=cell_value)
        else:
            sheet = workbook.create_sheet("Text")
            row = 1
            for text in page_texts:
                for line in text.splitlines():
                    if row > _XLSX_MAX_ROWS:
                        break
                    sheet.cell(row=row, column=1, value=line)
                    row += 1
                if row > _XLSX_MAX_ROWS:
                    break

        buffer = io.BytesIO()
        try:
            workbook.save(buffer)
        except Exception as exc:  # noqa: BLE001
            raise ProcessingError("Failed to build the .xlsx file.") from exc
        return buffer.getvalue()
    finally:
        doc.close()


def add_header_footer(
    name: str,
    data: bytes,
    *,
    header: str = "",
    footer: str = "",
    position: str = "center",
    font_size: int = 10,
    margin: float = 24.0,
    spec: str | None = None,
) -> bytes:
    """Stamp a header and/or footer on the selected pages (all by default)."""
    validate_pdf_bytes(data, filename=name)
    header = header or ""
    footer = footer or ""
    if not header.strip() and not footer.strip():
        raise ValidationError("Provide header or footer text to add.")
    position = (position or "center").strip().lower()
    if position not in ("left", "center", "right"):
        raise ValidationError("Position must be left, center or right.")
    font_size = max(6, min(72, int(font_size)))
    margin = max(0.0, float(margin))
    today = datetime.date.today().isoformat()
    doc = _open_doc(name, data)
    try:
        total = doc.page_count
        indices = (
            parse_page_selection(spec, total)
            if spec and spec.strip()
            else list(range(total))
        )
        for i in indices:
            page = doc[i]
            rect = page.rect
            for text, is_header in ((header, True), (footer, False)):
                if not text.strip():
                    continue
                rendered = (
                    text.replace("{page}", str(i + 1))
                    .replace("{total}", str(total))
                    .replace("{date}", today)
                )
                text_width = fitz.get_text_length(
                    rendered, fontname="helv", fontsize=font_size
                )
                if position == "left":
                    x = margin
                elif position == "right":
                    x = rect.width - margin - text_width
                else:
                    x = (rect.width - text_width) / 2
                x = max(0.0, x)
                y = margin + font_size if is_header else rect.height - margin
                page.insert_text(
                    (x, y),
                    rendered,
                    fontsize=font_size,
                    fontname="helv",
                    color=(0.1, 0.1, 0.1),
                )
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def add_bates(
    name: str,
    data: bytes,
    *,
    prefix: str = "",
    suffix: str = "",
    start: int = 1,
    digits: int = 0,
    position: str = "bottom-right",
    font_size: int = 10,
) -> bytes:
    """Stamp sequential Bates numbers onto every page."""
    validate_pdf_bytes(data, filename=name)
    if position not in (
        "bottom-right",
        "bottom-center",
        "bottom-left",
        "top-right",
        "top-center",
        "top-left",
    ):
        raise ValidationError("Invalid Bates position.")
    try:
        start = int(start)
    except (TypeError, ValueError) as exc:
        raise ValidationError("Start number must be an integer.") from exc
    digits = max(0, min(12, int(digits)))
    font_size = max(6, min(72, int(font_size)))
    margin = 24.0
    doc = _open_doc(name, data)
    try:
        for i, page in enumerate(doc):
            number = start + i
            if digits > 0:
                label = f"{prefix}{number:0{digits}d}{suffix}"
            else:
                label = f"{prefix}{number}{suffix}"
            rect = page.rect
            text_width = fitz.get_text_length(
                label, fontname="helv", fontsize=font_size
            )
            if "left" in position:
                x = margin
            elif "right" in position:
                x = rect.width - margin - text_width
            else:
                x = (rect.width - text_width) / 2
            x = max(0.0, x)
            y = margin + font_size if position.startswith("top") else rect.height - margin
            page.insert_text(
                (x, y),
                label,
                fontsize=font_size,
                fontname="helv",
                color=(0.1, 0.1, 0.1),
            )
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def compare_pdfs(
    filename_a: str,
    data_a: bytes,
    filename_b: str,
    data_b: bytes,
) -> dict:
    """Compare the text of two PDFs page by page."""
    validate_pdf_bytes(data_a, filename=filename_a)
    validate_pdf_bytes(data_b, filename=filename_b)
    doc_a = _open_doc(filename_a, data_a)
    doc_b = _open_doc(filename_b, data_b)
    try:
        pages_a = doc_a.page_count
        pages_b = doc_b.page_count
        texts_a = [_page_text(doc_a[i]) for i in range(pages_a)]
        texts_b = [_page_text(doc_b[i]) for i in range(pages_b)]
    finally:
        doc_a.close()
        doc_b.close()

    common = min(pages_a, pages_b)
    added = [i + 1 for i in range(pages_b) if i >= pages_a]
    removed = [i + 1 for i in range(pages_a) if i >= pages_b]
    changed = [i + 1 for i in range(common) if texts_a[i] != texts_b[i]]
    identical = pages_a == pages_b and not changed

    if identical:
        summary = "The two PDFs are identical."
    else:
        summary = (
            f"{len(changed)} changed, {len(added)} added, {len(removed)} removed "
            f"(pages {pages_a} vs {pages_b})."
        )

    diff_lines = difflib.unified_diff(
        "\n".join(texts_a).splitlines(),
        "\n".join(texts_b).splitlines(),
        fromfile=filename_a or "document-a.pdf",
        tofile=filename_b or "document-b.pdf",
        lineterm="",
    )
    diff = "\n".join(diff_lines)[:_COMPARE_DIFF_LIMIT]

    return {
        "ok": True,
        "pages_a": pages_a,
        "pages_b": pages_b,
        "identical": identical,
        "added": added,
        "removed": removed,
        "changed": changed,
        "summary": summary,
        "diff": diff,
    }


def repair_pdf(name: str, data: bytes) -> bytes:
    """Attempt to repair a damaged PDF.

    Deliberately skips the strict ``validate_pdf_bytes`` deep check so that a
    corrupt-but-recoverable file still reaches the repair paths.
    """
    repaired: bytes | None = None
    try:
        doc = fitz.open(stream=data, filetype="pdf")
        try:
            if doc.page_count > 0:
                repaired = doc.tobytes(garbage=4, deflate=True, clean=True)
        finally:
            doc.close()
    except Exception:  # noqa: BLE001 - fall through to the pypdf path
        repaired = None

    if repaired and _is_readable_pdf(repaired):
        return repaired

    try:
        reader = PdfReader(io.BytesIO(data))
        _ensure_readable(reader, name)
        writer = PdfWriter()
        try:
            for page in reader.pages:
                writer.add_page(page)
            buffer = io.BytesIO()
            writer.write(buffer)
        finally:
            writer.close()
        candidate = buffer.getvalue()
        if candidate and _is_readable_pdf(candidate):
            return candidate
    except Exception:  # noqa: BLE001 - fall through to the error below
        pass

    raise ProcessingError("This PDF could not be repaired.")


def _is_readable_pdf(data: bytes) -> bool:
    try:
        with fitz.open(stream=data, filetype="pdf") as doc:
            return doc.page_count > 0
    except Exception:  # noqa: BLE001
        return False


def add_attachments(
    name: str, data: bytes, attachments: list[tuple[str, bytes]]
) -> bytes:
    """Attach one or more embedded files to a PDF."""
    validate_pdf_bytes(data, filename=name)
    if not attachments:
        raise ValidationError("Add at least one file to attach.")
    reader = PdfReader(io.BytesIO(data))
    _ensure_readable(reader, name)
    writer = PdfWriter()
    try:
        for page in reader.pages:
            writer.add_page(page)
        for att_name, att_data in attachments:
            writer.add_attachment(att_name or "attachment", att_data)
        buffer = io.BytesIO()
        writer.write(buffer)
        return buffer.getvalue()
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to add attachments to the PDF.") from exc
    finally:
        writer.close()


def extract_attachments(name: str, data: bytes) -> list[tuple[str, bytes]]:
    """Return every embedded file as a list of (name, bytes)."""
    validate_pdf_bytes(data, filename=name)
    reader = PdfReader(io.BytesIO(data))
    _ensure_readable(reader, name)
    try:
        attachments = reader.attachments or {}
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to read attachments from the PDF.") from exc
    results: list[tuple[str, bytes]] = []
    for att_name, payloads in attachments.items():
        for chunk in payloads:
            results.append((att_name, chunk))
    if not results:
        raise ValidationError("No attachments found in this PDF.")
    return results


def get_bookmarks(name: str, data: bytes) -> list[dict]:
    """Return the document outline as a list of level/title/page entries."""
    validate_pdf_bytes(data, filename=name)
    doc = _open_doc(name, data)
    try:
        toc = doc.get_toc(simple=True) or []
    finally:
        doc.close()
    return [
        {"level": int(level), "title": str(title), "page": int(page)}
        for level, title, page in toc
    ]


def set_bookmarks(name: str, data: bytes, toc: list[dict]) -> bytes:
    """Replace the document outline with the given level/title/page entries."""
    validate_pdf_bytes(data, filename=name)
    cleaned: list[list[object]] = []
    for entry in toc or []:
        if not isinstance(entry, dict):
            raise ValidationError("Each bookmark needs level, title and page.")
        title = str(entry.get("title", "")).strip()
        if not title:
            raise ValidationError("Every bookmark needs a title.")
        try:
            level = int(entry.get("level", 1))
            page = int(entry.get("page", 1))
        except (TypeError, ValueError) as exc:
            raise ValidationError(
                "Bookmark level and page must be whole numbers."
            ) from exc
        cleaned.append([level, title, page])
    if not cleaned:
        raise ValidationError("Provide at least one bookmark to set.")

    doc = _open_doc(name, data)
    try:
        total = doc.page_count
        for level, title, page in cleaned:
            if page < 1 or page > total:
                raise ValidationError(
                    f"Bookmark '{title}' targets page {page}, but the PDF has "
                    f"{total} pages."
                )
        try:
            doc.set_toc(cleaned)
        except Exception as exc:  # noqa: BLE001
            raise ValidationError("Invalid bookmark structure.") from exc
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def render_page_preview(
    filename: str,
    data: bytes,
    page: int = 1,
    dpi: int = 110,
    max_width: int = 1400,
) -> bytes:
    """Render a single PDF page to a PNG, scaled for on-screen previews.

    ``page`` is 1-based. ``dpi`` is clamped to a sensible 30-300 range, and the
    rendered pixmap is downscaled when its width would exceed ``max_width`` so
    the returned PNG stays small enough for a live editor preview.
    """
    validate_pdf_bytes(data, filename=filename)
    doc = _open_doc(filename, data)
    try:
        total = doc.page_count
        if page < 1 or page > total:
            raise ValidationError(
                f"Page {page} is out of range (this PDF has {total} page(s))."
            )
        dpi = max(30, min(300, int(dpi)))
        target = doc[page - 1]
        pix = target.get_pixmap(dpi=dpi)
        if max_width > 0 and pix.width > max_width:
            # Re-render scaled down so the width fits `max_width`. The zoom
            # matrix is relative to the default 72 dpi base, so fold in the
            # dpi factor to keep the same content at a smaller resolution.
            zoom = (dpi / 72.0) * (max_width / pix.width)
            pix = target.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
        return pix.tobytes("png")
    finally:
        doc.close()


def render_page_thumbnails(
    filename: str,
    data: bytes,
    max_width: int = 220,
    max_pages: int = 100,
) -> list[dict]:
    """Render up to ``max_pages`` pages to small PNG thumbnails.

    Returns a list of ``{"page", "width", "height", "png"}`` dicts (1-based
    page numbers) suitable for a visual page manager grid. Each thumbnail is
    scaled so its width is ``max_width`` pixels.
    """
    validate_pdf_bytes(data, filename=filename)
    max_width = max(60, min(600, int(max_width)))
    doc = _open_doc(filename, data)
    try:
        total = doc.page_count
        count = max(0, min(total, int(max_pages)))
        thumbs: list[dict] = []
        for index in range(count):
            page = doc[index]
            zoom = max_width / max(1.0, float(page.rect.width))
            pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom))
            thumbs.append(
                {
                    "page": index + 1,
                    "width": pix.width,
                    "height": pix.height,
                    "png": pix.tobytes("png"),
                }
            )
        return thumbs
    finally:
        doc.close()


# --------------------------------------------------------------------------- #
# Manual markup
# --------------------------------------------------------------------------- #
#
# The editor draws marks on top of a rendered preview and sends the whole batch
# in one go. Geometry arrives in PDF points relative to the top-left of the page
# *as the reader sees it*, which is exactly the area the preview image covers.
# On a page carrying /Rotate the two coordinate spaces differ by a quarter turn,
# so every rect and point is mapped through ``Page.derotation_matrix`` first;
# images and text additionally need ``rotate=page.rotation`` to come out upright.
# All of this is verified pixel-for-pixel in test_pdf_markup.py.

#: (family, bold, italic) -> PyMuPDF base-14 font alias.
_BASE14_FONTS: dict[tuple[str, bool, bool], str] = {
    ("helvetica", False, False): "helv",
    ("helvetica", True, False): "hebo",
    ("helvetica", False, True): "heit",
    ("helvetica", True, True): "hebi",
    ("times", False, False): "tiro",
    ("times", True, False): "tibo",
    ("times", False, True): "tiit",
    ("times", True, True): "tibi",
    ("courier", False, False): "cour",
    ("courier", True, False): "cobo",
    ("courier", False, True): "coit",
    ("courier", True, True): "cobi",
}

_TEXT_ALIGN = {"left": 0, "center": 1, "right": 2}

#: Largest image, once decoded, that a single mark may carry.
_MAX_MARKUP_IMAGE_BYTES = 8 * 1024 * 1024

#: Smallest font size the text auto-fit will shrink to.
_MIN_MARKUP_FONT_SIZE = 4.0


def _markup_point(page: "fitz.Page", x: float, y: float) -> "fitz.Point":
    """Map a point from preview space into the page's own coordinates."""
    if page.rotation:
        return fitz.Point(float(x), float(y)) * page.derotation_matrix
    return fitz.Point(float(x), float(y))


def _markup_rect(page: "fitz.Page", rect) -> "fitz.Rect":
    """Map a preview-space rectangle into the page's own coordinates.

    ``Rect(point, point)`` keeps the corners in the order given, so the result
    is normalised — a quarter turn can swap which corner is on top.
    """
    left, top, right, bottom = (float(value) for value in rect)
    first = _markup_point(page, left, top)
    second = _markup_point(page, right, bottom)
    return fitz.Rect(first, second).normalize()


def _fit_inside(width: float, height: float, box: "fitz.Rect") -> "fitz.Rect":
    """The largest centred box of the given aspect ratio that fits in `box`."""
    if width <= 0 or height <= 0 or box.is_empty:
        return fitz.Rect(box)
    scale = min(box.width / width, box.height / height)
    draw_width, draw_height = width * scale, height * scale
    centre_x, centre_y = (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2
    return fitz.Rect(
        centre_x - draw_width / 2,
        centre_y - draw_height / 2,
        centre_x + draw_width / 2,
        centre_y + draw_height / 2,
    )


def _optional_color(value: str | None) -> tuple[float, float, float] | None:
    if value is None or not str(value).strip():
        return None
    return _parse_hex_color(str(value))


def _font_alias(item) -> str:
    bold, italic = bool(item.bold), bool(item.italic)
    family = str(getattr(item, "font", "helvetica") or "helvetica").lower()
    return _BASE14_FONTS.get((family, bold, italic), _BASE14_FONTS[("helvetica", bold, italic)])


def decode_markup_image(value: str) -> tuple[bytes, int, int]:
    """Decode a data URL (or bare base64) into ``(png_bytes, width, height)``.

    The bytes are re-encoded as PNG so PyMuPDF accepts whatever the browser
    produced and so transparent signatures stay transparent.
    """
    text = (value or "").strip()
    if text.startswith("data:"):
        header, _, body = text.partition(",")
        if "base64" not in header:
            raise ValidationError("Image marks must be base64 encoded.")
        text = body
    text = "".join(text.split())
    if not text:
        raise ValidationError("That image could not be read.")
    try:
        raw = base64.b64decode(text, validate=True)
    except Exception as exc:  # noqa: BLE001
        raise ValidationError("That image could not be read.") from exc
    if not raw:
        raise ValidationError("That image could not be read.")
    if len(raw) > _MAX_MARKUP_IMAGE_BYTES:
        raise ValidationError("That image is too large to place on the page.")
    try:
        pix = fitz.Pixmap(raw)
    except Exception as exc:  # noqa: BLE001
        raise ValidationError("That image could not be read.") from exc
    if pix.colorspace is None or pix.colorspace.n > 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    return pix.tobytes("png"), int(pix.width), int(pix.height)


def _draw_markup_text(page: "fitz.Page", item) -> None:
    box = _markup_rect(page, item.rect)
    text = item.text or ""
    alias = _font_alias(item)
    color = _parse_hex_color(item.color)
    align = _TEXT_ALIGN.get(str(item.align), 0)
    rotate = page.rotation

    size = float(item.font_size)
    # A failed insert_textbox writes nothing at all, so shrinking and retrying on
    # the real page is safe — and is exactly how the text auto-fits its box.
    while True:
        rc = page.insert_textbox(
            box,
            text,
            fontsize=size,
            fontname=alias,
            color=color,
            align=align,
            rotate=rotate,
        )
        if rc >= 0:
            return
        size *= 0.92
        if size < _MIN_MARKUP_FONT_SIZE:
            break

    # Nothing fits even at the floor: write the first line anyway so the mark is
    # never silently dropped.
    first_line = next((line for line in text.splitlines() if line.strip()), "")
    if not first_line:
        return
    baseline = _markup_point(page, float(box.x0), float(box.y0) + size)
    page.insert_text(
        baseline,
        first_line,
        fontsize=size,
        fontname=alias,
        color=color,
        rotate=rotate,
    )


def _draw_markup_image(page: "fitz.Page", item) -> None:
    stream, width, height = decode_markup_image(item.image or "")
    target = _fit_inside(width, height, fitz.Rect(*(float(v) for v in item.rect)))
    page.insert_image(
        _markup_rect(page, (target.x0, target.y0, target.x1, target.y1)),
        stream=stream,
        rotate=page.rotation,
        overlay=True,
    )


def _draw_markup_freehand(page: "fitz.Page", item) -> None:
    color = _parse_hex_color(item.color)
    width = float(item.stroke_width)
    points = [_markup_point(page, x, y) for x, y in (item.points or [])]
    if not points:
        return
    if len(points) == 1:
        page.draw_circle(
            points[0],
            max(0.8, width / 2),
            color=None,
            fill=color,
            fill_opacity=float(item.stroke_opacity),
            overlay=True,
        )
        return
    shape = page.new_shape()
    shape.draw_polyline(points)
    shape.finish(
        color=color,
        width=width,
        stroke_opacity=float(item.stroke_opacity),
        lineCap=1,
        lineJoin=1,
        closePath=False,
    )
    shape.commit(overlay=True)


def _draw_markup_arrow(page: "fitz.Page", item) -> None:
    color = _parse_hex_color(item.color)
    width = float(item.stroke_width)
    left, top, right, bottom = (float(v) for v in item.rect)
    start = _markup_point(page, left, top)
    end = _markup_point(page, right, bottom)
    span = math.hypot(end.x - start.x, end.y - start.y)
    if span < 0.01:
        return
    head = min(max(6.0, width * 3.6), span)
    angle = math.atan2(end.y - start.y, end.x - start.x)
    spread = math.radians(24)
    wing_a = fitz.Point(
        end.x - head * math.cos(angle - spread),
        end.y - head * math.sin(angle - spread),
    )
    wing_b = fitz.Point(
        end.x - head * math.cos(angle + spread),
        end.y - head * math.sin(angle + spread),
    )
    shape = page.new_shape()
    shape.draw_line(start, end)
    shape.finish(color=color, width=width, stroke_opacity=float(item.stroke_opacity))
    shape.draw_polyline([end, wing_a, wing_b, end])
    shape.finish(
        color=color, fill=color, closePath=True, stroke_opacity=float(item.stroke_opacity)
    )
    shape.commit(overlay=True)


def _draw_markup_shape(page: "fitz.Page", item) -> None:
    """Rect, ellipse, whiteout, highlight, underline and strike-out."""
    box = _markup_rect(page, item.rect)
    stroke = _optional_color(getattr(item, "color", None))
    fill = _optional_color(getattr(item, "fill", None))
    width = float(item.stroke_width)
    stroke_opacity = float(item.stroke_opacity)
    fill_opacity = float(item.fill_opacity)

    if item.kind == "whiteout":
        page.draw_rect(box, color=None, fill=(1.0, 1.0, 1.0), overlay=True)
        return

    if stroke is None and fill is None:
        stroke = (0.0, 0.0, 0.0)

    if item.kind == "ellipse":
        page.draw_oval(
            box,
            color=stroke,
            fill=fill,
            width=width,
            stroke_opacity=stroke_opacity,
            fill_opacity=fill_opacity,
            overlay=True,
        )
    elif item.kind == "rect":
        page.draw_rect(
            box,
            color=stroke,
            fill=fill,
            width=width,
            stroke_opacity=stroke_opacity,
            fill_opacity=fill_opacity,
            overlay=True,
        )
    elif item.kind == "highlight":
        page.draw_rect(
            box,
            color=None,
            fill=fill or stroke,
            fill_opacity=fill_opacity,
            overlay=True,
        )
    else:
        # Direction and edge both matter for these three, so map the *drawn* edge
        # rather than the normalised rect: a quarter turn would otherwise put the
        # line on the wrong side of the box.
        left, top, right, bottom = (float(v) for v in item.rect)
        if item.kind == "line":
            pairs = ((left, top), (right, bottom))
        elif item.kind == "underline":
            pairs = ((left, bottom), (right, bottom))
        else:  # strikeout
            middle = (top + bottom) / 2
            pairs = ((left, middle), (right, middle))
        page.draw_line(
            _markup_point(page, *pairs[0]),
            _markup_point(page, *pairs[1]),
            color=stroke or (0.0, 0.0, 0.0),
            width=width,
            stroke_opacity=stroke_opacity,
            overlay=True,
        )


def _draw_markup_link(page: "fitz.Page", item) -> None:
    box = _markup_rect(page, item.rect)
    if box.is_empty:
        return
    url = (getattr(item, "url", None) or "").strip()
    if url:
        if "@" in url and "://" not in url and not url.startswith("mailto:"):
            url = f"mailto:{url}"
        elif "://" not in url and not url.startswith("mailto:"):
            url = f"https://{url}"
        page.insert_link({"kind": fitz.LINK_URI, "from": box, "uri": url})
        return
    target = getattr(item, "link_page", None)
    if target is None:
        return
    index = max(1, min(page.parent.page_count, int(target))) - 1
    page.insert_link({"kind": fitz.LINK_GOTO, "from": box, "page": index})


def _draw_markup_item(page: "fitz.Page", item) -> None:
    kind = item.kind
    if kind == "text":
        _draw_markup_text(page, item)
    elif kind == "image":
        _draw_markup_image(page, item)
    elif kind == "freehand":
        _draw_markup_freehand(page, item)
    elif kind == "arrow":
        _draw_markup_arrow(page, item)
    elif kind == "link":
        _draw_markup_link(page, item)
    else:
        _draw_markup_shape(page, item)


def apply_markup(name: str, data: bytes, items) -> bytes:
    """Burn a batch of marks into the document and return the new PDF."""
    validate_pdf_bytes(data, filename=name)
    batch = list(items)
    if not batch:
        raise ValidationError("Add at least one mark before applying your changes.")

    doc = _open_doc(name, data)
    try:
        total = doc.page_count
        if total == 0:
            raise ProcessingError("The PDF has no pages.")
        for number in sorted({int(item.page) for item in batch}):
            if number < 1 or number > total:
                raise ValidationError(
                    f"Page {number} is out of range (this PDF has {total} page(s))."
                )
        for item in batch:
            _draw_markup_item(doc[int(item.page) - 1], item)
        return _write_doc(doc, garbage=3, deflate=True)
    finally:
        doc.close()


def page_box(name: str, data: bytes, page: int = 1) -> tuple[float, float]:
    """Width and height, in points, of a page as a reader sees it."""
    validate_pdf_bytes(data, filename=name)
    doc = _open_doc(name, data)
    try:
        if doc.page_count == 0:
            raise ProcessingError("The PDF has no pages.")
        index = max(1, min(doc.page_count, int(page))) - 1
        rect = doc[index].rect
        return float(rect.width), float(rect.height)
    finally:
        doc.close()
