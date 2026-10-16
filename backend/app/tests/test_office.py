"""Tests for the office endpoints (spreadsheets and Word documents).

These build files in memory with openpyxl/xlwt/python-docx, exercise the
``/office`` read/write round-trips through the API, and check the error cases.
"""
from __future__ import annotations

import io

import openpyxl
import pytest
import xlwt
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
XLS_MIME = "application/vnd.ms-excel"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _files(name: str, data: bytes, mime: str = "application/octet-stream") -> dict:
    return {"file": (name, data, mime)}


def _xlsx_bytes() -> bytes:
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Data"
    sheet["A1"] = "Name"
    sheet["B1"] = "Score"
    sheet["A2"] = "Ada"
    sheet["B2"] = 10
    sheet["A3"] = "Bo"
    sheet["B3"] = 20
    sheet["B4"] = "=SUM(B2:B3)"
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _xls_bytes() -> bytes:
    workbook = xlwt.Workbook()
    sheet = workbook.add_sheet("Legacy")
    sheet.write(0, 0, "Name")
    sheet.write(0, 1, "Score")
    sheet.write(1, 0, "Cy")
    sheet.write(1, 1, 5)
    sheet.write(2, 0, "Di")
    sheet.write(2, 1, 7)
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _docx_bytes() -> bytes:
    from docx import Document

    document = Document()
    document.add_heading("Quarterly Report", level=1)
    document.add_paragraph("Hello FormFit world")
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


# --------------------------------------------------------------------------- #
# Spreadsheet read
# --------------------------------------------------------------------------- #


def test_spreadsheet_read_xlsx_returns_values_and_formula():
    r = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("book.xlsx", _xlsx_bytes(), XLSX_MIME),
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["format"] == "xlsx"
    assert body["active_sheet"] == 0
    assert len(body["sheets"]) == 1

    sheet = body["sheets"][0]
    assert sheet["name"] == "Data"
    assert sheet["rows"][0] == ["Name", "Score"]
    assert sheet["rows"][1] == ["Ada", 10]
    assert sheet["rows"][2] == ["Bo", 20]
    # Formula cells come back as the formula string, not the computed value.
    assert sheet["rows"][3][1] == "=SUM(B2:B3)"


def test_spreadsheet_read_csv_returns_single_sheet():
    csv_data = b"name,score\nAda,10\nBo,20\n"
    r = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("data.csv", csv_data, "text/csv"),
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["format"] == "csv"
    assert len(body["sheets"]) == 1
    sheet = body["sheets"][0]
    assert sheet["name"] == "Sheet1"
    assert sheet["rows"] == [["name", "score"], ["Ada", "10"], ["Bo", "20"]]


def test_spreadsheet_read_xls_round_trip():
    r = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("legacy.xls", _xls_bytes(), XLS_MIME),
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["format"] == "xls"
    sheet = body["sheets"][0]
    assert sheet["name"] == "Legacy"
    assert sheet["rows"] == [["Name", "Score"], ["Cy", 5], ["Di", 7]]


def test_spreadsheet_read_unsupported_extension_rejected():
    r = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("notes.txt", b"hello", "text/plain"),
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


# --------------------------------------------------------------------------- #
# Spreadsheet write
# --------------------------------------------------------------------------- #


def test_spreadsheet_write_xlsx_round_trip():
    payload = {
        "format": "xlsx",
        "filename": "edited.xlsx",
        "sheets": [
            {
                "name": "Sheet1",
                "rows": [["Name", "Score"], ["Ada", 10], ["Bo", 20], [None, "=SUM(B2:B3)"]],
            }
        ],
    }
    r = client.post("/api/v1/office/spreadsheet/write", json=payload)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == XLSX_MIME
    assert 'filename="edited.xlsx"' in r.headers["content-disposition"]

    # The produced workbook re-reads with the same values and formula.
    workbook = openpyxl.load_workbook(io.BytesIO(r.content), data_only=False)
    sheet = workbook["Sheet1"]
    assert sheet["A1"].value == "Name"
    assert sheet["B2"].value == 10
    assert sheet["A3"].value == "Bo"
    assert sheet["B4"].value == "=SUM(B2:B3)"

    # And through the read endpoint as well.
    rr = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("edited.xlsx", r.content, XLSX_MIME),
    )
    assert rr.status_code == 200, rr.text
    rows = rr.json()["sheets"][0]["rows"]
    assert rows[0] == ["Name", "Score"]
    assert rows[3][1] == "=SUM(B2:B3)"


def test_spreadsheet_write_csv_uses_first_sheet():
    payload = {
        "format": "csv",
        "sheets": [
            {"name": "Sheet1", "rows": [["a", "b"], [1, 2]]},
            {"name": "Ignored", "rows": [["x"]]},
        ],
    }
    r = client.post("/api/v1/office/spreadsheet/write", json=payload)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"].startswith("text/csv")
    assert 'filename="spreadsheet.csv"' in r.headers["content-disposition"]
    assert r.content.decode("utf-8") == "a,b\r\n1,2\r\n"


def test_spreadsheet_write_xls_round_trip():
    payload = {
        "format": "xls",
        "sheets": [{"name": "Sheet1", "rows": [["Name", "Score"], ["Ada", 10]]}],
    }
    r = client.post("/api/v1/office/spreadsheet/write", json=payload)
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == XLS_MIME

    rr = client.post(
        "/api/v1/office/spreadsheet/read",
        files=_files("spreadsheet.xls", r.content, XLS_MIME),
    )
    assert rr.status_code == 200, rr.text
    assert rr.json()["sheets"][0]["rows"] == [["Name", "Score"], ["Ada", 10]]


def test_spreadsheet_write_without_sheets_rejected():
    r = client.post(
        "/api/v1/office/spreadsheet/write",
        json={"format": "xlsx", "sheets": []},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_spreadsheet_write_missing_sheets_rejected():
    r = client.post("/api/v1/office/spreadsheet/write", json={"format": "xlsx"})
    assert 400 <= r.status_code < 500


def test_spreadsheet_write_unsupported_format_rejected():
    r = client.post(
        "/api/v1/office/spreadsheet/write",
        json={"format": "ods", "sheets": [{"name": "S", "rows": []}]},
    )
    assert 400 <= r.status_code < 500


# --------------------------------------------------------------------------- #
# Document read
# --------------------------------------------------------------------------- #


def test_document_read_docx_returns_html_and_text():
    r = client.post(
        "/api/v1/office/document/read",
        files=_files("report.docx", _docx_bytes(), DOCX_MIME),
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["format"] == "docx"
    assert "Quarterly Report" in body["html"]
    assert "Hello FormFit world" in body["html"]
    assert "Hello FormFit world" in body["text"]
    assert body["words"] > 0


def test_document_read_legacy_doc_rejected():
    r = client.post(
        "/api/v1/office/document/read",
        files=_files("old.doc", b"\xd0\xcf\x11\xe0legacy", "application/msword"),
    )
    assert r.status_code == 400
    error = r.json()["error"]
    assert error["code"] == "validation_error"
    assert "docx" in error["message"].lower()


def test_document_read_unsupported_type_rejected():
    r = client.post(
        "/api/v1/office/document/read",
        files=_files("notes.txt", b"hello", "text/plain"),
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


# --------------------------------------------------------------------------- #
# Document write
# --------------------------------------------------------------------------- #


def test_document_write_docx_re_reads():
    html = "<h1>Title</h1><p>Hello from the editor</p>"
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "docx", "html": html, "filename": "edited.docx"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == DOCX_MIME
    assert 'filename="edited.docx"' in r.headers["content-disposition"]

    rr = client.post(
        "/api/v1/office/document/read",
        files=_files("edited.docx", r.content, DOCX_MIME),
    )
    assert rr.status_code == 200, rr.text
    assert "Hello from the editor" in rr.json()["text"]


def test_document_write_html_wraps_document():
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "html", "html": "<p>Hello editor</p>"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"].startswith("text/html")
    body = r.content.decode("utf-8")
    assert "<html" in body.lower()
    assert "Hello editor" in body


def test_document_write_txt_strips_tags():
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "txt", "html": "<h1>Title</h1><p>Hello editor</p>"},
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"].startswith("text/plain")
    body = r.content.decode("utf-8")
    assert "Hello editor" in body
    assert "<p>" not in body


def test_document_write_blank_html_still_produces_docx():
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "docx", "html": ""},
    )
    assert r.status_code == 200, r.text
    assert r.content[:2] == b"PK"


def test_document_write_unsupported_format_rejected():
    r = client.post(
        "/api/v1/office/document/write",
        json={"format": "rtf", "html": "<p>x</p>"},
    )
    assert 400 <= r.status_code < 500
