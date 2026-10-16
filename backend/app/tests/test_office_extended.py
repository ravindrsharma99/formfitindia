"""Extended tests for office exports, QR codes and spreadsheet styling.

Covers the newer export formats (spreadsheet JSON/PDF, document Markdown/PDF),
the ``/utility/qr`` endpoint, and the optional spreadsheet cell-formatting
support (styles / column widths / frozen panes).
"""
from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app

client = TestClient(app)

XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _files(name: str, data: bytes, mime: str = "application/octet-stream") -> dict:
    return {"file": (name, data, mime)}


# --------------------------------------------------------------------------- #
# Spreadsheet export formats
# --------------------------------------------------------------------------- #


def test_spreadsheet_write_json_uses_first_sheet():
    payload = {
        "format": "json",
        "filename": "data.json",
        "sheets": [
            {
                "name": "Sheet1",
                "rows": [
                    ["name", "score"],
                    ["Ada", 10],
                    [None, None],  # skipped: fully empty row
                    ["Bo", 20],
                ],
            },
            {"name": "Ignored", "rows": [["x"]]},
        ],
    }
    r = client.post("/api/v1/office/spreadsheet/write", json=payload)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"].startswith("application/json")
    assert 'filename="data.json"' in r.headers["content-disposition"]

    records = r.json()
    assert records == [{"name": "Ada", "score": 10}, {"name": "Bo", "score": 20}]


def test_spreadsheet_write_json_empty_sheet_is_empty_array():
    r = client.post(
        "/api/v1/office/spreadsheet/write",
        json={"format": "json", "sheets": [{"name": "S", "rows": []}]},
    )
    assert r.status_code == 200, r.text
    assert r.content == b"[]"


def test_spreadsheet_write_pdf_returns_pdf():
    payload = {
        "format": "pdf",
        "filename": "report.pdf",
        "sheets": [
            {
                "name": "Sheet1",
                "rows": [["Name", "Score"], ["Ada", 10], ["Bo", 20]],
            }
        ],
    }
    r = client.post("/api/v1/office/spreadsheet/write", json=payload)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert 'filename="report.pdf"' in r.headers["content-disposition"]
    assert r.content[:5] == b"%PDF-"


def test_spreadsheet_write_pdf_empty_sheet_rejected():
    r = client.post(
        "/api/v1/office/spreadsheet/write",
        json={"format": "pdf", "sheets": [{"name": "S", "rows": []}]},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


# --------------------------------------------------------------------------- #
# Document export formats
# --------------------------------------------------------------------------- #


def test_document_write_markdown_converts_html():
    html = (
        "<h1>Title</h1>"
        "<h2>Section</h2>"
        "<p>Hello <strong>bold</strong> and <em>italic</em>.</p>"
        "<ul><li>One</li><li>Two</li></ul>"
        "<ol><li>First</li><li>Second</li></ol>"
        "<p><a href='https://example.com'>link</a><br>after</p>"
    )
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "markdown", "html": html, "filename": "notes.md"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"].startswith("text/markdown")
    assert 'filename="notes.md"' in r.headers["content-disposition"]

    body = r.content.decode("utf-8")
    assert "# Title" in body
    assert "## Section" in body
    assert "**bold**" in body
    assert "*italic*" in body
    assert "- One" in body
    assert "1. First" in body
    assert "[link](https://example.com)" in body


def test_document_write_pdf_returns_pdf():
    html = "<h1>Report</h1><p>Body paragraph.</p><ul><li>Bullet one</li></ul>"
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "pdf", "html": html, "filename": "report.pdf"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "application/pdf"
    assert 'filename="report.pdf"' in r.headers["content-disposition"]
    assert r.content[:5] == b"%PDF-"


def test_document_write_pdf_blank_html_still_produces_page():
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "pdf", "html": ""},
    )
    assert r.status_code == 200, r.text
    assert r.content[:5] == b"%PDF-"


# --------------------------------------------------------------------------- #
# QR code
# --------------------------------------------------------------------------- #


def test_qr_generates_valid_png():
    r = client.post(
        "/api/v1/utility/qr",
        json={"data": "https://formfit.example/scan", "size": 200, "margin": 1},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "image/png"
    assert 'filename="formfit-qr.png"' in r.headers["content-disposition"]
    assert r.content[:8] == b"\x89PNG\r\n\x1a\n"

    image = Image.open(io.BytesIO(r.content))
    image.load()
    assert image.size == (200, 200)


def test_qr_custom_colours():
    r = client.post(
        "/api/v1/utility/qr",
        json={
            "data": "hello",
            "size": 128,
            "fill_color": "#123456",
            "back_color": "#ffffff",
        },
    )
    assert r.status_code == 200, r.text
    image = Image.open(io.BytesIO(r.content)).convert("RGB")
    colors = {pixel for _, pixel in image.getcolors(maxcolors=1_000_000)}
    assert (0x12, 0x34, 0x56) in colors


@pytest.mark.parametrize(
    "payload",
    [
        {"data": ""},  # empty data
        {"data": "   "},  # whitespace-only data
        {"data": "x", "size": 10},  # below range
        {"data": "x", "size": 5000},  # above range
        {"data": "x", "margin": -1},  # below range
        {"data": "x", "margin": 99},  # above range
        {"data": "x", "fill_color": "red"},  # not hex
        {"data": "x", "fill_color": "#12345"},  # wrong length
        {"data": "x", "back_color": "#gggggg"},  # bad hex digits
    ],
)
def test_qr_rejects_invalid_input(payload):
    r = client.post("/api/v1/utility/qr", json=payload)
    assert r.status_code == 400, r.text
    assert r.json()["error"]["code"] == "validation_error"


# --------------------------------------------------------------------------- #
# Cell formatting round-trip
# --------------------------------------------------------------------------- #


def test_spreadsheet_style_round_trip():
    payload = {
        "format": "xlsx",
        "filename": "styled.xlsx",
        "sheets": [
            {
                "name": "Styled",
                "rows": [["Name", "Score"], ["Ada", 10], ["Bo", 20]],
                "styles": {
                    "1,0": {
                        "bold": True,
                        "fill": "#ff0000",
                        "font_size": 16,
                        "color": "#0000ff",
                        "align": "center",
                        "valign": "middle",
                    },
                    "0,0": {"bold": True, "number_format": "0.00%"},
                },
                "col_widths": [30.0, None],
                "frozen_rows": 1,
                "frozen_cols": 0,
            }
        ],
    }
    r = client.post("/api/v1/office/spreadsheet/write", json=payload)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == XLSX_MIME

    rr = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("styled.xlsx", r.content, XLSX_MIME),
    )
    assert rr.status_code == 200, rr.text
    sheet = rr.json()["sheets"][0]

    # Values survive the round-trip.
    assert sheet["rows"][0] == ["Name", "Score"]
    assert sheet["rows"][1] == ["Ada", 10]

    styles = sheet["styles"]
    assert styles["1,0"]["bold"] is True
    assert styles["1,0"]["fill"] == "#ff0000"
    assert styles["1,0"]["color"] == "#0000ff"
    assert styles["1,0"]["font_size"] == 16
    assert styles["1,0"]["align"] == "center"
    assert styles["1,0"]["valign"] == "middle"

    assert styles["0,0"]["bold"] is True
    assert styles["0,0"]["number_format"] == "0.00%"

    # Column widths and frozen panes round-trip too.
    assert sheet["col_widths"][0] == pytest.approx(30.0)
    assert sheet["frozen_rows"] == 1
    assert sheet["frozen_cols"] == 0


def test_spreadsheet_write_without_styles_unchanged():
    """Callers that omit the new fields keep working exactly as before."""
    payload = {
        "format": "xlsx",
        "sheets": [{"name": "Plain", "rows": [["a", "b"], [1, 2]]}],
    }
    r = client.post("/api/v1/office/spreadsheet/write", json=payload)
    assert r.status_code == 200, r.text

    rr = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("plain.xlsx", r.content, XLSX_MIME),
    )
    assert rr.status_code == 200, rr.text
    sheet = rr.json()["sheets"][0]
    assert sheet["rows"] == [["a", "b"], [1, 2]]
    assert sheet.get("styles") is None
