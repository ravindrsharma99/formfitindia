"""Registry of operations that can run through the job queue (Phase 2).

Each handler receives decoded inputs ``[(filename, bytes), ...]`` and a params
dict, and returns ``[(filename, bytes), ...]`` outputs. Handlers reuse the very
same service functions as the synchronous endpoints.
"""
from __future__ import annotations

from typing import Callable

from app.core.exceptions import ValidationError
from app.services import image_service, pdf_service
from app.utils.file_validation import validate_image_bytes

JobHandler = Callable[[list[tuple[str, bytes]], dict], list[tuple[str, bytes]]]

# tool_id -> (display name, accepts, handler)
TASKS: dict[str, tuple[str, str, JobHandler]] = {}


def register(tool_id: str, name: str, accepts: str):
    def decorator(func: JobHandler) -> JobHandler:
        TASKS[tool_id] = (name, accepts, func)
        return func

    return decorator


@register("merge-pdf", "Merge PDF", "2+ PDF files")
def _merge_pdf(inputs, params):
    return [("formfit-merged.pdf", pdf_service.merge_pdfs(inputs))]


@register("compress-pdf", "Compress PDF", "1 PDF file")
def _compress_pdf(inputs, params):
    name, data = inputs[0]
    level = str(params.get("level", "medium"))
    return [("formfit-compressed.pdf", pdf_service.compress_pdf(name, data, level))]


@register("pdf-to-jpg", "PDF to JPG", "1 PDF file")
def _pdf_to_jpg(inputs, params):
    name, data = inputs[0]
    return pdf_service.pdf_to_images(
        name,
        data,
        dpi=int(params.get("dpi", 150)),
        fmt="JPEG",
        quality=int(params.get("quality", 85)),
    )


@register("compress-image", "Compress Image", "1 image file")
def _compress_image(inputs, params):
    name, data = inputs[0]
    fmt = validate_image_bytes(data, filename=name)
    target_kb = params.get("target_kb")
    target_bytes = int(target_kb) * 1024 if target_kb else None
    img = image_service.open_image(data)
    try:
        out, _q = image_service.compress_image_to_target(
            img,
            target_bytes=target_bytes,
            fmt=fmt,
            quality=int(params.get("quality", 80)),
        )
    finally:
        img.close()
    ext = "png" if fmt == "PNG" else "jpg"
    return [(f"formfit-compressed.{ext}", out)]


@register("image-to-pdf", "Image to PDF", "1+ image files")
def _image_to_pdf(inputs, params):
    payloads = [data for _name, data in inputs]
    for name, data in inputs:
        validate_image_bytes(data, filename=name)
    out = image_service.image_to_pdf_bytes(payloads, page_size=str(params.get("page_size", "fit")))
    return [("formfit-images.pdf", out)]


def get_handler(tool_id: str) -> JobHandler | None:
    entry = TASKS.get(tool_id)
    return entry[2] if entry else None


def is_supported(tool_id: str) -> bool:
    return tool_id in TASKS
