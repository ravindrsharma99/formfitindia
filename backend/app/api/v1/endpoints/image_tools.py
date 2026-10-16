"""Image tool endpoints.

Phase 1 implements: compress, resize, image-to-pdf.
"""
from __future__ import annotations

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import Response

from app.core.exceptions import ValidationError
from app.services import image_service
from app.utils.file_validation import validate_image_bytes
from app.utils.uploads import read_upload

router = APIRouter(prefix="/image", tags=["image"])

_ACCEPTED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP", "GIF", "BMP", "TIFF"}

_MIME_BY_FORMAT = {
    "JPEG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
    "BMP": "image/bmp",
    "TIFF": "image/tiff",
}
_EXT_BY_FORMAT = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp", "BMP": "bmp", "TIFF": "tiff"}


def _validate_output_format(fmt: str) -> str:
    fmt = fmt.upper()
    if fmt not in _MIME_BY_FORMAT:
        raise ValidationError(f"Unsupported output format '{fmt}'.")
    return fmt


def _image_response(data: bytes, fmt: str, base_name: str, **headers: str) -> Response:
    ext = _EXT_BY_FORMAT[fmt]
    all_headers = {
        "Content-Disposition": f'attachment; filename="{base_name}.{ext}"',
        **headers,
    }
    if headers:
        all_headers["Access-Control-Expose-Headers"] = ", ".join(headers.keys())
    return Response(content=data, media_type=_MIME_BY_FORMAT[fmt], headers=all_headers)


@router.post("/compress")
async def compress_image(
    file: UploadFile = File(...),
    output_format: str | None = Form(None),
    quality: int = Form(85),
    target_kb: int | None = Form(None),
):
    """Compress a single image, optionally to a target size in KB."""
    data = await read_upload(file)
    fmt = validate_image_bytes(data, filename=file.filename or "image")
    out_fmt = _validate_output_format(output_format) if output_format else (
        "JPEG" if fmt in ("JPEG", "TIFF", "BMP") else fmt
    )

    if target_kb is not None and target_kb <= 0:
        raise ValidationError("Target size must be greater than 0 KB.")
    quality = max(1, min(100, quality))

    img = image_service.open_image(data)
    try:
        target_bytes = target_kb * 1024 if target_kb else None
        out_bytes, used_quality = image_service.compress_image_to_target(
            img, target_bytes=target_bytes, fmt=out_fmt, quality=quality
        )
    finally:
        img.close()

    ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp", "BMP": "bmp", "TIFF": "tiff"}[out_fmt]
    mime = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp",
            "BMP": "image/bmp", "TIFF": "image/tiff"}[out_fmt]
    headers = {
        "Content-Disposition": f'attachment; filename="compressed.{ext}"',
        "X-Original-Size": str(len(data)),
        "X-Result-Size": str(len(out_bytes)),
        "X-Quality-Used": str(used_quality),
        "X-Output-Format": out_fmt,
        "Access-Control-Expose-Headers": (
            "X-Original-Size, X-Result-Size, X-Quality-Used, X-Output-Format"
        ),
    }
    return Response(content=out_bytes, media_type=mime, headers=headers)


@router.post("/resize")
async def resize_image(
    file: UploadFile = File(...),
    width: int | None = Form(None),
    height: int | None = Form(None),
    keep_aspect_ratio: bool = Form(True),
    fit: str = Form("contain"),
    output_format: str | None = Form(None),
    quality: int = Form(90),
):
    """Resize an image to target dimensions."""
    data = await read_upload(file)
    fmt = validate_image_bytes(data, filename=file.filename or "image")
    if width is None and height is None:
        raise ValidationError("Provide a target width, height, or both.")
    if width is not None and width <= 0:
        raise ValidationError("Width must be greater than 0.")
    if height is not None and height <= 0:
        raise ValidationError("Height must be greater than 0.")
    if fit not in ("contain", "cover", "stretch"):
        raise ValidationError("Fit must be one of: contain, cover, stretch.")

    out_fmt = _validate_output_format(output_format) if output_format else (
        "JPEG" if fmt in ("JPEG", "TIFF", "BMP") else fmt
    )

    img = image_service.open_image(data)
    try:
        resized = image_service.resize_image(
            img,
            target_width=width,
            target_height=height,
            keep_aspect_ratio=keep_aspect_ratio,
            fit=fit,
        )
        out_bytes = image_service.encode_image(resized, out_fmt, quality=quality)
    finally:
        img.close()

    ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp", "BMP": "bmp", "TIFF": "tiff"}[out_fmt]
    mime = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp",
            "BMP": "image/bmp", "TIFF": "image/tiff"}[out_fmt]
    headers = {
        "Content-Disposition": f'attachment; filename="resized.{ext}"',
        "X-Result-Size": str(len(out_bytes)),
        "X-Output-Format": out_fmt,
        "Access-Control-Expose-Headers": "X-Result-Size, X-Output-Format",
    }
    return Response(content=out_bytes, media_type=mime, headers=headers)


@router.post("/to-pdf")
async def image_to_pdf(
    files: list[UploadFile] = File(...),
    page_size: str = Form("fit"),
    margin_mm: float = Form(0),
    fit_mode: str = Form("contain"),
):
    """Convert one or more images into a single PDF."""
    if not files:
        raise ValidationError("Upload at least one image.")
    if page_size.lower() not in ("fit", "a4", "letter"):
        raise ValidationError("Page size must be one of: fit, a4, letter.")
    if fit_mode not in ("contain", "cover"):
        raise ValidationError("Fit mode must be one of: contain, cover.")
    if margin_mm < 0 or margin_mm > 50:
        raise ValidationError("Margin must be between 0 and 50 mm.")

    images: list[bytes] = []
    for f in files:
        data = await read_upload(f)
        validate_image_bytes(data, filename=f.filename or "image")
        images.append(data)

    pdf_bytes = image_service.image_to_pdf_bytes(
        images, page_size=page_size.lower(), margin_mm=margin_mm, fit_mode=fit_mode
    )
    headers = {
        "Content-Disposition": 'attachment; filename="formfit-images.pdf"',
        "X-Page-Count": str(len(images)),
        "Access-Control-Expose-Headers": "X-Page-Count",
    }
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)


@router.post("/convert")
async def convert_image(
    file: UploadFile = File(...),
    output_format: str = Form("PNG"),
    quality: int = Form(90),
):
    """Convert an image between supported formats."""
    data = await read_upload(file)
    validate_image_bytes(data, filename=file.filename or "image")
    fmt = _validate_output_format(output_format)
    quality = max(1, min(100, quality))

    img = image_service.open_image(data)
    try:
        out = image_service.encode_image(img, fmt, quality=quality)
    finally:
        img.close()
    return _image_response(out, fmt, "converted", **{"X-Result-Size": str(len(out))})


@router.post("/rotate")
async def rotate_image(
    file: UploadFile = File(...),
    rotate: int = Form(90),
    flip_horizontal: bool = Form(False),
    flip_vertical: bool = Form(False),
    output_format: str | None = Form(None),
    quality: int = Form(92),
):
    """Rotate and/or flip an image."""
    data = await read_upload(file)
    fmt = validate_image_bytes(data, filename=file.filename or "image")
    out_fmt = _validate_output_format(output_format) if output_format else (
        "JPEG" if fmt in ("JPEG", "TIFF", "BMP") else fmt
    )
    if rotate % 90 != 0:
        raise ValidationError("Rotation must be a multiple of 90 degrees.")

    img = image_service.open_image(data)
    try:
        result = image_service.rotate_flip(
            img,
            rotate=rotate,
            flip_horizontal=flip_horizontal,
            flip_vertical=flip_vertical,
        )
        out = image_service.encode_image(result, out_fmt, quality=quality)
    finally:
        img.close()
    return _image_response(out, out_fmt, "rotated")


@router.post("/crop")
async def crop_image(
    file: UploadFile = File(...),
    left: int = Form(...),
    top: int = Form(...),
    right: int = Form(...),
    bottom: int = Form(...),
    output_format: str | None = Form(None),
    quality: int = Form(92),
):
    """Crop an image to the given pixel box."""
    data = await read_upload(file)
    fmt = validate_image_bytes(data, filename=file.filename or "image")
    out_fmt = _validate_output_format(output_format) if output_format else (
        "JPEG" if fmt in ("JPEG", "TIFF", "BMP") else fmt
    )

    img = image_service.open_image(data)
    try:
        cropped = image_service.crop_image(
            img, left=left, top=top, right=right, bottom=bottom
        )
        out = image_service.encode_image(cropped, out_fmt, quality=quality)
    finally:
        img.close()
    return _image_response(out, out_fmt, "cropped")


@router.post("/dpi")
async def change_dpi(
    file: UploadFile = File(...),
    dpi: int = Form(300),
    output_format: str | None = Form(None),
    quality: int = Form(92),
):
    """Set the DPI (dots per inch) metadata of an image."""
    data = await read_upload(file)
    fmt = validate_image_bytes(data, filename=file.filename or "image")
    if dpi < 36 or dpi > 1200:
        raise ValidationError("DPI must be between 36 and 1200.")
    out_fmt = _validate_output_format(output_format) if output_format else (
        "JPEG" if fmt in ("JPEG", "TIFF", "BMP") else fmt
    )
    if out_fmt not in ("JPEG", "PNG", "TIFF"):
        # DPI is only written for formats that support it.
        out_fmt = "JPEG"

    img = image_service.open_image(data)
    try:
        out = image_service.encode_image(img, out_fmt, quality=quality, dpi=dpi)
    finally:
        img.close()
    return _image_response(out, out_fmt, f"dpi-{dpi}", **{"X-DPI": str(dpi)})


@router.post("/print-sheet")
async def print_sheet(
    file: UploadFile = File(...),
    rows: int = Form(4),
    cols: int = Form(2),
    page_width_mm: float = Form(152.4),
    page_height_mm: float = Form(101.6),
    gap_mm: float = Form(2.0),
    margin_mm: float = Form(4.0),
    dpi: int = Form(300),
    output: str = Form("pdf"),
):
    """Lay multiple copies of a photo on one printable sheet."""
    data = await read_upload(file)
    validate_image_bytes(data, filename=file.filename or "image")
    if not (1 <= rows <= 12 and 1 <= cols <= 12):
        raise ValidationError("Rows and columns must be between 1 and 12.")
    if page_width_mm < 20 or page_width_mm > 1000 or page_height_mm < 20 or page_height_mm > 1000:
        raise ValidationError("Page dimensions must be between 20 and 1000 mm.")
    if output not in ("pdf", "png"):
        raise ValidationError("Output must be pdf or png.")

    img = image_service.open_image(data)
    try:
        sheet = image_service.build_print_sheet(
            img,
            rows=rows,
            cols=cols,
            page_width_mm=page_width_mm,
            page_height_mm=page_height_mm,
            gap_mm=gap_mm,
            margin_mm=margin_mm,
            dpi=dpi,
        )
        if output == "png":
            out = image_service.encode_image(sheet, "PNG")
            sheet.close()
            return _image_response(out, "PNG", "print-sheet")
        pdf_bytes = image_service.image_to_pdf_from_pil(sheet, dpi=dpi)
        sheet.close()
    finally:
        img.close()

    headers = {
        "Content-Disposition": 'attachment; filename="print-sheet.pdf"',
        "X-Copies": str(rows * cols),
        "Access-Control-Expose-Headers": "X-Copies",
    }
    return Response(content=pdf_bytes, media_type="application/pdf", headers=headers)


_VALID_WATERMARK_POSITIONS = {
    "top-left",
    "top-center",
    "top-right",
    "middle-left",
    "center",
    "middle-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
    "tile",
}


@router.post("/watermark")
async def watermark_image(
    file: UploadFile = File(...),
    text: str = Form(...),
    opacity: float = Form(0.3),
    position: str = Form("bottom-right"),
    font_size: int | None = Form(None),
    rotate: int = Form(0),
    output_format: str | None = Form(None),
    quality: int = Form(90),
):
    """Add a text watermark to an image."""
    data = await read_upload(file)
    fmt = validate_image_bytes(data, filename=file.filename or "image")
    if position not in _VALID_WATERMARK_POSITIONS:
        raise ValidationError("Choose a valid watermark position.")
    if font_size is not None and (font_size < 8 or font_size > 500):
        raise ValidationError("Font size must be between 8 and 500.")
    if rotate < -180 or rotate > 180:
        raise ValidationError("Rotation must be between -180 and 180 degrees.")

    out_fmt = (
        _validate_output_format(output_format)
        if output_format
        else ("PNG" if fmt in ("PNG", "WEBP") else "JPEG")
    )
    img = image_service.open_image(data)
    try:
        marked = image_service.watermark_image(
            img,
            text=text,
            opacity=opacity,
            position=position,
            font_size=font_size,
            rotate=rotate,
        )
        try:
            out = image_service.encode_image(marked, out_fmt, quality=quality)
        finally:
            marked.close()
    finally:
        img.close()
    return _image_response(out, out_fmt, "watermarked")


@router.post("/enhance")
async def enhance_image(
    file: UploadFile = File(...),
    brightness: float = Form(1.0),
    contrast: float = Form(1.0),
    color: float = Form(1.0),
    sharpness: float = Form(1.0),
    autocontrast: bool = Form(False),
    equalize: bool = Form(False),
    output_format: str | None = Form(None),
    quality: int = Form(92),
):
    """Auto-enhance / tune an image's brightness, contrast, colour and sharpness."""
    data = await read_upload(file)
    fmt = validate_image_bytes(data, filename=file.filename or "image")
    out_fmt = (
        _validate_output_format(output_format)
        if output_format
        else ("PNG" if fmt in ("PNG", "WEBP") else "JPEG")
    )
    img = image_service.open_image(data)
    try:
        enhanced = image_service.enhance_image(
            img,
            brightness=brightness,
            contrast=contrast,
            color=color,
            sharpness=sharpness,
            autocontrast=autocontrast,
            equalize=equalize,
        )
        try:
            out = image_service.encode_image(enhanced, out_fmt, quality=quality)
        finally:
            if enhanced is not img:
                enhanced.close()
    finally:
        img.close()
    return _image_response(out, out_fmt, "enhanced")

