"""Office endpoints: spreadsheet and Word document editing.

The client parses a file once via the ``read`` endpoints, edits the plain data
in the browser, then POSTs it back to the matching ``write`` endpoint to be
re-serialized and downloaded.
"""
from __future__ import annotations

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import Response

from app.schemas.office import (
    DocumentReadResult,
    DocumentWriteRequest,
    SpreadsheetReadResult,
    SpreadsheetWriteRequest,
)
from app.services import office_service
from app.utils.uploads import read_upload

router = APIRouter(prefix="/office", tags=["office"])

SPREADSHEET_MEDIA_TYPES = {
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "xls": "application/vnd.ms-excel",
    "csv": "text/csv",
    "pdf": "application/pdf",
    "json": "application/json",
}

SPREADSHEET_DEFAULT_NAMES = {
    "xlsx": "spreadsheet.xlsx",
    "xls": "spreadsheet.xls",
    "csv": "spreadsheet.csv",
    "pdf": "spreadsheet.pdf",
    "json": "spreadsheet.json",
}

DOCUMENT_MEDIA_TYPES = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "html": "text/html",
    "txt": "text/plain",
    "pdf": "application/pdf",
    "markdown": "text/markdown",
}

DOCUMENT_DEFAULT_NAMES = {
    "docx": "document.docx",
    "html": "document.html",
    "txt": "document.txt",
    "pdf": "document.pdf",
    "markdown": "document.md",
}


def _file_response(data: bytes, filename: str, media_type: str) -> Response:
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    return Response(content=data, media_type=media_type, headers=headers)


@router.post("/spreadsheet/read", response_model=SpreadsheetReadResult)
async def read_spreadsheet(file: UploadFile = File(...)) -> SpreadsheetReadResult:
    """Parse an uploaded XLSX/XLS/CSV into editable sheet data."""
    data = await read_upload(file)
    result = office_service.read_spreadsheet(file.filename or "file.xlsx", data)
    return SpreadsheetReadResult(**result)


@router.post("/spreadsheet/write")
async def write_spreadsheet(payload: SpreadsheetWriteRequest) -> Response:
    """Re-serialize edited sheet data and return it as a download."""
    sheets = [sheet.model_dump() for sheet in payload.sheets]
    data = office_service.write_spreadsheet(payload.format, sheets)
    filename = (payload.filename or "").strip() or SPREADSHEET_DEFAULT_NAMES[payload.format]
    return _file_response(
        data, filename, SPREADSHEET_MEDIA_TYPES[payload.format]
    )


@router.post("/document/read", response_model=DocumentReadResult)
async def read_document(file: UploadFile = File(...)) -> DocumentReadResult:
    """Parse an uploaded .docx into HTML plus plain text."""
    data = await read_upload(file)
    result = office_service.read_document(file.filename or "file.docx", data)
    return DocumentReadResult(**result)


@router.post("/document/write")
async def write_document(payload: DocumentWriteRequest) -> Response:
    """Re-serialize edited HTML and return it as a download."""
    data = office_service.write_document(payload.format, payload.html)
    filename = (payload.filename or "").strip() or DOCUMENT_DEFAULT_NAMES[payload.format]
    return _file_response(data, filename, DOCUMENT_MEDIA_TYPES[payload.format])
