"""Utility endpoints: QR code generation and other small helpers."""
from __future__ import annotations

import io
import re

from fastapi import APIRouter
from fastapi.responses import Response

from app.core.exceptions import ProcessingError, ValidationError
from app.schemas.utility import QrRequest

router = APIRouter(prefix="/utility", tags=["utility"])

_HEX_COLOUR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

_MIN_SIZE = 64
_MAX_SIZE = 2000
_MIN_MARGIN = 0
_MAX_MARGIN = 20


def _validate_colour(value: str, label: str) -> str:
    if not isinstance(value, str) or not _HEX_COLOUR_RE.match(value.strip()):
        raise ValidationError(f"{label} must be a hex colour like #000000.")
    return value.strip()


@router.post("/qr")
async def generate_qr(payload: QrRequest) -> Response:
    """Generate a QR code PNG for the supplied data."""
    data = (payload.data or "").strip()
    if not data:
        raise ValidationError("Provide some data to encode in the QR code.")
    if not (_MIN_SIZE <= payload.size <= _MAX_SIZE):
        raise ValidationError(
            f"Size must be between {_MIN_SIZE} and {_MAX_SIZE} pixels."
        )
    if not (_MIN_MARGIN <= payload.margin <= _MAX_MARGIN):
        raise ValidationError(
            f"Margin must be between {_MIN_MARGIN} and {_MAX_MARGIN}."
        )
    fill_colour = _validate_colour(payload.fill_color, "Fill colour")
    back_colour = _validate_colour(payload.back_color, "Background colour")

    import qrcode
    from qrcode.exceptions import DataOverflowError

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=payload.margin,
    )
    qr.add_data(data)
    try:
        qr.make(fit=True)
    except DataOverflowError as exc:
        raise ValidationError(
            "The data is too long to encode in a QR code."
        ) from exc

    image = qr.make_image(fill_color=fill_colour, back_color=back_colour)
    pil_image = image.get_image() if hasattr(image, "get_image") else image
    if pil_image.mode != "RGB":
        pil_image = pil_image.convert("RGB")
    if pil_image.size != (payload.size, payload.size):
        from PIL import Image

        pil_image = pil_image.resize((payload.size, payload.size), Image.NEAREST)

    buffer = io.BytesIO()
    try:
        pil_image.save(buffer, format="PNG")
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to build the QR code image.") from exc

    return Response(
        content=buffer.getvalue(),
        media_type="image/png",
        headers={
            "Content-Disposition": 'attachment; filename="formfit-qr.png"'
        },
    )
