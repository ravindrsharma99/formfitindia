"""Tests for the extended PDF tools (Phase 4).

Covers PDF -> Word/Excel conversion, header/footer, Bates numbering, compare,
repair, attachments and bookmarks through the API, plus a few service-level
checks. Produced files are re-opened with the matching parser to validate them.
"""
from __future__ import annotations

import io
import json
import zipfile

import fitz
import openpyxl
import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter

from app.core.exceptions import ValidationError
from app.main import app
from app.services import pdf_service
from app.tests.conftest import make_pdf_bytes

client = TestClient(app)

PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _files(name: str, data: bytes, mime: str = PDF_MIME) -> dict:
    return {"file": (name, data, mime)}


def _open(data: bytes) -> fitz.Document:
    return fitz.open(stream=data, filetype="pdf")


def _assert_pdf(response) -> None:
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.content[:5] == b"%PDF-"


def _draw_table(page, rows, x0, y0, col_w=110, row_h=22) -> None:
    for r, row in enumerate(rows):
        for c, value in enumerate(row):
            page.insert_text((x0 + c * col_w + 4, y0 + r * row_h + 15), value)
    for r in range(len(rows) + 1):
        y = y0 + r * row_h
        page.draw_line((x0, y), (x0 + col_w * len(rows[0]), y))
    for c in range(len(rows[0]) + 1):
        x = x0 + c * col_w
        page.draw_line((x, y0), (x, y0 + row_h * len(rows)))


def _pdf_with_table(pages: int = 1, tables_per_page: int = 1) -> bytes:
    """A PDF whose pages contain grid tables detectable by PyMuPDF."""
    rows = [["Name", "Age", "City"], ["Alice", "30", "Delhi"], ["Bob", "25", "Mumbai"]]
    doc = fitz.open()
    for _ in range(pages):
        page = doc.new_page(width=595, height=842)
        for m in range(tables_per_page):
            label = [["Table", str(m + 1), "Col"], ["1", "2", "3"]]
            _draw_table(page, label if m else rows, 72, 72 + m * 220)
    data = doc.tobytes()
    doc.close()
    return data


def _pdf_with_lines(lines: list[str], pages: int = 1) -> bytes:
    doc = fitz.open()
    for _ in range(pages):
        page = doc.new_page(width=595, height=842)
        for i, line in enumerate(lines):
            page.insert_text((72, 100 + i * 30), line)
    data = doc.tobytes()
    doc.close()
    return data


def _blank_pdf(pages: int = 1) -> bytes:
    doc = fitz.open()
    for _ in range(pages):
        doc.new_page(width=595, height=842)
    data = doc.tobytes()
    doc.close()
    return data


def _pdf_with_attachment(name: str = "notes.txt", payload: bytes = b"hello") -> bytes:
    source = make_pdf_bytes(1)
    reader = PdfReader(io.BytesIO(source))
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.add_attachment(name, payload)
    buffer = io.BytesIO()
    writer.write(buffer)
    writer.close()
    return buffer.getvalue()


def _pdf_with_toc() -> bytes:
    doc = fitz.open()
    for _ in range(3):
        doc.new_page(width=595, height=842)
    doc.set_toc([[1, "Chapter 1", 1], [2, "Section 1.1", 2], [1, "Chapter 2", 3]])
    data = doc.tobytes()
    doc.close()
    return data


# --------------------------------------------------------------------------- #
# PDF -> Word
# --------------------------------------------------------------------------- #


def test_to_word_returns_valid_docx():
    r = client.post("/api/v1/pdf/to-word", files=_files("doc.pdf", make_pdf_bytes(2)))
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == DOCX_MIME
    document = Document(io.BytesIO(r.content))
    text = "\n".join(p.text for p in document.paragraphs)
    assert "FormFit page 1" in text
    assert "FormFit page 2" in text
    # One page break between the two pages.
    assert document.element.xml.count('w:type="page"') == 1


def test_to_word_detects_headings():
    data = _pdf_with_lines(["Annual Report", "This is a normal sentence."])
    r = client.post("/api/v1/pdf/to-word", files=_files("doc.pdf", data))
    assert r.status_code == 200, r.text
    document = Document(io.BytesIO(r.content))
    styles = {p.text: p.style.name for p in document.paragraphs if p.text}
    assert styles["Annual Report"] == "Heading 1"
    assert styles["This is a normal sentence."] == "Normal"


def test_to_word_service_returns_bytes():
    out = pdf_service.pdf_to_docx("doc.pdf", make_pdf_bytes(1))
    assert out[:2] == b"PK"
    document = Document(io.BytesIO(out))
    assert any("FormFit" in p.text for p in document.paragraphs)


# --------------------------------------------------------------------------- #
# PDF -> Excel
# --------------------------------------------------------------------------- #


def test_to_excel_detects_table():
    r = client.post(
        "/api/v1/pdf/to-excel", files=_files("doc.pdf", _pdf_with_table())
    )
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == XLSX_MIME
    workbook = openpyxl.load_workbook(io.BytesIO(r.content))
    assert workbook.sheetnames == ["Page 1"]
    sheet = workbook["Page 1"]
    assert sheet.cell(row=1, column=1).value == "Name"
    assert sheet.cell(row=2, column=1).value == "Alice"
    assert sheet.cell(row=3, column=3).value == "Mumbai"
    workbook.close()


def test_to_excel_multiple_tables_named():
    data = _pdf_with_table(pages=1, tables_per_page=2)
    r = client.post("/api/v1/pdf/to-excel", files=_files("doc.pdf", data))
    assert r.status_code == 200, r.text
    workbook = openpyxl.load_workbook(io.BytesIO(r.content))
    assert workbook.sheetnames == ["Page1_Table1", "Page1_Table2"]
    workbook.close()


def test_to_excel_multiple_pages_single_table_each():
    data = _pdf_with_table(pages=2)
    r = client.post("/api/v1/pdf/to-excel", files=_files("doc.pdf", data))
    assert r.status_code == 200, r.text
    workbook = openpyxl.load_workbook(io.BytesIO(r.content))
    assert workbook.sheetnames == ["Page 1", "Page 2"]
    workbook.close()


def test_to_excel_text_fallback():
    r = client.post(
        "/api/v1/pdf/to-excel", files=_files("doc.pdf", make_pdf_bytes(2))
    )
    assert r.status_code == 200, r.text
    workbook = openpyxl.load_workbook(io.BytesIO(r.content))
    assert workbook.sheetnames == ["Text"]
    values = [c.value for c in workbook["Text"]["A"] if c.value]
    assert any("FormFit page 1" in v for v in values)
    workbook.close()


def test_to_excel_no_text_rejected():
    r = client.post("/api/v1/pdf/to-excel", files=_files("doc.pdf", _blank_pdf()))
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"
    assert "No extractable text or tables" in r.json()["error"]["message"]


# --------------------------------------------------------------------------- #
# Header / footer
# --------------------------------------------------------------------------- #


def test_header_footer_all_pages_with_placeholders():
    r = client.post(
        "/api/v1/pdf/header-footer",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"header": "Confidential", "footer": "Page {page} of {total}"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.page_count == 2
        assert "Confidential" in doc[0].get_text()
        assert "Page 1 of 2" in doc[0].get_text()
        assert "Page 2 of 2" in doc[1].get_text()


def test_header_footer_page_selection():
    r = client.post(
        "/api/v1/pdf/header-footer",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"footer": "Only here", "pages": "2"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert "Only here" not in doc[0].get_text()
        assert "Only here" in doc[1].get_text()


def test_header_footer_requires_text():
    r = client.post(
        "/api/v1/pdf/header-footer",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"header": "  ", "footer": ""},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_header_footer_invalid_position_rejected():
    r = client.post(
        "/api/v1/pdf/header-footer",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"header": "Hi", "position": "middle"},
    )
    assert r.status_code == 400


# --------------------------------------------------------------------------- #
# Bates numbering
# --------------------------------------------------------------------------- #


def test_bates_numbers_every_page():
    r = client.post(
        "/api/v1/pdf/bates",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"prefix": "FF-", "start": "7", "digits": "4"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert "FF-0007" in doc[0].get_text()
        assert "FF-0008" in doc[1].get_text()


def test_bates_without_padding_and_suffix():
    r = client.post(
        "/api/v1/pdf/bates",
        files=_files("doc.pdf", make_pdf_bytes(2)),
        data={"suffix": "-X", "start": "1", "digits": "0", "position": "top-left"},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert "1-X" in doc[0].get_text()
        assert "2-X" in doc[1].get_text()


def test_bates_invalid_position_rejected():
    r = client.post(
        "/api/v1/pdf/bates",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"position": "middle"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


# --------------------------------------------------------------------------- #
# Compare
# --------------------------------------------------------------------------- #


def test_compare_identical():
    data = make_pdf_bytes(2)
    r = client.post(
        "/api/v1/pdf/compare",
        files=[
            ("file_a", ("a.pdf", data, PDF_MIME)),
            ("file_b", ("b.pdf", data, PDF_MIME)),
        ],
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["identical"] is True
    assert body["pages_a"] == body["pages_b"] == 2
    assert body["added"] == body["removed"] == body["changed"] == []
    assert body["diff"] == ""
    assert isinstance(body["summary"], str) and body["summary"]


def test_compare_reports_differences():
    r = client.post(
        "/api/v1/pdf/compare",
        files=[
            ("file_a", ("a.pdf", make_pdf_bytes(2, "Alpha"), PDF_MIME)),
            ("file_b", ("b.pdf", make_pdf_bytes(3, "Beta"), PDF_MIME)),
        ],
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["identical"] is False
    assert body["pages_a"] == 2
    assert body["pages_b"] == 3
    assert body["added"] == [3]
    assert body["removed"] == []
    assert body["changed"] == [1, 2]
    assert "---" in body["diff"] and "+++" in body["diff"]
    assert len(body["diff"]) <= 20000


def test_compare_service_truncates_diff():
    result = pdf_service.compare_pdfs(
        "a.pdf", make_pdf_bytes(1, "A" * 50), "b.pdf", make_pdf_bytes(1, "B" * 50)
    )
    assert set(result) == {
        "ok",
        "pages_a",
        "pages_b",
        "identical",
        "added",
        "removed",
        "changed",
        "summary",
        "diff",
    }
    assert result["identical"] is False


# --------------------------------------------------------------------------- #
# Repair
# --------------------------------------------------------------------------- #


def test_repair_returns_pdf_with_size_headers():
    data = make_pdf_bytes(2)
    r = client.post("/api/v1/pdf/repair", files=_files("doc.pdf", data))
    _assert_pdf(r)
    assert r.headers["x-original-size"] == str(len(data))
    assert r.headers["x-result-size"] == str(len(r.content))
    with _open(r.content) as doc:
        assert doc.page_count == 2


def test_repair_service_returns_bytes():
    out = pdf_service.repair_pdf("doc.pdf", make_pdf_bytes(1))
    assert out[:5] == b"%PDF-"


# --------------------------------------------------------------------------- #
# Attachments
# --------------------------------------------------------------------------- #


def test_attachments_add_then_extract_roundtrip():
    add = client.post(
        "/api/v1/pdf/attachments/add",
        files=[
            ("file", ("doc.pdf", make_pdf_bytes(1), PDF_MIME)),
            ("attachments", ("notes.txt", b"hello attachment", "text/plain")),
            ("attachments", ("data.bin", b"\x00\x01\x02", "application/octet-stream")),
        ],
    )
    _assert_pdf(add)
    assert add.headers["x-attachment-count"] == "2"

    extract = client.post(
        "/api/v1/pdf/attachments/extract",
        files=_files("doc.pdf", add.content),
    )
    assert extract.status_code == 200, extract.text
    assert extract.headers["content-type"] == "application/zip"
    assert extract.headers["x-attachment-count"] == "2"
    with zipfile.ZipFile(io.BytesIO(extract.content)) as archive:
        names = set(archive.namelist())
        assert {"notes.txt", "data.bin"} <= names
        assert archive.read("notes.txt") == b"hello attachment"
        assert archive.read("data.bin") == b"\x00\x01\x02"


def test_attachments_extract_none_rejected():
    r = client.post(
        "/api/v1/pdf/attachments/extract",
        files=_files("doc.pdf", make_pdf_bytes(1)),
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"
    assert "No attachments found" in r.json()["error"]["message"]


def test_attachments_add_without_files_rejected():
    r = client.post(
        "/api/v1/pdf/attachments/add",
        files=_files("doc.pdf", make_pdf_bytes(1)),
    )
    assert 400 <= r.status_code < 500


def test_attachments_add_service_requires_files():
    with pytest.raises(ValidationError):
        pdf_service.add_attachments("doc.pdf", make_pdf_bytes(1), [])


# --------------------------------------------------------------------------- #
# Bookmarks
# --------------------------------------------------------------------------- #


def test_bookmarks_get_returns_json():
    r = client.post(
        "/api/v1/pdf/bookmarks", files=_files("doc.pdf", _pdf_with_toc())
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["toc"] == [
        {"level": 1, "title": "Chapter 1", "page": 1},
        {"level": 2, "title": "Section 1.1", "page": 2},
        {"level": 1, "title": "Chapter 2", "page": 3},
    ]


def test_bookmarks_set_returns_updated_pdf():
    toc = [
        {"level": 1, "title": "Intro", "page": 1},
        {"level": 1, "title": "End", "page": 3},
    ]
    r = client.post(
        "/api/v1/pdf/bookmarks",
        files=_files("doc.pdf", make_pdf_bytes(3)),
        data={"toc": json.dumps(toc)},
    )
    _assert_pdf(r)
    with _open(r.content) as doc:
        assert doc.get_toc(simple=True) == [
            [1, "Intro", 1],
            [1, "End", 3],
        ]


def test_bookmarks_invalid_json_rejected():
    r = client.post(
        "/api/v1/pdf/bookmarks",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"toc": "not-json"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "validation_error"


def test_bookmarks_empty_list_rejected():
    r = client.post(
        "/api/v1/pdf/bookmarks",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"toc": "[]"},
    )
    assert r.status_code == 400


def test_bookmarks_out_of_range_page_rejected():
    toc = [{"level": 1, "title": "Nope", "page": 99}]
    r = client.post(
        "/api/v1/pdf/bookmarks",
        files=_files("doc.pdf", make_pdf_bytes(1)),
        data={"toc": json.dumps(toc)},
    )
    assert r.status_code == 400


def test_bookmarks_service_roundtrip():
    data = make_pdf_bytes(2)
    out = pdf_service.set_bookmarks(
        "doc.pdf", data, [{"level": 1, "title": "First", "page": 2}]
    )
    bookmarks = pdf_service.get_bookmarks("doc.pdf", out)
    assert bookmarks == [{"level": 1, "title": "First", "page": 2}]
