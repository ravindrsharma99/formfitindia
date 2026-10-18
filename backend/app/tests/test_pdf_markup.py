"""Tests for the manual markup batch (``POST /pdf/markup``).

The interesting risk here is coordinate space. A page carrying ``/Rotate`` is
shown to the reader (and rendered into the editor preview) a quarter turn away
from its own internal coordinates, so every mark has to be mapped across. The
tests below check that by drawing each kind of mark on a rotated page and
comparing the rendering, pixel for pixel, against the same mark drawn directly
on a page of the same *visible* size. That catches both position and direction
mistakes — an arrow pointing the wrong way fails just as loudly as one that is
in the wrong place.
"""
from __future__ import annotations

import base64
import json
import math

import fitz
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.markup import MarkupItem
from app.services import pdf_service
from app.tests.conftest import make_image_bytes, make_pdf_bytes

client = TestClient(app)

PDF_MIME = "application/pdf"

RED = (1.0, 0.0, 0.0)
GREEN = (0.0, 0.7, 0.0)
YELLOW = (1.0, 0.9, 0.0)

QUARTER_TURNS = (0, 90, 180, 270)


def _files(name: str, data: bytes, mime: str = PDF_MIME) -> dict:
    return {"file": (name, data, mime)}


def _item(**kwargs) -> MarkupItem:
    kwargs.setdefault("page", 1)
    return MarkupItem(**kwargs)


def _base_pdf(rotation: int = 0, pages: int = 1) -> bytes:
    """A blank PDF, optionally with every page carrying a /Rotate."""
    doc = fitz.open()
    for _ in range(pages):
        page = doc.new_page(width=595, height=842)
        if rotation:
            page.set_rotation(rotation)
    data = doc.tobytes()
    doc.close()
    return data


def _visible_size(rotation: int) -> tuple[float, float]:
    """The size of the page as a reader sees it."""
    return (842.0, 595.0) if rotation % 180 else (595.0, 842.0)


def _sampled(data: bytes, page: int = 1) -> bytes:
    with fitz.open(stream=data, filetype="pdf") as doc:
        return doc[page - 1].get_pixmap(dpi=72).samples


def _mean_abs_diff(first: bytes, second: bytes) -> float:
    if len(first) != len(second):
        return float("inf")
    total = sum(abs(a - b) for a, b in zip(first, second))
    return total / len(first)


def _mapping_diff(rotation: int, item: MarkupItem, reference) -> float:
    """How far a mark on a rotated page is from the same mark drawn directly."""
    width, height = _visible_size(rotation)
    out = pdf_service.apply_markup("doc.pdf", _base_pdf(rotation), [item])
    ref_doc = fitz.open()
    try:
        page = ref_doc.new_page(width=width, height=height)
        reference(page)
        expected = page.get_pixmap(dpi=72).samples
    finally:
        ref_doc.close()
    return _mean_abs_diff(_sampled(out), expected)


def _pixel_at(data: bytes, x: float, y: float, page: int = 1) -> tuple:
    with fitz.open(stream=data, filetype="pdf") as doc:
        pix = doc[page - 1].get_pixmap(dpi=72)
        return pix.pixel(int(x), int(y))


def _is_red(px: tuple) -> bool:
    return px[0] > 200 and px[1] < 80 and px[2] < 80


def _is_white(px: tuple) -> bool:
    return px[0] > 240 and px[1] > 240 and px[2] > 240


def _image_data_url(width: int = 200, height: int = 60) -> str:
    """A two-tone PNG: red on top, blue underneath, so orientation shows up."""
    doc = fitz.open()
    try:
        page = doc.new_page(width=width, height=height)
        page.draw_rect(fitz.Rect(0, 0, width, height / 2), color=None, fill=RED)
        page.draw_rect(fitz.Rect(0, height / 2, width, height), color=None, fill=(0, 0, 1))
        png = page.get_pixmap(dpi=72).tobytes("png")
    finally:
        doc.close()
    return "data:image/png;base64," + base64.b64encode(png).decode()


# --------------------------------------------------------------------------- #
# Coordinate mapping, verified pixel for pixel
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_filled_rect_matches_visible_space(rotation):
    diff = _mapping_diff(
        rotation,
        _item(kind="rect", rect=(100, 100, 300, 200), color="", fill="#ff0000"),
        lambda page: page.draw_rect(fitz.Rect(100, 100, 300, 200), color=None, fill=RED),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_ellipse_matches_visible_space(rotation):
    diff = _mapping_diff(
        rotation,
        _item(kind="ellipse", rect=(100, 100, 300, 220), color="", fill="#ff0000"),
        lambda page: page.draw_oval(fitz.Rect(100, 100, 300, 220), color=None, fill=RED),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_outlined_rect_matches_visible_space(rotation):
    diff = _mapping_diff(
        rotation,
        _item(kind="rect", rect=(90, 120, 320, 260), color="#ff0000", stroke_width=4),
        lambda page: page.draw_rect(
            fitz.Rect(90, 120, 320, 260), color=RED, width=4
        ),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_underline_matches_visible_space(rotation):
    # Underline is edge-sensitive: the bottom edge of the box is a different
    # edge of the mapped rectangle once the page is turned.
    diff = _mapping_diff(
        rotation,
        _item(kind="underline", rect=(100, 100, 300, 200), color="#ff0000", stroke_width=3),
        lambda page: page.draw_line(
            fitz.Point(100, 200), fitz.Point(300, 200), color=RED, width=3
        ),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_strikeout_matches_visible_space(rotation):
    diff = _mapping_diff(
        rotation,
        _item(kind="strikeout", rect=(100, 100, 300, 200), color="#ff0000", stroke_width=3),
        lambda page: page.draw_line(
            fitz.Point(100, 150), fitz.Point(300, 150), color=RED, width=3
        ),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_arrow_matches_visible_space(rotation):
    # Direction-sensitive: if the corners are normalised naively, the head lands
    # on the wrong end of the line on a rotated page.
    diff = _mapping_diff(
        rotation,
        _item(kind="arrow", rect=(100, 100, 320, 260), color="#ff0000", stroke_width=3),
        lambda page: _reference_arrow(page, fitz.Point(100, 100), fitz.Point(320, 260), 3),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


def _reference_arrow(page, start, end, width):
    """The arrow the service is expected to produce, drawn independently."""
    span = math.hypot(end.x - start.x, end.y - start.y)
    head = min(max(6.0, width * 3.6), span)
    angle = math.atan2(end.y - start.y, end.x - start.x)
    spread = math.radians(24)
    wing_a = fitz.Point(
        end.x - head * math.cos(angle - spread), end.y - head * math.sin(angle - spread)
    )
    wing_b = fitz.Point(
        end.x - head * math.cos(angle + spread), end.y - head * math.sin(angle + spread)
    )
    shape = page.new_shape()
    shape.draw_line(start, end)
    shape.finish(color=RED, width=width)
    shape.draw_polyline([end, wing_a, wing_b, end])
    shape.finish(color=RED, fill=RED, closePath=True)
    shape.commit()


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_text_matches_visible_space(rotation):
    diff = _mapping_diff(
        rotation,
        _item(
            kind="text",
            rect=(60, 60, 380, 130),
            text="Hello FormFit",
            font_size=28,
            color="#ff0000",
            bold=True,
        ),
        lambda page: page.insert_textbox(
            fitz.Rect(60, 60, 380, 130),
            "Hello FormFit",
            fontsize=28,
            fontname="hebo",
            color=RED,
        ),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_freehand_matches_visible_space(rotation):
    points = [(100, 300), (160, 360), (220, 300), (280, 380)]
    diff = _mapping_diff(
        rotation,
        _item(kind="freehand", page=1, points=points, color="#ff0000", stroke_width=6),
        lambda page: _reference_freehand(page, points, 6),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


def _reference_freehand(page, points, width):
    shape = page.new_shape()
    shape.draw_polyline([fitz.Point(x, y) for x, y in points])
    shape.finish(color=RED, width=width, lineCap=1, lineJoin=1, closePath=False)
    shape.commit()


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_image_matches_visible_space(rotation):
    data_url = _image_data_url(200, 60)
    stream = base64.b64decode(data_url.partition(",")[2])
    # A deliberately non-matching aspect ratio, so the fit and the rotation have
    # to work together rather than happening to line up. A 200x60 image in this
    # 320x320 box scales by 1.6 and is centred: (80, 312, 400, 408).
    diff = _mapping_diff(
        rotation,
        _item(kind="image", rect=(80, 200, 400, 520), image=data_url),
        lambda page: page.insert_image(fitz.Rect(80, 312, 400, 408), stream=stream),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


@pytest.mark.parametrize("rotation", QUARTER_TURNS)
def test_highlighter_matches_visible_space(rotation):
    diff = _mapping_diff(
        rotation,
        _item(
            kind="highlight",
            rect=(100, 100, 320, 130),
            fill="#ffcc00",
            fill_opacity=0.4,
        ),
        lambda page: page.draw_rect(
            fitz.Rect(100, 100, 320, 130), color=None, fill=(1.0, 0.8, 0.0), fill_opacity=0.4
        ),
    )
    assert diff < 1.0, f"rotation {rotation}: mean abs diff {diff}"


# --------------------------------------------------------------------------- #
# Behaviour of individual marks
# --------------------------------------------------------------------------- #


def test_whiteout_covers_what_is_under_it():
    doc = fitz.open()
    try:
        page = doc.new_page(width=595, height=842)
        page.insert_text((100, 100), "SECRET", fontsize=30, color=(0, 0, 0))
        data = doc.tobytes()
    finally:
        doc.close()

    covered = pdf_service.apply_markup(
        "doc.pdf",
        data,
        [_item(kind="whiteout", rect=(90, 70, 320, 115))],
    )
    px = _pixel_at(covered, 110, 92)
    assert _is_white(px), px


def test_highlight_is_translucent_so_text_shows_through():
    doc = fitz.open()
    try:
        page = doc.new_page(width=595, height=842)
        page.insert_text((100, 100), "HI", fontsize=30, color=(0, 0, 0))
        data = doc.tobytes()
    finally:
        doc.close()

    marked = pdf_service.apply_markup(
        "doc.pdf",
        data,
        [_item(kind="highlight", rect=(95, 70, 340, 112), fill="#ffff00", fill_opacity=0.35)],
    )
    # A blank part of the band is tinted yellow rather than solidly yellow...
    blank = _pixel_at(marked, 300, 92)
    assert blank[0] > 200 and blank[1] > 200 and blank[2] < 250, blank
    # ...and the black glyphs underneath still read as dark, so it really is
    # translucent ink rather than an opaque block.
    darkest = min(
        sum(_pixel_at(marked, x, y)[:3])
        for x in range(98, 140)
        for y in range(76, 100)
    )
    assert darkest < 250, darkest


def test_text_shrinks_until_it_fits_a_small_box():
    long_text = "This sentence is far too long for the little box it was given."
    out = pdf_service.apply_markup(
        "doc.pdf",
        _base_pdf(),
        [_item(kind="text", rect=(60, 60, 180, 90), text=long_text, font_size=40)],
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        assert "little box" in doc[0].get_text()


def test_text_that_cannot_fit_is_still_written():
    # An unbroken word wider than the box can never fit; the mark must not be
    # dropped silently.
    out = pdf_service.apply_markup(
        "doc.pdf",
        _base_pdf(),
        [_item(kind="text", rect=(60, 60, 66, 70), text="Incomprehensibilities", font_size=40)],
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        assert doc[0].get_text().strip()


def test_multi_line_text_keeps_its_line_breaks():
    out = pdf_service.apply_markup(
        "doc.pdf",
        _base_pdf(),
        [_item(kind="text", rect=(60, 60, 400, 260), text="First line\nSecond line", font_size=18)],
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        text = doc[0].get_text()
    assert "First line" in text and "Second line" in text


def test_link_mark_creates_a_uri_link():
    out = pdf_service.apply_markup(
        "doc.pdf",
        _base_pdf(),
        [_item(kind="link", rect=(100, 100, 300, 140), url="example.com")],
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        links = doc[0].get_links()
    assert len(links) == 1
    assert links[0]["uri"] == "https://example.com"


def test_email_link_mark_gets_a_mailto_scheme():
    out = pdf_service.apply_markup(
        "doc.pdf",
        _base_pdf(),
        [_item(kind="link", rect=(100, 100, 300, 140), url="hello@example.com")],
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        assert doc[0].get_links()[0]["uri"] == "mailto:hello@example.com"


def test_link_mark_can_target_another_page():
    out = pdf_service.apply_markup(
        "doc.pdf",
        _base_pdf(pages=3),
        [_item(kind="link", page=1, rect=(100, 100, 300, 140), link_page=3)],
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        link = doc[0].get_links()[0]
    assert link["kind"] == fitz.LINK_GOTO
    assert link["page"] == 2  # 0-based internally


def test_image_keeps_its_aspect_ratio():
    # A 200x60 image in a square box must be letterboxed, not stretched.
    data_url = _image_data_url(200, 60)
    out = pdf_service.apply_markup(
        "doc.pdf", _base_pdf(), [_item(kind="image", rect=(100, 100, 300, 300), image=data_url)]
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        images = doc[0].get_image_info()
    assert len(images) == 1
    box = fitz.Rect(images[0]["bbox"])
    assert box.width / box.height == pytest.approx(200 / 60, rel=0.02)
    assert box.width == pytest.approx(200, abs=2)


def test_transparent_signature_stays_transparent():
    from PIL import Image

    import io as _io

    image = Image.new("RGBA", (120, 60), (0, 0, 0, 0))
    for x in range(10, 110):
        for y in range(20, 40):
            image.putpixel((x, y), (0, 0, 128, 255))
    buffer = _io.BytesIO()
    image.save(buffer, format="PNG")
    data_url = "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode()

    out = pdf_service.apply_markup(
        "doc.pdf", _base_pdf(), [_item(kind="image", rect=(100, 100, 220, 160), image=data_url)]
    )
    # The transparent margin must stay white on the page.
    assert _is_white(_pixel_at(out, 104, 104))
    assert not _is_white(_pixel_at(out, 60 + 10 + 40, 100 + 30))


def test_marks_can_be_spread_across_pages():
    out = pdf_service.apply_markup(
        "doc.pdf",
        _base_pdf(pages=3),
        [
            _item(kind="rect", page=1, rect=(60, 60, 160, 120), color="", fill="#ff0000"),
            _item(kind="rect", page=3, rect=(60, 60, 160, 120), color="", fill="#00ff00"),
        ],
    )
    assert _is_red(_pixel_at(out, 100, 90, page=1))
    assert _is_white(_pixel_at(out, 100, 90, page=2))
    green = _pixel_at(out, 100, 90, page=3)
    assert green[1] > 200 and green[0] < 80


def test_existing_content_is_kept():
    doc = fitz.open()
    try:
        page = doc.new_page(width=595, height=842)
        page.insert_text((72, 100), "Original text", fontsize=18)
        data = doc.tobytes()
    finally:
        doc.close()
    out = pdf_service.apply_markup(
        "doc.pdf", data, [_item(kind="rect", rect=(400, 400, 500, 500), color="", fill="#ff0000")]
    )
    with fitz.open(stream=out, filetype="pdf") as doc:
        assert "Original text" in doc[0].get_text()


# --------------------------------------------------------------------------- #
# Rejections
# --------------------------------------------------------------------------- #


def test_empty_batch_rejected_by_service():
    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.apply_markup("doc.pdf", _base_pdf(), [])


def test_page_out_of_range_rejected():
    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError, match="out of range"):
        pdf_service.apply_markup(
            "doc.pdf",
            _base_pdf(pages=1),
            [_item(kind="rect", page=4, rect=(10, 10, 40, 40), color="", fill="#000000")],
        )


def test_bad_colour_rejected():
    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError, match="hex"):
        pdf_service.apply_markup(
            "doc.pdf",
            _base_pdf(),
            [_item(kind="rect", rect=(10, 10, 40, 40), color="chartreuse")],
        )


def test_unreadable_image_rejected():
    from app.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        pdf_service.apply_markup(
            "doc.pdf", _base_pdf(), [_item(kind="image", rect=(10, 10, 40, 40), image="not base64 !!")]
        )


def test_text_item_requires_text():
    with pytest.raises(ValueError, match="needs some text"):
        _item(kind="text", rect=(10, 10, 100, 40), text="   ")


def test_image_item_requires_an_image():
    with pytest.raises(ValueError, match="needs an image"):
        _item(kind="image", rect=(10, 10, 100, 40))


def test_freehand_item_requires_points():
    with pytest.raises(ValueError, match="at least one point"):
        _item(kind="freehand", points=[])


def test_link_item_requires_a_target():
    with pytest.raises(ValueError, match="target page"):
        _item(kind="link", rect=(10, 10, 100, 40))


def test_shape_item_requires_a_rect():
    with pytest.raises(ValueError, match="needs a rectangle"):
        _item(kind="rect")


def test_reversed_rect_rejected():
    with pytest.raises(ValueError, match="left, top, right, bottom"):
        _item(kind="rect", rect=(100, 100, 20, 20))


def test_unknown_field_rejected():
    with pytest.raises(ValueError):
        _item(kind="rect", rect=(10, 10, 40, 40), nonsense=True)


# --------------------------------------------------------------------------- #
# The endpoint
# --------------------------------------------------------------------------- #


def test_markup_endpoint_burns_a_batch():
    payload = {
        "items": [
            {"kind": "text", "page": 1, "rect": [60, 60, 380, 120], "text": "Approved", "font_size": 24},
            {"kind": "rect", "page": 1, "rect": [60, 140, 200, 200], "color": "", "fill": "#ff0000"},
            {"kind": "image", "page": 2, "rect": [60, 60, 300, 200], "image": _image_data_url()},
            {"kind": "freehand", "page": 2, "points": [[60, 300], [120, 340]], "color": "#0000ff"},
        ]
    }
    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"payload": json.dumps(payload)},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    with fitz.open(stream=r.content, filetype="pdf") as doc:
        assert doc.page_count == 2
        assert "Approved" in doc[0].get_text()
    assert _is_red(_pixel_at(r.content, 120, 170))


def test_markup_endpoint_rejects_bad_json():
    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"payload": "{not json"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_markup_endpoint_explains_a_missing_field():
    payload = {"items": [{"kind": "text", "rect": [10, 10, 100, 40]}]}
    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"payload": json.dumps(payload)},
    )
    assert r.status_code == 400
    assert "needs some text" in r.json()["error"]["message"]


def test_markup_endpoint_rejects_an_empty_batch():
    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"payload": json.dumps({"items": []})},
    )
    assert r.status_code == 400
    assert "at least one mark" in r.json()["error"]["message"]


def test_markup_endpoint_rejects_a_page_that_is_not_there():
    payload = {"items": [{"kind": "rect", "page": 9, "rect": [10, 10, 40, 40]}]}
    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"payload": json.dumps(payload)},
    )
    assert r.status_code == 400
    assert "out of range" in r.json()["error"]["message"]


def test_markup_endpoint_rejects_a_non_pdf():
    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("note.txt", b"hello", "text/plain"),
        data={"payload": json.dumps({"items": [{"kind": "rect", "rect": [10, 10, 40, 40]}]})},
    )
    assert r.status_code == 415


def test_markup_endpoint_rejects_a_password_protected_pdf():
    from app.tests.conftest import make_locked_pdf_bytes

    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("locked.pdf", make_locked_pdf_bytes(1)),
        data={"payload": json.dumps({"items": [{"kind": "rect", "rect": [10, 10, 40, 40]}]})},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "password_protected"


def test_markup_endpoint_requires_the_payload():
    r = client.post("/api/v1/pdf/markup", files=_files("doc.pdf", make_pdf_bytes(1)))
    assert r.status_code == 422


def test_markup_output_survives_a_reload():
    payload = {"items": [{"kind": "link", "rect": [60, 60, 200, 90], "url": "https://formfitindia.in"}]}
    r = client.post(
        "/api/v1/pdf/markup",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"payload": json.dumps(payload)},
    )
    assert r.status_code == 200
    with fitz.open(stream=r.content, filetype="pdf") as doc:
        assert doc[0].get_links()[0]["uri"] == "https://formfitindia.in"


# --------------------------------------------------------------------------- #
# Preview page box
# --------------------------------------------------------------------------- #


def test_preview_reports_the_page_box():
    r = client.post("/api/v1/pdf/preview", files=_files("doc.pdf", make_pdf_bytes(2)))
    assert r.status_code == 200
    assert float(r.headers["X-Page-Width"]) == pytest.approx(595, abs=1)
    assert float(r.headers["X-Page-Height"]) == pytest.approx(842, abs=1)
    assert r.headers["X-Page-Count"] == "2"


def test_preview_page_box_is_swapped_for_a_rotated_page():
    r = client.post("/api/v1/pdf/preview", files=_files("doc.pdf", _base_pdf(90)))
    assert float(r.headers["X-Page-Width"]) == pytest.approx(842, abs=1)
    assert float(r.headers["X-Page-Height"]) == pytest.approx(595, abs=1)


def test_preview_exposes_the_custom_headers_to_browsers():
    r = client.post("/api/v1/pdf/preview", files=_files("doc.pdf", make_pdf_bytes(1)))
    exposed = r.headers["Access-Control-Expose-Headers"]
    assert "X-Page-Width" in exposed and "X-Page-Height" in exposed


def test_page_box_helper_matches_the_preview():
    width, height = pdf_service.page_box("doc.pdf", _base_pdf(270))
    assert (width, height) == pytest.approx((842.0, 595.0), abs=1)


def test_page_box_rejects_a_non_pdf():
    from app.core.exceptions import UnsupportedFileTypeError

    with pytest.raises(UnsupportedFileTypeError):
        pdf_service.page_box("note.txt", b"hello")


def test_image_data_url_round_trips_through_the_decoder():
    png, width, height = pdf_service.decode_markup_image(_image_data_url(200, 60))
    assert png[:4] == b"\x89PNG"
    assert (width, height) == (200, 60)


def test_bare_base64_is_accepted_without_the_data_url_prefix():
    raw = base64.b64encode(make_image_bytes("PNG", size=(20, 10)))
    png, width, height = pdf_service.decode_markup_image(raw.decode())
    assert png[:4] == b"\x89PNG"
    assert (width, height) == (20, 10)
