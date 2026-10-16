"""Spreadsheet and Word document helpers.

The browser parses a file once on open (via the ``read`` endpoints), lets the
user edit the plain data in the page, then POSTs the edited data back so it can
be re-serialized (via the ``write`` endpoints). Everything is handled in memory.

Supported formats:
  * Spreadsheets: ``.xlsx`` / ``.xlsm`` (openpyxl), ``.xls`` (xlrd/xlwt) and
    ``.csv``. Saving can also emit ``.pdf`` (reportlab) and ``.json``.
  * Documents: ``.docx`` (mammoth/python-docx, htmldocx) only. Legacy ``.doc``
    is intentionally not supported. Saving can also emit ``.pdf`` (reportlab)
    and ``.md`` (Markdown).
"""
from __future__ import annotations

import csv
import datetime as _dt
import io
import json
import re
from typing import Any

from app.core.exceptions import ProcessingError, ValidationError

MAX_ROWS = 5000
MAX_COLS = 200
MAX_SHEETS = 50

# xlwt (the .xls writer) is limited to the classic BIFF8 grid.
XLS_MAX_ROWS = 65536
XLS_MAX_COLS = 256

SPREADSHEET_EXTS = {".xlsx", ".xlsm", ".xls", ".csv"}
DOCUMENT_EXTS = {".docx"}

_XLS_DOC_MESSAGE = (
    "Legacy .doc files can't be edited here. Open it in Word and save as "
    ".docx first."
)
_XLSM_DOC_MESSAGE = (
    "Macro-enabled .docm files aren't supported. Open it in Word and save as "
    ".docx first."
)
_UNSUPPORTED_DOC_MESSAGE = "Unsupported document type. Upload a .docx file."


def _extension(filename: str) -> str:
    name = (filename or "").strip()
    dot = name.rfind(".")
    return name[dot:].lower() if dot != -1 else ""


def spreadsheet_format(filename: str) -> str:
    """Return ``"xlsx"``, ``"xls"`` or ``"csv"`` for a spreadsheet filename."""
    ext = _extension(filename)
    if ext not in SPREADSHEET_EXTS:
        raise ValidationError(
            "Unsupported spreadsheet type. Upload a .xlsx, .xls or .csv file."
        )
    if ext == ".csv":
        return "csv"
    if ext == ".xls":
        return "xls"
    # .xlsx and .xlsm share the openpyxl code path.
    return "xlsx"


def document_format(filename: str) -> str:
    """Return ``"docx"`` for a Word document filename."""
    ext = _extension(filename)
    if ext == ".doc":
        raise ValidationError(_XLS_DOC_MESSAGE)
    if ext == ".docm":
        raise ValidationError(_XLSM_DOC_MESSAGE)
    if ext != ".docx":
        raise ValidationError(_UNSUPPORTED_DOC_MESSAGE)
    return "docx"


# --------------------------------------------------------------------------- #
# Value helpers
# --------------------------------------------------------------------------- #


def _is_empty(value: Any) -> bool:
    return value is None or value == ""


def _clean_value(value: Any) -> Any:
    """Normalize a cell value into a JSON-friendly type."""
    if isinstance(value, (_dt.datetime, _dt.date, _dt.time)):
        return value.isoformat()
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    return str(value)


def _trim_grid(rows: list[list[Any]]) -> list[list[Any]]:
    """Drop trailing all-empty rows and columns, keeping at least a 1x1 grid."""
    while rows and all(_is_empty(v) for v in rows[-1]):
        rows.pop()

    width = 0
    for row in rows:
        for index, value in enumerate(row):
            if not _is_empty(value):
                width = max(width, index + 1)
    for row in rows:
        del row[width:]

    if not rows:
        return [[None]]
    if not rows[0]:
        return [[None]]
    return rows


# --------------------------------------------------------------------------- #
# Reading spreadsheets
# --------------------------------------------------------------------------- #


_DEFAULT_FONT_SIZE = 11.0

# The schema uses "middle" for vertical centring; openpyxl calls it "center".
_VALIGN_FROM_OPENPYXL = {"top": "top", "center": "middle", "bottom": "bottom"}
_VALIGN_TO_OPENPYXL = {"top": "top", "middle": "center", "bottom": "bottom"}


def _colour_to_hex(colour: Any) -> str | None:
    """Convert an openpyxl ARGB colour to ``"#rrggbb"``.

    Theme and indexed colours can't be resolved to a literal hex value without
    the workbook palette, so those return ``None`` and are skipped.
    """
    if colour is None:
        return None
    if getattr(colour, "type", None) != "rgb":
        return None
    rgb = getattr(colour, "rgb", None)
    if not isinstance(rgb, str):
        return None
    value = rgb.strip()
    if len(value) == 8:  # "AARRGGBB" -> drop the alpha channel.
        value = value[2:]
    if len(value) != 6 or not re.fullmatch(r"[0-9a-fA-F]{6}", value):
        return None
    return "#" + value.lower()


def _hex_to_argb(value: Any) -> str | None:
    """Convert ``"#rrggbb"`` (or ``"rrggbb"``) to openpyxl's ``"FFrrggbb"``."""
    if not isinstance(value, str):
        return None
    cleaned = value.strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(ch * 2 for ch in cleaned)
    if len(cleaned) != 6 or not re.fullmatch(r"[0-9a-fA-F]{6}", cleaned):
        return None
    return "FF" + cleaned.upper()


def _xlsx_cell_style(cell: Any) -> dict[str, Any] | None:
    """Return the non-default formatting for a cell, or ``None`` if plain."""
    style: dict[str, Any] = {}
    font = getattr(cell, "font", None)
    if font is not None:
        if getattr(font, "bold", None):
            style["bold"] = True
        if getattr(font, "italic", None):
            style["italic"] = True
        if getattr(font, "underline", None):
            style["underline"] = True
        size = getattr(font, "size", None)
        if size is not None:
            try:
                if abs(float(size) - _DEFAULT_FONT_SIZE) > 1e-9:
                    style["font_size"] = float(size)
            except (TypeError, ValueError):
                pass
        colour = _colour_to_hex(getattr(font, "color", None))
        if colour:
            style["color"] = colour

    fill = getattr(cell, "fill", None)
    if fill is not None and getattr(fill, "fill_type", None) == "solid":
        colour = _colour_to_hex(getattr(fill, "fgColor", None))
        if colour:
            style["fill"] = colour

    alignment = getattr(cell, "alignment", None)
    if alignment is not None:
        horizontal = getattr(alignment, "horizontal", None)
        if horizontal in ("left", "center", "right"):
            style["align"] = horizontal
        vertical = getattr(alignment, "vertical", None)
        if vertical in _VALIGN_FROM_OPENPYXL:
            style["valign"] = _VALIGN_FROM_OPENPYXL[vertical]

    number_format = getattr(cell, "number_format", None)
    if number_format and number_format != "General":
        style["number_format"] = number_format

    return style or None


def _xlsx_col_widths(worksheet: Any) -> list[float | None] | None:
    from openpyxl.utils import column_index_from_string

    widths: list[float | None] = []
    for letter, dimension in worksheet.column_dimensions.items():
        if dimension is None or dimension.width is None:
            continue
        try:
            first = int(getattr(dimension, "min", None) or 0)
            last = int(getattr(dimension, "max", None) or 0)
            if first <= 0 or last <= 0:
                index = column_index_from_string(letter)
                first = last = index
        except Exception:  # noqa: BLE001
            continue
        try:
            width = float(dimension.width)
        except (TypeError, ValueError):
            continue
        for column in range(first, last + 1):
            idx = column - 1
            if idx < 0:
                continue
            while len(widths) <= idx:
                widths.append(None)
            widths[idx] = width
    if not any(width is not None for width in widths):
        return None
    return widths


def _xlsx_freeze(worksheet: Any) -> tuple[int, int] | None:
    from openpyxl.utils import coordinate_to_tuple

    panes = getattr(worksheet, "freeze_panes", None)
    if not panes:
        return None
    try:
        row, column = coordinate_to_tuple(panes)
    except Exception:  # noqa: BLE001
        return None
    return max(0, row - 1), max(0, column - 1)


def _read_xlsx(data: bytes) -> tuple[list[dict[str, Any]], bool]:
    import openpyxl

    try:
        # Read in normal (not read-only) mode: read-only worksheets don't
        # expose column dimensions or freeze panes, which we need for styles.
        workbook = openpyxl.load_workbook(
            io.BytesIO(data), data_only=False, read_only=False
        )
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError(
            "Couldn't read this spreadsheet. The file may be corrupted."
        ) from exc

    sheets: list[dict[str, Any]] = []
    truncated = False
    try:
        for index, worksheet in enumerate(workbook.worksheets):
            if index >= MAX_SHEETS:
                truncated = True
                break
            used_columns = int(getattr(worksheet, "max_column", 0) or 0)
            if used_columns > MAX_COLS:
                truncated = True
            column_limit = max(1, min(used_columns, MAX_COLS))
            rows: list[list[Any]] = []
            styles: dict[str, dict[str, Any]] = {}
            for r_index, row in enumerate(worksheet.iter_rows(max_col=column_limit)):
                if len(rows) >= MAX_ROWS:
                    truncated = True
                    break
                values: list[Any] = []
                for c_index, cell in enumerate(row):
                    values.append(_clean_value(cell.value))
                    cell_style = _xlsx_cell_style(cell)
                    if cell_style:
                        styles[f"{r_index},{c_index}"] = cell_style
                rows.append(values)

            sheet: dict[str, Any] = {
                "name": worksheet.title,
                "rows": _trim_grid(rows),
            }
            if styles:
                sheet["styles"] = styles
            col_widths = _xlsx_col_widths(worksheet)
            if col_widths:
                sheet["col_widths"] = col_widths
            freeze = _xlsx_freeze(worksheet)
            if freeze is not None:
                sheet["frozen_rows"], sheet["frozen_cols"] = freeze
            sheets.append(sheet)
    finally:
        try:
            workbook.close()
        except Exception:  # noqa: BLE001
            pass

    if not sheets:
        sheets = [{"name": "Sheet1", "rows": [[None]]}]
    return sheets, truncated


def _read_xls(data: bytes) -> tuple[list[dict[str, Any]], bool]:
    import xlrd

    try:
        book = xlrd.open_workbook(file_contents=data)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError(
            "Couldn't read this .xls file. The file may be corrupted."
        ) from exc

    sheets: list[dict[str, Any]] = []
    truncated = False
    for index in range(book.nsheets):
        if index >= MAX_SHEETS:
            truncated = True
            break
        sheet = book.sheet_by_index(index)
        row_count = sheet.nrows
        col_count = sheet.ncols
        if row_count > MAX_ROWS:
            row_count = MAX_ROWS
            truncated = True
        if col_count > MAX_COLS:
            col_count = MAX_COLS
            truncated = True
        rows: list[list[Any]] = []
        for r in range(row_count):
            row: list[Any] = []
            for c in range(col_count):
                row.append(_xls_cell_value(sheet, r, c, book.datemode))
            rows.append(row)
        sheets.append({"name": sheet.name, "rows": _trim_grid(rows)})

    if not sheets:
        sheets = [{"name": "Sheet1", "rows": [[None]]}]
    return sheets, truncated


def _xls_cell_value(sheet: Any, r: int, c: int, datemode: int) -> Any:
    import xlrd

    cell = sheet.cell(r, c)
    ctype = cell.ctype
    if ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK):
        return None
    if ctype == xlrd.XL_CELL_TEXT:
        return cell.value
    if ctype == xlrd.XL_CELL_BOOLEAN:
        return bool(cell.value)
    if ctype == xlrd.XL_CELL_DATE:
        try:
            return xlrd.xldate_as_datetime(cell.value, datemode).isoformat()
        except Exception:  # noqa: BLE001
            return cell.value
    if ctype == xlrd.XL_CELL_ERROR:
        return None
    # Numeric cells.
    value = cell.value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def _read_csv(data: bytes) -> tuple[list[dict[str, Any]], bool]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")

    reader = csv.reader(io.StringIO(text))
    rows: list[list[Any]] = []
    truncated = False
    for row in reader:
        if len(rows) >= MAX_ROWS:
            truncated = True
            break
        if len(row) > MAX_COLS:
            truncated = True
            row = row[:MAX_COLS]
        rows.append(list(row))

    rows = _trim_grid(rows)
    return [{"name": "Sheet1", "rows": rows}], truncated


def read_spreadsheet(filename: str, data: bytes) -> dict[str, Any]:
    """Parse a spreadsheet into plain sheet data for browser-side editing."""
    fmt = spreadsheet_format(filename)
    if fmt == "xlsx":
        sheets, truncated = _read_xlsx(data)
    elif fmt == "xls":
        sheets, truncated = _read_xls(data)
    else:
        sheets, truncated = _read_csv(data)

    return {
        "ok": True,
        "filename": filename,
        "format": fmt,
        "sheets": sheets,
        "active_sheet": 0,
        "truncated": truncated,
    }


# --------------------------------------------------------------------------- #
# Writing spreadsheets
# --------------------------------------------------------------------------- #


def _coerce_sheets(sheets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not sheets:
        raise ValidationError("Provide at least one sheet to save.")
    normalized: list[dict[str, Any]] = []
    for index, sheet in enumerate(sheets):
        if not isinstance(sheet, dict):
            raise ValidationError(f"Sheet {index + 1} must be an object.")
        name = sheet.get("name")
        rows = sheet.get("rows", [])
        if not isinstance(name, str) or not name.strip():
            raise ValidationError("Every sheet needs a name.")
        if not isinstance(rows, list) or any(not isinstance(r, list) for r in rows):
            raise ValidationError(f"Rows for sheet '{name}' must be a list of lists.")
        entry: dict[str, Any] = {"name": name.strip(), "rows": rows}
        # Optional formatting is passed straight through to the writers; a
        # caller that omits it keeps the previous behaviour exactly.
        for key in ("styles", "col_widths", "frozen_rows", "frozen_cols"):
            value = sheet.get(key)
            if value is not None:
                entry[key] = value
        normalized.append(entry)
    return normalized


def _unique_sheet_name(name: str, used: set[str]) -> str:
    cleaned = re.sub(r"[\[\]:*?/\\]", "", name).strip() or "Sheet"
    cleaned = cleaned[:31]
    candidate = cleaned
    counter = 2
    while candidate.lower() in used:
        suffix = f" ({counter})"
        candidate = cleaned[: 31 - len(suffix)] + suffix
        counter += 1
    used.add(candidate.lower())
    return candidate


def _cell_for_xlsx(value: Any) -> Any:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value
    if isinstance(value, str):
        # A lone "=" is written as text; openpyxl handles "=..." as a formula.
        return value
    return str(value)


def _style_get(style: Any, key: str) -> Any:
    """Read one style field from either a mapping or a pydantic model."""
    if style is None:
        return None
    if isinstance(style, dict):
        return style.get(key)
    return getattr(style, key, None)


def _split_cell_key(key: Any) -> tuple[int, int] | None:
    """Parse a ``"r,c"`` 0-based cell key into ``(row, col)``."""
    try:
        row_text, _, col_text = str(key).partition(",")
        row, col = int(row_text), int(col_text)
    except (TypeError, ValueError):
        return None
    if row < 0 or col < 0:
        return None
    return row, col


def _apply_xlsx_style(cell: Any, style: Any) -> None:
    """Apply a single ``CellStyle`` to an openpyxl cell (best-effort)."""
    from openpyxl.styles import Alignment, Font, PatternFill

    font_kwargs: dict[str, Any] = {}
    if _style_get(style, "bold"):
        font_kwargs["bold"] = True
    if _style_get(style, "italic"):
        font_kwargs["italic"] = True
    if _style_get(style, "underline"):
        font_kwargs["underline"] = "single"
    size = _style_get(style, "font_size")
    if size is not None:
        font_kwargs["size"] = float(size)
    colour = _hex_to_argb(_style_get(style, "color"))
    if colour:
        font_kwargs["color"] = colour
    if font_kwargs:
        cell.font = Font(**font_kwargs)

    fill = _hex_to_argb(_style_get(style, "fill"))
    if fill:
        cell.fill = PatternFill(fill_type="solid", fgColor=fill)

    horizontal = _style_get(style, "align")
    vertical = _style_get(style, "valign")
    if horizontal or vertical:
        cell.alignment = Alignment(
            horizontal=horizontal,
            vertical=_VALIGN_TO_OPENPYXL.get(vertical, vertical),
        )

    number_format = _style_get(style, "number_format")
    if number_format:
        cell.number_format = str(number_format)


def _apply_xlsx_sheet_formatting(worksheet: Any, sheet: dict[str, Any]) -> None:
    from openpyxl.utils import get_column_letter

    styles = sheet.get("styles") or {}
    if isinstance(styles, dict):
        for key, style in styles.items():
            coords = _split_cell_key(key)
            if coords is None:
                continue
            row, col = coords
            try:  # Ignore bad styles per-cell instead of failing the write.
                _apply_xlsx_style(
                    worksheet.cell(row=row + 1, column=col + 1), style
                )
            except Exception:  # noqa: BLE001
                continue

    col_widths = sheet.get("col_widths") or []
    for index, width in enumerate(col_widths):
        if width is None:
            continue
        try:
            worksheet.column_dimensions[get_column_letter(index + 1)].width = float(
                width
            )
        except Exception:  # noqa: BLE001
            continue

    frozen_rows = int(sheet.get("frozen_rows") or 0)
    frozen_cols = int(sheet.get("frozen_cols") or 0)
    if frozen_rows or frozen_cols:
        try:
            worksheet.freeze_panes = (
                f"{get_column_letter(frozen_cols + 1)}{frozen_rows + 1}"
            )
        except Exception:  # noqa: BLE001
            pass


def _write_xlsx(sheets: list[dict[str, Any]]) -> bytes:
    import openpyxl

    workbook = openpyxl.Workbook()
    workbook.remove(workbook.active)
    used: set[str] = set()
    for sheet in sheets:
        worksheet = workbook.create_sheet(_unique_sheet_name(sheet["name"], used))
        for r, row in enumerate(sheet["rows"], start=1):
            for c, value in enumerate(row, start=1):
                cell_value = _cell_for_xlsx(value)
                if cell_value is None:
                    continue
                worksheet.cell(row=r, column=c, value=cell_value)
        try:
            _apply_xlsx_sheet_formatting(worksheet, sheet)
        except Exception:  # noqa: BLE001
            # Formatting is a nice-to-have; never fail the whole export.
            pass

    buffer = io.BytesIO()
    try:
        workbook.save(buffer)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to build the .xlsx file.") from exc
    return buffer.getvalue()


# A small subset of the BIFF8 palette so common hex colours survive a .xls
# round-trip. Anything else is ignored (xlwt has no arbitrary RGB support).
_XLS_COLOUR_INDEX = {
    "#000000": 8,   # black
    "#ffffff": 9,   # white
    "#ff0000": 10,  # red
    "#00ff00": 11,  # bright green
    "#0000ff": 12,  # blue
    "#ffff00": 13,  # yellow
    "#ff00ff": 14,  # magenta
    "#00ffff": 15,  # cyan
    "#800000": 16,  # dark red
    "#008000": 17,  # green
    "#000080": 18,  # navy
    "#808000": 19,  # olive
}


def _xls_colour_index(value: Any) -> int | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip().lower()
    if cleaned and not cleaned.startswith("#"):
        cleaned = "#" + cleaned
    return _XLS_COLOUR_INDEX.get(cleaned)


def _xls_style(style: Any) -> Any:
    """Build an xlwt ``XFStyle`` from a ``CellStyle`` (best-effort)."""
    import xlwt

    xf = xlwt.XFStyle()
    changed = False

    font = xlwt.Font()
    font_changed = False
    if _style_get(style, "bold"):
        font.bold = True
        font_changed = True
    if _style_get(style, "italic"):
        font.italic = True
        font_changed = True
    if _style_get(style, "underline"):
        font.underline = True
        font_changed = True
    size = _style_get(style, "font_size")
    if size is not None:
        try:
            font.height = int(round(float(size) * 20))  # twips
            font_changed = True
        except (TypeError, ValueError):
            pass
    colour = _xls_colour_index(_style_get(style, "color"))
    if colour is not None:
        font.colour_index = colour
        font_changed = True
    if font_changed:
        xf.font = font
        changed = True

    fill = _xls_colour_index(_style_get(style, "fill"))
    if fill is not None:
        pattern = xlwt.Pattern()
        pattern.pattern = xlwt.Pattern.SOLID_PATTERN
        pattern.pattern_fore_colour = fill
        xf.pattern = pattern
        changed = True

    horizontal = _style_get(style, "align")
    vertical = _style_get(style, "valign")
    if horizontal or vertical:
        alignment = xlwt.Alignment()
        if horizontal == "left":
            alignment.horz = xlwt.Alignment.HORZ_LEFT
        elif horizontal == "center":
            alignment.horz = xlwt.Alignment.HORZ_CENTER
        elif horizontal == "right":
            alignment.horz = xlwt.Alignment.HORZ_RIGHT
        if vertical == "top":
            alignment.vert = xlwt.Alignment.VERT_TOP
        elif vertical == "middle":
            alignment.vert = xlwt.Alignment.VERT_CENTER
        elif vertical == "bottom":
            alignment.vert = xlwt.Alignment.VERT_BOTTOM
        xf.alignment = alignment
        changed = True

    return xf if changed else None


def _write_xls(sheets: list[dict[str, Any]]) -> bytes:
    import xlwt

    workbook = xlwt.Workbook()
    for sheet in sheets:
        rows = sheet["rows"]
        if len(rows) > XLS_MAX_ROWS:
            raise ValidationError(
                f"Sheet '{sheet['name']}' has too many rows for .xls "
                f"(max {XLS_MAX_ROWS}). Save as .xlsx instead."
            )
        worksheet = workbook.add_sheet(sheet["name"][:31])
        styles = sheet.get("styles") or {}
        for r, row in enumerate(rows):
            if len(row) > XLS_MAX_COLS:
                raise ValidationError(
                    f"Sheet '{sheet['name']}' has too many columns for .xls "
                    f"(max {XLS_MAX_COLS}). Save as .xlsx instead."
                )
            for c, value in enumerate(row):
                style = None
                if isinstance(styles, dict):
                    style = styles.get(f"{r},{c}")
                try:
                    xf = _xls_style(style) if style else None
                except Exception:  # noqa: BLE001
                    xf = None
                if value is None or value == "":
                    if xf is not None:
                        worksheet.write(r, c, "", xf)
                    continue
                if isinstance(value, str) and value.startswith("=") and len(value) > 1:
                    cell_value: Any = xlwt.Formula(value[1:])
                elif isinstance(value, (bool, int, float, str)):
                    cell_value = value
                else:
                    cell_value = str(value)
                if xf is not None:
                    worksheet.write(r, c, cell_value, xf)
                else:
                    worksheet.write(r, c, cell_value)

        col_widths = sheet.get("col_widths") or []
        for index, width in enumerate(col_widths):
            if width is None:
                continue
            try:
                worksheet.col(index).width = int(float(width) * 256)
            except Exception:  # noqa: BLE001
                continue
        frozen_rows = int(sheet.get("frozen_rows") or 0)
        frozen_cols = int(sheet.get("frozen_cols") or 0)
        if frozen_rows or frozen_cols:
            try:
                worksheet.set_panes_frozen(True)
                worksheet.set_horz_split_pos(frozen_rows)
                worksheet.set_vert_split_pos(frozen_cols)
                worksheet.set_remove_splits(True)
            except Exception:  # noqa: BLE001
                pass

    buffer = io.BytesIO()
    try:
        workbook.save(buffer)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to build the .xls file.") from exc
    return buffer.getvalue()


def _csv_cell(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    return value if isinstance(value, str) else str(value)


def _write_csv(sheets: list[dict[str, Any]]) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\r\n")
    for row in sheets[0]["rows"]:
        writer.writerow([_csv_cell(value) for value in row])
    return buffer.getvalue().encode("utf-8")


def _write_json(sheets: list[dict[str, Any]]) -> bytes:
    """Serialize the first sheet as a JSON array of row objects.

    The first row provides the keys; each following (non-empty) row becomes an
    object. An empty sheet serializes to ``b"[]"``.
    """
    rows = sheets[0]["rows"]
    if not rows:
        return b"[]"

    header = ["" if _is_empty(value) else str(value) for value in rows[0]]
    records: list[dict[str, Any]] = []
    for row in rows[1:]:
        if all(_is_empty(value) for value in row):
            continue
        record: dict[str, Any] = {}
        for index, key in enumerate(header):
            value = row[index] if index < len(row) else None
            record[key] = _clean_value(value)
        records.append(record)

    return json.dumps(records, ensure_ascii=False, indent=2).encode("utf-8")


_SPREADSHEET_PDF_MAX_COLS = 200


def _pdf_escape(value: Any) -> str:
    from xml.sax.saxutils import escape

    if value is None:
        return ""
    return escape(str(value)).replace("\n", "<br/>")


def _write_pdf_spreadsheet(sheets: list[dict[str, Any]]) -> bytes:
    """Render the first sheet as a simple PDF table (reportlab)."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, TableStyle

    rows = [
        row
        for row in sheets[0]["rows"]
        if not all(_is_empty(value) for value in row)
    ]
    if not rows:
        raise ValidationError("The first sheet has no rows to export as PDF.")

    columns = max(len(row) for row in rows)
    columns = min(columns, _SPREADSHEET_PDF_MAX_COLS)
    if columns < 1:
        raise ValidationError("The first sheet has no rows to export as PDF.")

    style_sheet = getSampleStyleSheet()
    header_style = style_sheet["BodyText"].clone("FormFitHeader")
    header_style.fontName = "Helvetica-Bold"
    header_style.fontSize = 8
    header_style.leading = 10
    body_style = style_sheet["BodyText"].clone("FormFitBody")
    body_style.fontSize = 8
    body_style.leading = 10

    def build_row(values: list[Any], style: Any) -> list[Paragraph]:
        return [Paragraph(_pdf_escape(value), style) for value in values]

    data: list[list[Paragraph]] = []
    for row_index, row in enumerate(rows):
        padded = [row[c] if c < len(row) else None for c in range(columns)]
        style = header_style if row_index == 0 else body_style
        data.append(build_row(padded, style))

    pagesize = landscape(A4) if columns > 5 else A4
    margin = 12 * mm
    available = pagesize[0] - 2 * margin
    column_width = max(28.0, available / columns)

    table = LongTable(data, colWidths=[column_width] * columns, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b0b0b0")),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e8e8e8")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 2),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )

    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=pagesize,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=margin,
        bottomMargin=margin,
        title=sheets[0].get("name") or "Spreadsheet",
    )
    try:
        document.build([table])
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to build the PDF spreadsheet.") from exc
    return buffer.getvalue()


def write_spreadsheet(fmt: str, sheets: list[dict[str, Any]]) -> bytes:
    """Serialize edited sheet data back into a downloadable file."""
    fmt = (fmt or "").strip().lower()
    if fmt not in ("xlsx", "xls", "csv", "json", "pdf"):
        raise ValidationError("Unsupported spreadsheet format for saving.")

    normalized = _coerce_sheets(sheets)
    if fmt == "xlsx":
        return _write_xlsx(normalized)
    if fmt == "xls":
        return _write_xls(normalized)
    if fmt == "json":
        return _write_json(normalized)
    if fmt == "pdf":
        return _write_pdf_spreadsheet(normalized)
    return _write_csv(normalized)


# --------------------------------------------------------------------------- #
# Reading documents
# --------------------------------------------------------------------------- #


def _docx_text(data: bytes) -> str:
    from docx import Document

    document = Document(io.BytesIO(data))
    return "\n".join(paragraph.text for paragraph in document.paragraphs)


def _strip_html(html: str) -> str:
    from bs4 import BeautifulSoup

    return BeautifulSoup(html or "", "html.parser").get_text("\n")


def read_document(filename: str, data: bytes) -> dict[str, Any]:
    """Parse a .docx into HTML plus plain text for browser-side editing."""
    document_format(filename)

    import mammoth

    try:
        result = mammoth.convert_to_html(io.BytesIO(data))
        html = result.value or ""
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError(
            "Couldn't read this .docx file. The file may be corrupted."
        ) from exc

    try:
        text = _docx_text(data)
    except Exception:  # noqa: BLE001
        text = _strip_html(html)

    return {
        "ok": True,
        "filename": filename,
        "format": "docx",
        "html": html,
        "text": text,
        "words": len(text.split()),
    }


# --------------------------------------------------------------------------- #
# Writing documents
# --------------------------------------------------------------------------- #


def _simple_docx(html: str) -> Any:
    from bs4 import BeautifulSoup
    from docx import Document

    document = Document()
    soup = BeautifulSoup(html or "", "html.parser")
    blocks = soup.find_all(["h1", "h2", "h3", "p", "li"])
    for block in blocks:
        document.add_paragraph(block.get_text(" ").strip())
    if not document.paragraphs:
        document.add_paragraph("")
    return document


def _write_docx(html: str) -> bytes:
    from docx import Document

    document = None
    try:
        from htmldocx import HtmlToDocx

        document = Document()
        parser = HtmlToDocx()
        parser.add_html_to_document(html or "", document)
    except Exception:  # noqa: BLE001
        document = None

    if document is None:
        document = _simple_docx(html)

    if not document.paragraphs:
        document.add_paragraph("")

    buffer = io.BytesIO()
    try:
        document.save(buffer)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to build the .docx file.") from exc
    return buffer.getvalue()


def _write_html(html: str) -> bytes:
    content = html or ""
    if "<html" not in content.lower():
        content = (
            '<!doctype html><html><head><meta charset="utf-8"></head><body>'
            f"{content}</body></html>"
        )
    return content.encode("utf-8")


def _write_text(html: str) -> bytes:
    text = _strip_html(html or "")
    lines = [line.strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line).encode("utf-8")


# --------------------------------------------------------------------------- #
# HTML -> Markdown
# --------------------------------------------------------------------------- #


def _inline_markdown(node: Any) -> str:
    from bs4 import NavigableString, Tag

    if isinstance(node, NavigableString):
        return str(node)
    if not isinstance(node, Tag):
        return ""

    name = node.name.lower()
    inner = "".join(_inline_markdown(child) for child in node.children)
    if name in ("strong", "b"):
        return f"**{inner}**"
    if name in ("em", "i"):
        return f"*{inner}*"
    if name == "a":
        href = node.get("href") or ""
        return f"[{inner}]({href})"
    if name == "br":
        return "\n"
    if name == "code":
        return f"`{inner}`"
    return inner


def _list_markdown(node: Any, lines: list[str], depth: int, ordered: bool) -> None:
    from bs4 import NavigableString, Tag

    indent = "    " * depth
    index = 1
    for item in node.find_all("li", recursive=False):
        parts: list[str] = []
        nested: list[Any] = []
        for child in item.children:
            if isinstance(child, Tag) and child.name.lower() in ("ul", "ol"):
                nested.append(child)
            elif isinstance(child, NavigableString):
                parts.append(str(child))
            else:
                parts.append(_inline_markdown(child))
        text = "".join(parts).strip()
        marker = f"{index}. " if ordered else "- "
        lines.append(f"{indent}{marker}{text}".rstrip())
        index += 1
        for sub in nested:
            _list_markdown(sub, lines, depth + 1, sub.name.lower() == "ol")


def _blocks_markdown(node: Any, lines: list[str]) -> None:
    from bs4 import NavigableString, Tag

    for child in node.children:
        if isinstance(child, NavigableString):
            text = str(child).strip()
            if text:
                lines.append(text)
            continue
        if not isinstance(child, Tag):
            continue
        name = child.name.lower()
        if name in ("script", "style", "head", "title", "meta", "link"):
            continue
        if name in ("h1", "h2", "h3", "h4", "h5", "h6"):
            level = int(name[1])
            lines.append(f"{'#' * level} {_inline_markdown(child).strip()}")
        elif name == "p":
            lines.append(_inline_markdown(child).strip())
        elif name in ("ul", "ol"):
            _list_markdown(child, lines, 0, ordered=(name == "ol"))
        elif name == "hr":
            lines.append("---")
        elif name == "br":
            lines.append("")
        elif name == "li":
            lines.append(f"- {_inline_markdown(child).strip()}")
        elif name in (
            "div",
            "section",
            "article",
            "main",
            "header",
            "footer",
            "blockquote",
            "body",
            "html",
            "table",
            "thead",
            "tbody",
            "tr",
            "td",
            "th",
            "span",
        ):
            _blocks_markdown(child, lines)
        else:
            text = _inline_markdown(child).strip()
            if text:
                lines.append(text)


def _html_to_markdown(html: str) -> str:
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html or "", "html.parser")
    lines: list[str] = []
    _blocks_markdown(soup, lines)

    # Collapse runs of blank lines and trim trailing whitespace.
    output: list[str] = []
    blank = False
    for line in lines:
        line = line.rstrip()
        if not line:
            if blank:
                continue
            blank = True
        else:
            blank = False
        output.append(line)
    text = "\n".join(output).strip()
    return (text + "\n") if text else ""


def _write_markdown(html: str) -> bytes:
    return _html_to_markdown(html or "").encode("utf-8")


# --------------------------------------------------------------------------- #
# HTML -> PDF (reportlab)
# --------------------------------------------------------------------------- #


def _pdf_inline(node: Any) -> str:
    from xml.sax.saxutils import escape

    from bs4 import NavigableString, Tag

    if isinstance(node, NavigableString):
        return escape(str(node))
    if not isinstance(node, Tag):
        return ""

    name = node.name.lower()
    inner = "".join(_pdf_inline(child) for child in node.children)
    if name in ("strong", "b"):
        return f"<b>{inner}</b>"
    if name in ("em", "i"):
        return f"<i>{inner}</i>"
    if name == "br":
        return "<br/>"
    return inner


def _pdf_document_flow(node: Any, styles: dict[str, Any], flow: list[Any]) -> None:
    from bs4 import NavigableString, Tag
    from reportlab.platypus import ListFlowable, ListItem, Paragraph, Spacer

    _PDF_HEADINGS = ("h1", "h2", "h3")
    for child in node.children:
        if isinstance(child, NavigableString):
            text = str(child).strip()
            if text:
                flow.append(Paragraph(text, styles["body"]))
            continue
        if not isinstance(child, Tag):
            continue
        name = child.name.lower()
        if name in ("head", "style", "script", "title", "meta", "link"):
            continue
        if name in _PDF_HEADINGS:
            text = _pdf_inline(child).strip()
            if text:
                flow.append(Paragraph(text, styles[name]))
        elif name in ("ul", "ol"):
            items = [
                ListItem(Paragraph(_pdf_inline(item).strip() or "&nbsp;", styles["body"]))
                for item in child.find_all("li", recursive=False)
            ]
            if items:
                flow.append(
                    ListFlowable(
                        items,
                        bulletType="1" if name == "ol" else "bullet",
                        leftIndent=18,
                    )
                )
        elif name == "hr":
            flow.append(Spacer(1, 8))
        elif name == "br":
            flow.append(Spacer(1, 6))
        elif name in (
            "div",
            "section",
            "article",
            "main",
            "header",
            "footer",
            "blockquote",
            "body",
            "html",
        ):
            _pdf_document_flow(child, styles, flow)
        else:
            text = _pdf_inline(child).strip()
            if text:
                flow.append(Paragraph(text, styles["body"]))


def _write_pdf_document(html: str) -> bytes:
    from bs4 import BeautifulSoup
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    style_sheet = getSampleStyleSheet()
    heading1 = ParagraphStyle(
        "FormFitH1",
        parent=style_sheet["Heading1"],
        fontSize=20,
        leading=24,
        spaceBefore=6,
        spaceAfter=8,
    )
    heading2 = ParagraphStyle(
        "FormFitH2",
        parent=style_sheet["Heading2"],
        fontSize=16,
        leading=20,
        spaceBefore=5,
        spaceAfter=6,
    )
    heading3 = ParagraphStyle(
        "FormFitH3",
        parent=style_sheet["Heading3"],
        fontSize=13,
        leading=17,
        spaceBefore=4,
        spaceAfter=5,
    )
    body = ParagraphStyle(
        "FormFitBody",
        parent=style_sheet["BodyText"],
        fontSize=11,
        leading=15,
        spaceAfter=6,
    )
    styles = {"h1": heading1, "h2": heading2, "h3": heading3, "body": body}

    soup = BeautifulSoup(html or "", "html.parser")
    flow: list[Any] = []
    _pdf_document_flow(soup, styles, flow)
    if not flow:
        # Always produce at least one page.
        flow.append(Spacer(1, 1))

    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="Document",
    )
    try:
        document.build(flow)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Failed to build the PDF document.") from exc
    return buffer.getvalue()


def write_document(fmt: str, html: str, filename: str | None = None) -> bytes:
    """Serialize edited HTML back into a downloadable document."""
    fmt = (fmt or "").strip().lower()
    if fmt == "docx":
        return _write_docx(html)
    if fmt == "html":
        return _write_html(html)
    if fmt == "txt":
        return _write_text(html)
    if fmt == "markdown":
        return _write_markdown(html)
    if fmt == "pdf":
        return _write_pdf_document(html)
    raise ValidationError("Unsupported document format for saving.")
