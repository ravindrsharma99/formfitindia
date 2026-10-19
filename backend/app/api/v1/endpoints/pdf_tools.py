"""PDF tool endpoints.

Phase 1 implements: merge, compress, split, extract, delete, reorder, rotate,
page numbers, watermark, PDF to JPG and JPG to PDF.
"""
from __future__ import annotations

import base64
import io
import json
import zipfile

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import Response
from pydantic import ValidationError as PydanticValidationError

from app.core.exceptions import ValidationError
from app.schemas.common import ProcessingResult
from app.schemas.markup import MarkupPayload
from app.schemas.pdf_extras import PdfBookmark, PdfBookmarksResult, PdfCompareResult
from app.services import pdf_service
from app.utils.uploads import read_upload

router = APIRouter(prefix="/pdf", tags=["pdf"])

DOCX_MIME = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _zip(files: list[tuple[str, bytes]]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in files:
            archive.writestr(name, data)
    return buffer.getvalue()


def _pdf_response(data: bytes, filename: str, **extra_headers: str) -> Response:
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        **(extra_headers or {}),
        "Access-Control-Expose-Headers": ", ".join(extra_headers.keys()),
    }
    return Response(content=data, media_type="application/pdf", headers=headers)


def _zip_response(data: bytes, filename: str, **extra_headers: str) -> Response:
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        **(extra_headers or {}),
        "Access-Control-Expose-Headers": ", ".join(extra_headers.keys()),
    }
    return Response(content=data, media_type="application/zip", headers=headers)


def _file_response(
    data: bytes, filename: str, media_type: str, **extra_headers: str
) -> Response:
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        **(extra_headers or {}),
        "Access-Control-Expose-Headers": ", ".join(extra_headers.keys()),
    }
    return Response(content=data, media_type=media_type, headers=headers)


@router.post("/merge")
async def merge_pdf(files: list[UploadFile] = File(...)):
    """Merge two or more PDF files into one, in upload order."""
    if len(files) < 2:
        raise ValidationError("Provide at least two PDF files to merge.")

    payloads: list[tuple[str, bytes]] = []
    for f in files:
        data = await read_upload(f)
        payloads.append((f.filename or "file.pdf", data))

    merged = pdf_service.merge_pdfs(payloads)
    return _pdf_response(merged, "formfit-merged.pdf", **{"X-Input-Count": str(len(payloads))})


@router.post("/info", response_model=ProcessingResult)
async def pdf_info(file: UploadFile = File(...)) -> ProcessingResult:
    """Return basic metadata about a PDF (used for previews/validation)."""
    data = await read_upload(file)
    info = pdf_service.pdf_info(file.filename or "file.pdf", data)
    return ProcessingResult(message="OK", meta=info)


@router.post("/preview")
async def pdf_preview(
    file: UploadFile = File(...),
    page: int = Form(1),
    dpi: int = Form(110),
):
    """Render a single PDF page to a PNG for the live PDF editors.

    Returns an ``image/png`` response with an ``X-Page-Count`` header so the
    client can paginate through the document.
    """
    data = await read_upload(file)
    name = file.filename or "file.pdf"
    info = pdf_service.pdf_info(name, data)
    png = pdf_service.render_page_preview(name, data, page=page, dpi=dpi)
    width, height = pdf_service.page_box(name, data, page=page)
    return Response(
        content=png,
        media_type="image/png",
        headers={
            "Content-Disposition": 'inline; filename="preview.png"',
            "X-Page-Count": str(info["page_count"]),
            # Page size as the reader sees it, so an overlay can convert screen
            # pixels into PDF points exactly (see the manual markup editor).
            "X-Page-Width": f"{width:.4f}",
            "X-Page-Height": str(round(height, 4)),
            "Access-Control-Expose-Headers": "X-Page-Count, X-Page-Width, X-Page-Height",
        },
    )


@router.post("/thumbnails")
async def pdf_thumbnails(
    file: UploadFile = File(...),
    max_width: int = Form(220),
):
    """Return small PNG thumbnails of every page (as data URLs).

    Used by the visual page manager so users can act on a specific page
    (delete, rotate, reorder). Very large documents are capped at 100 pages.
    """
    data = await read_upload(file)
    name = file.filename or "file.pdf"
    info = pdf_service.pdf_info(name, data)
    thumbs = pdf_service.render_page_thumbnails(name, data, max_width=max_width)
    pages = [
        {
            "page": thumb["page"],
            "width": thumb["width"],
            "height": thumb["height"],
            "data_url": "data:image/png;base64,"
            + base64.b64encode(thumb["png"]).decode("ascii"),
        }
        for thumb in thumbs
    ]
    return {
        "ok": True,
        "page_count": info["page_count"],
        "shown": len(pages),
        "pages": pages,
    }


@router.post("/compress")
async def compress_pdf(
    file: UploadFile = File(...),
    level: str = Form("medium"),
):
    data = await read_upload(file)
    out = pdf_service.compress_pdf(file.filename or "file.pdf", data, level=level)
    return _pdf_response(
        out,
        "formfit-compressed.pdf",
        **{"X-Original-Size": str(len(data)), "X-Result-Size": str(len(out))},
    )


@router.post("/split")
async def split_pdf(
    file: UploadFile = File(...),
    ranges: str = Form(""),
):
    data = await read_upload(file)
    outputs = pdf_service.split_pdf(file.filename or "file.pdf", data, ranges)
    if len(outputs) == 1:
        return _pdf_response(outputs[0][1], "formfit-split.pdf", **{"X-Part-Count": "1"})
    return _zip_response(
        _zip(outputs), "formfit-split.zip", **{"X-Part-Count": str(len(outputs))}
    )


@router.post("/extract")
async def extract_pages(
    file: UploadFile = File(...),
    pages: str = Form(...),
):
    data = await read_upload(file)
    out = pdf_service.extract_pages(file.filename or "file.pdf", data, pages)
    return _pdf_response(out, "formfit-extracted.pdf")


@router.post("/delete-pages")
async def delete_pages(
    file: UploadFile = File(...),
    pages: str = Form(...),
):
    data = await read_upload(file)
    out = pdf_service.delete_pages(file.filename or "file.pdf", data, pages)
    return _pdf_response(out, "formfit-edited.pdf")


@router.post("/reorder")
async def reorder_pages(
    file: UploadFile = File(...),
    order: str = Form(...),
):
    data = await read_upload(file)
    try:
        order_nums = [int(x) for x in order.split(",") if x.strip()]
    except ValueError as exc:
        raise ValidationError("Order must be a comma-separated list of page numbers.") from exc
    if not order_nums:
        raise ValidationError("Provide a page order.")
    out = pdf_service.reorder_pages(file.filename or "file.pdf", data, order_nums)
    return _pdf_response(out, "formfit-reordered.pdf")


@router.post("/rotate")
async def rotate_pdf(
    file: UploadFile = File(...),
    degrees: int = Form(90),
    pages: str = Form(""),
):
    data = await read_upload(file)
    out = pdf_service.rotate_pages(
        file.filename or "file.pdf", data, degrees, spec=pages or None
    )
    return _pdf_response(out, "formfit-rotated.pdf")


@router.post("/page-numbers")
async def page_numbers(
    file: UploadFile = File(...),
    position: str = Form("bottom-center"),
    start: int = Form(1),
    template: str = Form("{n}"),
):
    data = await read_upload(file)
    if len(template) > 60:
        raise ValidationError("Page number template is too long.")
    out = pdf_service.add_page_numbers(
        file.filename or "file.pdf",
        data,
        position=position,
        start=start,
        template=template,
    )
    return _pdf_response(out, "formfit-numbered.pdf")


@router.post("/watermark")
async def watermark_pdf(
    file: UploadFile = File(...),
    text: str = Form(...),
    opacity: float = Form(0.2),
    angle: int = Form(45),
    font_size: int = Form(48),
):
    data = await read_upload(file)
    if not text.strip():
        raise ValidationError("Watermark text is required.")
    if len(text) > 120:
        raise ValidationError("Watermark text is too long (max 120 characters).")
    if font_size < 8 or font_size > 200:
        raise ValidationError("Font size must be between 8 and 200.")
    out = pdf_service.add_watermark(
        file.filename or "file.pdf",
        data,
        text=text,
        opacity=opacity,
        angle=angle,
        font_size=font_size,
    )
    return _pdf_response(out, "formfit-watermarked.pdf")


@router.post("/to-jpg")
async def pdf_to_jpg(
    file: UploadFile = File(...),
    dpi: int = Form(150),
    quality: int = Form(85),
):
    data = await read_upload(file)
    images = pdf_service.pdf_to_images(
        file.filename or "file.pdf", data, dpi=dpi, fmt="JPEG", quality=quality
    )
    if len(images) == 1:
        name, img = images[0]
        return Response(
            content=img,
            media_type="image/jpeg",
            headers={
                "Content-Disposition": f'attachment; filename="{name}"',
                "Access-Control-Expose-Headers": "X-Page-Count",
                "X-Page-Count": "1",
            },
        )
    return _zip_response(
        _zip(images), "formfit-pages.zip", **{"X-Page-Count": str(len(images))}
    )


# --------------------------------------------------------------------------- #
# Phase 2 PDF tools
# --------------------------------------------------------------------------- #


@router.post("/unlock")
async def unlock_pdf(
    file: UploadFile = File(...),
    password: str = Form(""),
):
    """Remove password protection using the known password."""
    data = await read_upload(file)
    out = pdf_service.unlock_pdf(file.filename or "file.pdf", data, password)
    return _pdf_response(out, "formfit-unlocked.pdf")


@router.post("/protect")
async def protect_pdf(
    file: UploadFile = File(...),
    password: str = Form(...),
    owner_password: str | None = Form(None),
    allow_printing: bool = Form(True),
    allow_copying: bool = Form(True),
    allow_modifying: bool = Form(True),
):
    """Encrypt a PDF with a password (AES-256)."""
    data = await read_upload(file)
    out = pdf_service.protect_pdf(
        file.filename or "file.pdf",
        data,
        user_password=password,
        owner_password=owner_password,
        allow_printing=allow_printing,
        allow_copying=allow_copying,
        allow_modifying=allow_modifying,
    )
    return _pdf_response(out, "formfit-protected.pdf")


@router.post("/extract-text", response_model=ProcessingResult)
async def extract_text(
    file: UploadFile = File(...),
    pages: str | None = Form(None),
) -> ProcessingResult:
    """Extract the embedded text layer from a PDF."""
    data = await read_upload(file)
    text = pdf_service.extract_text(file.filename or "file.pdf", data, spec=pages)
    return ProcessingResult(
        ok=True,
        message="Text extracted." if text else "No embedded text found in this PDF.",
        meta={
            "text": text,
            "characters": len(text),
            "words": len(text.split()),
        },
    )


@router.post("/redact")
async def redact_pdf(
    file: UploadFile = File(...),
    terms: str = Form(...),
    pages: str | None = Form(None),
):
    """Black out all occurrences of the given words/phrases."""
    data = await read_upload(file)
    term_list = [t.strip() for part in terms.splitlines() for t in part.split(",") if t.strip()]
    out = pdf_service.redact_pdf(
        file.filename or "file.pdf", data, terms=term_list, spec=pages
    )
    return _pdf_response(out, "formfit-redacted.pdf", **{"X-Redacted-Terms": str(len(term_list))})


@router.post("/sign")
async def sign_pdf(
    file: UploadFile = File(...),
    signature: UploadFile = File(...),
    page: int = Form(1),
    x: float | None = Form(None),
    y: float | None = Form(None),
    width: float | None = Form(None),
):
    """Stamp a signature image onto a PDF page."""
    data = await read_upload(file)
    sig = await read_upload(signature)
    out = pdf_service.sign_pdf(
        file.filename or "file.pdf",
        data,
        signature=sig,
        page_number=page,
        x=x,
        y=y,
        width=width,
    )
    return _pdf_response(out, "formfit-signed.pdf")


# --------------------------------------------------------------------------- #
# Phase 3 PDF editing tools
# --------------------------------------------------------------------------- #


@router.post("/metadata")
async def pdf_metadata(
    file: UploadFile = File(...),
    mode: str = Form("get"),
    title: str | None = Form(None),
    author: str | None = Form(None),
    subject: str | None = Form(None),
    keywords: str | None = Form(None),
    creator: str | None = Form(None),
):
    """Read or write PDF document metadata.

    With ``mode=get`` (the default) and no fields supplied, returns the current
    metadata as JSON. Supplying any field — or ``mode=set`` — writes the given
    fields (preserving the rest) and returns the updated PDF.
    """
    data = await read_upload(file)
    name = file.filename or "file.pdf"
    mode = (mode or "get").strip().lower()
    if mode not in ("get", "set"):
        raise ValidationError("Mode must be 'get' or 'set'.")

    fields = {
        "title": title,
        "author": author,
        "subject": subject,
        "keywords": keywords,
        "creator": creator,
    }
    fields = {k: v for k, v in fields.items() if v is not None}
    has_values = any((v or "").strip() for v in fields.values())

    if mode == "get" and not has_values:
        meta = pdf_service.get_metadata(name, data)
        return ProcessingResult(message="OK", meta=meta)

    if not has_values:
        raise ValidationError("Provide at least one metadata field to set.")

    out = pdf_service.set_metadata(name, data, fields)
    return _pdf_response(out, "formfit-metadata.pdf")


@router.post("/crop")
async def crop_pdf(
    file: UploadFile = File(...),
    left: float = Form(...),
    top: float = Form(...),
    right: float = Form(...),
    bottom: float = Form(...),
    pages: str = Form(""),
):
    """Crop pages to the given rectangle (points)."""
    data = await read_upload(file)
    out = pdf_service.crop_pdf(
        file.filename or "file.pdf",
        data,
        left,
        top,
        right,
        bottom,
        pages=pages,
    )
    return _pdf_response(out, "formfit-cropped.pdf")


@router.post("/annotate")
async def annotate_pdf(
    file: UploadFile = File(...),
    text: str = Form(...),
    page: int = Form(1),
    x: float = Form(36.0),
    y: float = Form(36.0),
    font_size: int = Form(12),
    color: str = Form("000000"),
):
    """Add a free-text comment annotation to a page."""
    data = await read_upload(file)
    out = pdf_service.annotate_pdf(
        file.filename or "file.pdf",
        data,
        text=text,
        page=page,
        x=x,
        y=y,
        font_size=font_size,
        color_hex=color,
    )
    return _pdf_response(out, "formfit-annotated.pdf")


@router.post("/grayscale")
async def grayscale_pdf(file: UploadFile = File(...)):
    """Convert every page to grayscale."""
    data = await read_upload(file)
    out = pdf_service.grayscale_pdf(file.filename or "file.pdf", data)
    return _pdf_response(out, "formfit-grayscale.pdf")


@router.post("/n-up")
async def nup_pdf(
    file: UploadFile = File(...),
    cols: int = Form(2),
    rows: int = Form(1),
):
    """Arrange pages N-up onto larger sheets."""
    data = await read_upload(file)
    out = pdf_service.nup_pdf(file.filename or "file.pdf", data, cols=cols, rows=rows)
    return _pdf_response(out, "formfit-nup.pdf")


@router.post("/flatten")
async def flatten_pdf(file: UploadFile = File(...)):
    """Flatten annotations and form fields into the page content."""
    data = await read_upload(file)
    out = pdf_service.flatten_pdf(file.filename or "file.pdf", data)
    return _pdf_response(out, "formfit-flattened.pdf")


@router.post("/remove-annotations")
async def remove_annotations(
    file: UploadFile = File(...),
    pages: str = Form(""),
):
    """Remove all annotations from the selected (or all) pages."""
    data = await read_upload(file)
    out = pdf_service.remove_annotations(file.filename or "file.pdf", data, pages)
    return _pdf_response(out, "formfit-no-annotations.pdf")


@router.post("/extract-images")
async def extract_images(file: UploadFile = File(...)):
    """Extract embedded images from a PDF as a ZIP archive."""
    data = await read_upload(file)
    images = pdf_service.extract_images(file.filename or "file.pdf", data)
    return _zip_response(
        _zip(images), "formfit-images.zip", **{"X-Image-Count": str(len(images))}
    )


@router.post("/page-size")
async def page_size(
    file: UploadFile = File(...),
    target: str = Form("a4"),
    orientation: str = Form("portrait"),
):
    """Scale pages to a standard paper size."""
    data = await read_upload(file)
    out = pdf_service.convert_page_size(
        file.filename or "file.pdf", data, target=target, orientation=orientation
    )
    return _pdf_response(out, "formfit-resized.pdf")


# --------------------------------------------------------------------------- #
# Phase 4 PDF tools
# --------------------------------------------------------------------------- #


@router.post("/to-word")
async def pdf_to_word(file: UploadFile = File(...)):
    """Convert a PDF's text layer into a Word document."""
    data = await read_upload(file)
    out = pdf_service.pdf_to_docx(file.filename or "file.pdf", data)
    return _file_response(out, "formfit.docx", DOCX_MIME)


@router.post("/to-excel")
async def pdf_to_excel(file: UploadFile = File(...)):
    """Convert a PDF's tables (or text) into a spreadsheet."""
    data = await read_upload(file)
    out = pdf_service.pdf_to_xlsx(file.filename or "file.pdf", data)
    return _file_response(out, "formfit.xlsx", XLSX_MIME)


@router.post("/header-footer")
async def header_footer(
    file: UploadFile = File(...),
    header: str = Form(""),
    footer: str = Form(""),
    position: str = Form("center"),
    font_size: int = Form(10),
    margin: float = Form(24),
    pages: str = Form(""),
):
    """Add a header and/or footer to the selected pages."""
    data = await read_upload(file)
    out = pdf_service.add_header_footer(
        file.filename or "file.pdf",
        data,
        header=header,
        footer=footer,
        position=position,
        font_size=font_size,
        margin=margin,
        spec=pages or None,
    )
    return _pdf_response(out, "formfit-header-footer.pdf")


@router.post("/bates")
async def bates(
    file: UploadFile = File(...),
    prefix: str = Form(""),
    suffix: str = Form(""),
    start: int = Form(1),
    digits: int = Form(0),
    position: str = Form("bottom-right"),
    font_size: int = Form(10),
):
    """Stamp sequential Bates numbers onto every page."""
    data = await read_upload(file)
    out = pdf_service.add_bates(
        file.filename or "file.pdf",
        data,
        prefix=prefix,
        suffix=suffix,
        start=start,
        digits=digits,
        position=position,
        font_size=font_size,
    )
    return _pdf_response(out, "formfit-bates.pdf")


@router.post("/compare", response_model=PdfCompareResult)
async def compare_pdfs(
    file_a: UploadFile = File(...),
    file_b: UploadFile = File(...),
) -> PdfCompareResult:
    """Compare the text of two PDFs and report the differences."""
    data_a = await read_upload(file_a)
    data_b = await read_upload(file_b)
    result = pdf_service.compare_pdfs(
        file_a.filename or "document-a.pdf",
        data_a,
        file_b.filename or "document-b.pdf",
        data_b,
    )
    return PdfCompareResult(**result)


@router.post("/repair")
async def repair_pdf(file: UploadFile = File(...)):
    """Attempt to repair a damaged PDF."""
    data = await read_upload(file)
    out = pdf_service.repair_pdf(file.filename or "file.pdf", data)
    return _pdf_response(
        out,
        "formfit-repaired.pdf",
        **{"X-Original-Size": str(len(data)), "X-Result-Size": str(len(out))},
    )


@router.post("/attachments/add")
async def attachments_add(
    file: UploadFile = File(...),
    attachments: list[UploadFile] = File(...),
):
    """Embed one or more files inside a PDF."""
    data = await read_upload(file)
    payloads: list[tuple[str, bytes]] = []
    for attachment in attachments:
        attachment_data = await read_upload(attachment)
        payloads.append((attachment.filename or "attachment", attachment_data))
    out = pdf_service.add_attachments(file.filename or "file.pdf", data, payloads)
    return _pdf_response(
        out,
        "formfit-attachments.pdf",
        **{"X-Attachment-Count": str(len(payloads))},
    )


@router.post("/attachments/extract")
async def attachments_extract(file: UploadFile = File(...)):
    """Extract embedded files from a PDF as a ZIP archive."""
    data = await read_upload(file)
    attachments = pdf_service.extract_attachments(file.filename or "file.pdf", data)
    return _zip_response(
        _zip(attachments),
        "formfit-attachments.zip",
        **{"X-Attachment-Count": str(len(attachments))},
    )


@router.post("/bookmarks", response_model=PdfBookmarksResult)
async def bookmarks(
    file: UploadFile = File(...),
    toc: str = Form(""),
):
    """Read or write the PDF bookmark outline.

    With a blank ``toc`` the current outline is returned as JSON. Supplying a
    JSON list of ``{level, title, page}`` entries writes the outline and
    returns the updated PDF.
    """
    data = await read_upload(file)
    name = file.filename or "file.pdf"

    if not toc or not toc.strip():
        entries = pdf_service.get_bookmarks(name, data)
        return PdfBookmarksResult(ok=True, toc=[PdfBookmark(**e) for e in entries])

    try:
        parsed = json.loads(toc)
    except json.JSONDecodeError as exc:
        raise ValidationError(
            "Bookmarks must be a JSON list of {level, title, page}."
        ) from exc
    if not isinstance(parsed, list):
        raise ValidationError("Bookmarks must be a JSON list of {level, title, page}.")

    out = pdf_service.set_bookmarks(name, data, parsed)
    return _pdf_response(out, "formfit-bookmarks.pdf")


# --------------------------------------------------------------------------- #
# Manual markup
# --------------------------------------------------------------------------- #

#: Upper bound on the mark-up payload, to keep a huge batch from being parsed.
_MAX_MARKUP_PAYLOAD = 16 * 1024 * 1024


def _markup_message(exc: PydanticValidationError) -> str:
    """Turn the first schema complaint into something a person can act on."""
    errors = exc.errors()
    if not errors:
        return "Those changes could not be read."
    message = str(errors[0].get("msg") or "").strip()
    for prefix in ("Value error, ", "Assertion failed, "):
        if message.startswith(prefix):
            return message[len(prefix) :].strip()
    return "Those changes could not be read. Please check the marks and try again."


@router.post("/markup")
async def markup_pdf(file: UploadFile = File(...), payload: str = Form(...)):
    """Burn a batch of hand-placed marks into a PDF.

    ``payload`` is JSON: ``{"items": [...]}``, where each item is a text, image,
    shape, highlight, freehand or link mark positioned in PDF points relative to
    the top-left of the page as the reader sees it.
    """
    data = await read_upload(file)
    if len(payload) > _MAX_MARKUP_PAYLOAD:
        raise ValidationError("That is more markup than can be applied in one go.")
    try:
        batch = MarkupPayload.model_validate_json(payload)
    except PydanticValidationError as exc:
        raise ValidationError(_markup_message(exc)) from exc
    out = pdf_service.apply_markup(file.filename or "file.pdf", data, batch.items)
    return _pdf_response(out, "formfit-edited.pdf")
