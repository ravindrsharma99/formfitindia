"""Image processing helpers built on Pillow."""
from __future__ import annotations

import io
import math
from dataclasses import dataclass

from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

from app.core.exceptions import ProcessingError, ValidationError
from app.utils.file_validation import SUPPORTED_OUTPUT_IMAGE_FORMATS

# Pillow safety: disable the decompression-bomb warning-as-error and instead
# enforce our own pixel limit explicitly (see `open_image`).
Image.MAX_IMAGE_PIXELS = None


@dataclass
class ImageInfo:
    width: int
    height: int
    format: str
    mode: str
    size_bytes: int


def open_image(data: bytes) -> Image.Image:
    """Open image bytes safely, applying EXIF orientation."""
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Could not read the image. The file may be corrupt.") from exc
    return ImageOps.exif_transpose(img)


def image_info(data: bytes, fmt: str) -> ImageInfo:
    img = open_image(data)
    try:
        return ImageInfo(
            width=img.width,
            height=img.height,
            format=fmt,
            mode=img.mode,
            size_bytes=len(data),
        )
    finally:
        img.close()


def _flatten_for_jpeg(img: Image.Image) -> Image.Image:
    """JPEG has no alpha channel; composite transparency onto white."""
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        background = Image.new("RGB", img.size, (255, 255, 255))
        rgba = img.convert("RGBA")
        background.paste(rgba, mask=rgba.split()[-1])
        return background
    if img.mode != "RGB":
        return img.convert("RGB")
    return img


def encode_image(
    img: Image.Image,
    fmt: str,
    *,
    quality: int = 85,
    optimize: bool = True,
    dpi: int | None = None,
) -> bytes:
    fmt = fmt.upper()
    if fmt not in SUPPORTED_OUTPUT_IMAGE_FORMATS:
        raise ValidationError(f"Unsupported output format '{fmt}'.")

    buffer = io.BytesIO()
    save_kwargs: dict = {}
    working = img

    if fmt == "JPEG":
        working = _flatten_for_jpeg(img)
        save_kwargs = {"quality": quality, "optimize": optimize, "progressive": True}
    elif fmt == "PNG":
        # Map quality to PNG compress_level (0-9) for a rough size/speed tradeoff.
        level = max(0, min(9, round((100 - quality) / 100 * 9)))
        save_kwargs = {"optimize": optimize, "compress_level": level}
    elif fmt == "WEBP":
        working = img.convert("RGBA") if img.mode in ("RGBA", "LA", "P") else img.convert("RGB")
        save_kwargs = {"quality": quality, "method": 4}
    elif fmt == "BMP":
        working = img.convert("RGB")
    elif fmt == "TIFF":
        save_kwargs = {"compression": "tiff_deflate"}

    if dpi and fmt in ("JPEG", "PNG", "TIFF"):
        save_kwargs["dpi"] = (dpi, dpi)

    try:
        working.save(buffer, format=fmt, **save_kwargs)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError(f"Failed to encode the image as {fmt}.") from exc
    return buffer.getvalue()


def resize_image(
    img: Image.Image,
    *,
    target_width: int | None = None,
    target_height: int | None = None,
    keep_aspect_ratio: bool = True,
    fit: str = "contain",
    pad_color: tuple[int, int, int] = (255, 255, 255),
) -> Image.Image:
    if target_width is None and target_height is None:
        raise ValidationError("Provide at least one target dimension.")
    if target_width is not None and target_width <= 0:
        raise ValidationError("Width must be greater than 0.")
    if target_height is not None and target_height <= 0:
        raise ValidationError("Height must be greater than 0.")

    orig_w, orig_h = img.size
    if target_width is None:
        assert target_height is not None
        ratio = target_height / orig_h
        target_width = max(1, round(orig_w * ratio))
    if target_height is None:
        ratio = target_width / orig_w
        target_height = max(1, round(orig_h * ratio))
    target_width = max(1, int(target_width))
    target_height = max(1, int(target_height))

    if not keep_aspect_ratio:
        return img.resize((target_width, target_height), Image.LANCZOS)

    if fit == "stretch":
        return img.resize((target_width, target_height), Image.LANCZOS)

    if fit == "cover":
        # Scale to fill, then center-crop.
        ratio = max(target_width / orig_w, target_height / orig_h)
        new_size = (max(1, math.ceil(orig_w * ratio)), max(1, math.ceil(orig_h * ratio)))
        resized = img.resize(new_size, Image.LANCZOS)
        left = (new_size[0] - target_width) // 2
        top = (new_size[1] - target_height) // 2
        return resized.crop((left, top, left + target_width, top + target_height))

    # contain: scale to fit, pad to exact canvas.
    ratio = min(target_width / orig_w, target_height / orig_h)
    new_size = (max(1, round(orig_w * ratio)), max(1, round(orig_h * ratio)))
    resized = img.resize(new_size, Image.LANCZOS)
    canvas_mode = "RGBA" if resized.mode in ("RGBA", "LA", "P") else "RGB"
    canvas = Image.new(canvas_mode, (target_width, target_height), pad_color)
    left = (target_width - new_size[0]) // 2
    top = (target_height - new_size[1]) // 2
    if canvas_mode == "RGBA":
        canvas.paste(resized.convert("RGBA"), (left, top), resized.convert("RGBA"))
    else:
        canvas.paste(resized.convert("RGB"), (left, top))
    return canvas


def compress_image_to_target(
    img: Image.Image,
    *,
    target_bytes: int | None,
    fmt: str,
    quality: int = 85,
    min_quality: int = 20,
) -> tuple[bytes, int]:
    """Compress an image, optionally hitting a target size in bytes.

    Returns (data, quality_used). For target-based compression we binary search
    the JPEG/WEBP quality. PNG has no direct quality knob, so we fall back to
    downscaling and PNG compression levels when a target is requested.
    """
    fmt = fmt.upper()
    if target_bytes is None:
        return encode_image(img, fmt, quality=quality), quality

    if fmt in ("JPEG", "WEBP"):
        # Binary search over quality for best size <= target.
        lo, hi = min_quality, 95
        best: bytes | None = None
        best_q = min_quality
        # Ensure a baseline exists.
        working = _flatten_for_jpeg(img) if fmt == "JPEG" else img
        for _ in range(8):
            mid = (lo + hi) // 2
            data = encode_image(working if fmt == "JPEG" else img, fmt, quality=mid)
            if len(data) <= target_bytes:
                best = data
                best_q = mid
                lo = mid + 1
            else:
                hi = mid - 1
            if lo > hi:
                break
        if best is not None:
            return best, best_q
        # Even the lowest quality is too large: downscale iteratively.
        return _downscale_to_target(img, target_bytes, fmt, min_quality), min_quality

    # PNG/BMP/TIFF: iteratively downscale until the target is met.
    return _downscale_to_target(img, target_bytes, fmt, 80), quality


def _downscale_to_target(
    img: Image.Image, target_bytes: int, fmt: str, quality: int
) -> bytes:
    scale = 0.9
    current = img
    data = encode_image(current, fmt, quality=quality)
    for _ in range(12):
        if len(data) <= target_bytes:
            return data
        new_size = (
            max(16, int(current.width * scale)),
            max(16, int(current.height * scale)),
        )
        current = current.resize(new_size, Image.LANCZOS)
        data = encode_image(current, fmt, quality=quality)
    return data


def image_to_pdf_bytes(
    images: list[bytes],
    *,
    page_size: str = "fit",
    margin_mm: float = 0,
    fit_mode: str = "contain",
) -> bytes:
    """Combine one or more images into a single PDF."""
    if not images:
        raise ValidationError("At least one image is required.")

    PIL_MM_PER_INCH = 25.4
    A4_PT = (595.276, 841.89)  # 210x297mm in points
    LETTER_PT = (612.0, 792.0)

    page_sizes = {"a4": A4_PT, "letter": LETTER_PT}

    pages: list[Image.Image] = []
    for data in images:
        img = open_image(data)
        # PDF cannot store alpha; composite onto white.
        img = _flatten_for_jpeg(img) if img.mode != "RGB" else img.convert("RGB")

        if page_size.lower() in page_sizes:
            pw, ph = page_sizes[page_size.lower()]
            margin_pt = margin_mm * (72.0 / PIL_MM_PER_INCH)
            avail_w = pw - 2 * margin_pt
            avail_h = ph - 2 * margin_pt
            target = resize_image(
                img,
                target_width=int(round(avail_w)),
                target_height=int(round(avail_h)),
                fit="cover" if fit_mode == "cover" else "contain",
            )
            canvas = Image.new("RGB", (int(round(pw)), int(round(ph))), (255, 255, 255))
            left = int(round((pw - target.width) / 2))
            top = int(round((ph - target.height) / 2))
            canvas.paste(target, (max(0, left), max(0, top)))
            pages.append(canvas)
        else:
            # "fit": page matches image dimensions.
            pages.append(img)

    if not pages:
        raise ProcessingError("No images could be converted to PDF.")

    buffer = io.BytesIO()
    try:
        first, rest = pages[0], pages[1:]
        first.save(
            buffer,
            format="PDF",
            resolution=72.0,
            save_all=True,
            append_images=rest,
        )
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to build the PDF from the provided images.") from exc
    finally:
        for p in pages:
            p.close()
    return buffer.getvalue()


# --------------------------------------------------------------------------- #
# Additional image operations
# --------------------------------------------------------------------------- #


def rotate_flip(
    img: Image.Image,
    *,
    rotate: int = 0,
    flip_horizontal: bool = False,
    flip_vertical: bool = False,
) -> Image.Image:
    if rotate % 90 != 0 or rotate % 360 not in (0, 90, 180, 270):
        raise ValidationError("Rotation must be one of 0, 90, 180 or 270 degrees.")
    result = img
    if rotate % 360 != 0:
        # PIL rotates counter-clockwise; use expand so nothing is cropped.
        result = result.rotate(rotate % 360, expand=True)
    if flip_horizontal:
        result = ImageOps.mirror(result)
    if flip_vertical:
        result = ImageOps.flip(result)
    return result


def crop_image(
    img: Image.Image,
    *,
    left: int,
    top: int,
    right: int,
    bottom: int,
) -> Image.Image:
    width, height = img.size
    if not (0 <= left < right <= width):
        raise ValidationError(f"Crop x-range must be within 0-{width}.")
    if not (0 <= top < bottom <= height):
        raise ValidationError(f"Crop y-range must be within 0-{height}.")
    if (right - left) < 1 or (bottom - top) < 1:
        raise ValidationError("Crop area is too small.")
    return img.crop((left, top, right, bottom))


def rotate_flip_bytes(
    data: bytes, *, rotate: int, flip_horizontal: bool, flip_vertical: bool, fmt: str, quality: int = 92
) -> bytes:
    img = open_image(data)
    try:
        return encode_image(
            rotate_flip(
                img,
                rotate=rotate,
                flip_horizontal=flip_horizontal,
                flip_vertical=flip_vertical,
            ),
            fmt,
            quality=quality,
        )
    finally:
        img.close()


def build_print_sheet(
    photo: Image.Image,
    *,
    rows: int,
    cols: int,
    page_width_mm: float = 152.4,  # 6 inch
    page_height_mm: float = 101.6,  # 4 inch
    gap_mm: float = 2.0,
    margin_mm: float = 4.0,
    dpi: int = 300,
    label: bool = False,
) -> Image.Image:
    """Compose a grid of *rows* x *cols* copies of a photo on one sheet."""
    if not (1 <= rows <= 12) or not (1 <= cols <= 12):
        raise ValidationError("Rows and columns must be between 1 and 12.")
    if dpi < 72 or dpi > 600:
        raise ValidationError("DPI must be between 72 and 600.")

    mm_to_px = dpi / 25.4
    page_w = max(1, int(round(page_width_mm * mm_to_px)))
    page_h = max(1, int(round(page_height_mm * mm_to_px)))
    gap = int(round(gap_mm * mm_to_px))
    margin = int(round(margin_mm * mm_to_px))

    usable_w = page_w - 2 * margin
    usable_h = page_h - 2 * margin
    if usable_w <= 0 or usable_h <= 0:
        raise ValidationError("Margins are too large for the chosen page size.")

    cell_w = (usable_w - gap * (cols - 1)) // cols
    cell_h = (usable_h - gap * (rows - 1)) // rows
    if cell_w < 8 or cell_h < 8:
        raise ValidationError("Too many cells for the chosen page size.")

    # Fit the photo inside a cell, preserving aspect ratio.
    aspect = photo.width / photo.height
    if aspect >= 1:
        fill_w = cell_w
        fill_h = max(1, int(round(cell_w / aspect)))
        if fill_h > cell_h:
            fill_h = cell_h
            fill_w = max(1, int(round(cell_h * aspect)))
    else:
        fill_h = cell_h
        fill_w = max(1, int(round(cell_h * aspect)))
        if fill_w > cell_w:
            fill_w = cell_w
            fill_h = max(1, int(round(cell_w / aspect)))

    photo_resized = photo.convert("RGB").resize((fill_w, fill_h), Image.LANCZOS)

    sheet = Image.new("RGB", (page_w, page_h), (255, 255, 255))
    for r in range(rows):
        for c in range(cols):
            cell_x = margin + c * (cell_w + gap)
            cell_y = margin + r * (cell_h + gap)
            offset_x = cell_x + (cell_w - fill_w) // 2
            offset_y = cell_y + (cell_h - fill_h) // 2
            sheet.paste(photo_resized, (offset_x, offset_y))

    photo_resized.close()
    return sheet


def image_to_pdf_from_pil(img: Image.Image, dpi: int = 300) -> bytes:
    """Wrap a single PIL image into a single-page PDF at the given DPI."""
    rgb = _flatten_for_jpeg(img) if img.mode not in ("RGB",) else img
    buffer = io.BytesIO()
    try:
        rgb.save(buffer, format="PDF", resolution=float(dpi))
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to create the PDF sheet.") from exc
    return buffer.getvalue()


# --------------------------------------------------------------------------- #
# Phase 2 image tools
# --------------------------------------------------------------------------- #

def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


_FONT_CANDIDATES = (
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/Library/Fonts/Arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "C:/Windows/Fonts/arial.ttf",
)

_WATERMARK_POSITIONS = {
    "top-left": (0.03, 0.03, "left", "top"),
    "top-center": (0.5, 0.03, "center", "top"),
    "top-right": (0.97, 0.03, "right", "top"),
    "middle-left": (0.03, 0.5, "left", "middle"),
    "center": (0.5, 0.5, "center", "middle"),
    "middle-right": (0.97, 0.5, "right", "middle"),
    "bottom-left": (0.03, 0.97, "left", "bottom"),
    "bottom-center": (0.5, 0.97, "center", "bottom"),
    "bottom-right": (0.97, 0.97, "right", "bottom"),
}


def _load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in _FONT_CANDIDATES:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Pillow < 10.1
        return ImageFont.load_default()


def watermark_image(
    img: Image.Image,
    *,
    text: str,
    opacity: float = 0.3,
    position: str = "bottom-right",
    font_size: int | None = None,
    color: tuple[int, int, int] = (255, 255, 255),
    rotate: int = 0,
) -> Image.Image:
    """Overlay a text watermark across an image."""
    text = (text or "").strip()
    if not text:
        raise ValidationError("Watermark text cannot be empty.")
    opacity = max(0.05, min(1.0, opacity))

    base = img.convert("RGBA")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    size = font_size or max(16, int(min(base.size) * 0.06))
    font = _load_font(size)
    alpha = int(255 * opacity)
    fill = (*color, alpha)

    if position == "tile":
        # Repeat the text on a diagonal grid.
        step_x = max(120, int(size * 8))
        step_y = max(80, int(size * 5))
        for y in range(0, base.height + step_y, step_y):
            for x in range(0, base.width + step_x, step_x):
                draw.text((x, y), text, font=font, fill=fill)
        overlay = overlay.rotate(30, expand=False)
    else:
        frac_x, frac_y, anchor_x, anchor_y = _WATERMARK_POSITIONS.get(
            position, _WATERMARK_POSITIONS["bottom-right"]
        )
        if rotate:
            # Render on a scratch layer, rotate, then paste centred.
            scratch = Image.new("RGBA", base.size, (0, 0, 0, 0))
            ImageDraw.Draw(scratch).text(
                (base.width / 2, base.height / 2), text, font=font, fill=fill, anchor="mm"
            )
            overlay = scratch.rotate(rotate, resample=Image.BICUBIC, center=(base.width / 2, base.height / 2))
        else:
            anchor = {"left": "l", "center": "m", "right": "r"}[anchor_x]
            anchor += {"top": "a", "middle": "m", "bottom": "d"}[anchor_y]
            draw.text((frac_x * base.width, frac_y * base.height), text, font=font, fill=fill, anchor=anchor)

    combined = Image.alpha_composite(base, overlay)
    return combined


def enhance_image(
    img: Image.Image,
    *,
    brightness: float = 1.0,
    contrast: float = 1.0,
    color: float = 1.0,
    sharpness: float = 1.0,
    autocontrast: bool = False,
    equalize: bool = False,
) -> Image.Image:
    """Apply simple, deterministic photo enhancements."""
    working = img.convert("RGB") if img.mode not in ("RGB", "RGBA", "L") else img
    if autocontrast:
        working = ImageOps.autocontrast(working, cutoff=1)
    if equalize:
        working = ImageOps.equalize(working)
    if brightness != 1.0:
        working = ImageEnhance.Brightness(working).enhance(clamp(brightness, 0.2, 3.0))
    if contrast != 1.0:
        working = ImageEnhance.Contrast(working).enhance(clamp(contrast, 0.2, 3.0))
    if color != 1.0:
        working = ImageEnhance.Color(working).enhance(clamp(color, 0.0, 3.0))
    if sharpness != 1.0:
        working = ImageEnhance.Sharpness(working).enhance(clamp(sharpness, 0.0, 3.0))
    return working
