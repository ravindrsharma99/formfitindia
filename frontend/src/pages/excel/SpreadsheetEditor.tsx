import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { SpreadsheetGrid } from "../../components/office/SpreadsheetGrid";
import {
  fileExtension,
  swapExtension,
  type CellGrid,
  type CellStyleMap,
  type SheetData,
  type SheetFormat,
  type SpreadsheetReadResult,
} from "../../components/office/shared";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById, MAX_UPLOAD_MB } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson, postJsonForBlob } from "../../utils/api";
import { cx } from "../../utils/cx";
import { compose, maxLength, required } from "../../utils/validation";

const TOOL = getToolById("sheet-editor")!;

const NO_ACCEPT: string[] = [];
const SHEET_ACCEPT_ATTR =
  ".xlsx,.xlsm,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv";
const SHEET_EXTENSIONS = ["xlsx", "xlsm", "xls", "csv"];

/** Excel limits sheet names to 31 characters; they must also not be blank. */
const validateSheetName = compose(required("Sheet name"), maxLength(31, "Sheet name"));

function validateSpreadsheet(file: File): string | null {
  if (!SHEET_EXTENSIONS.includes(fileExtension(file.name))) {
    return `"${file.name}" is not a spreadsheet — use XLSX, XLSM, XLS or CSV.`;
  }
  return null;
}

const INFO = [
  {
    title: "How it works",
    items: [
      "Drop an Excel or CSV file to open it in the grid.",
      "Edit any cell, add rows/columns and switch between sheets.",
      "Format cells — bold, colours, alignment and number formats — or drag to style a range.",
      "Download the result as XLSX, XLS, CSV, PDF or JSON.",
    ],
  },
  {
    title: "Good to know",
    items: [
      "Formula cells come in as text, so =SUM(...) stays editable.",
      "Formatting is saved to XLSX; CSV, PDF and JSON keep the values only.",
      "Editing happens entirely in your browser before saving.",
      "Nothing is stored on the server after your download.",
    ],
  },
];

export function SpreadsheetEditor() {
  const selection = useFileSelection({
    accept: NO_ACCEPT,
    maxFiles: 1,
    validate: validateSpreadsheet,
  });
  const selectedFile = selection.files[0];

  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [format, setFormat] = useState<SheetFormat | "pdf" | "json">("xlsx");
  const [sourceName, setSourceName] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setSheets([]);
      setActiveSheet(0);
      setSourceName("");
      setTruncated(false);
      setError(null);
      setSaved(null);
      return;
    }
    let cancelled = false;
    const form = new FormData();
    form.append("file", selectedFile.file);
    setLoading(true);
    setError(null);
    setSaved(null);

    postForJson<SpreadsheetReadResult>("/api/v1/office/spreadsheet/read", form)
      .then((result) => {
        if (cancelled) return;
        const loaded: SheetData[] = (result.sheets ?? []).map((sheet) => ({
          name: sheet.name || "Sheet",
          rows: sheet.rows ?? [],
          // The reader uses snake_case; adopt it into our editor-side shape.
          styles: sheet.styles ?? undefined,
          colWidths: sheet.col_widths ?? undefined,
          frozenRows: sheet.frozen_rows ?? undefined,
          frozenCols: sheet.frozen_cols ?? undefined,
        }));
        setSheets(loaded);
        const index = Math.min(
          Math.max(result.active_sheet ?? 0, 0),
          Math.max(0, loaded.length - 1),
        );
        setActiveSheet(index);
        setFormat(result.format);
        setSourceName(result.filename || selectedFile.file.name);
        setTruncated(Boolean(result.truncated));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : "Could not open that spreadsheet.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile]);

  const current = sheets[activeSheet];
  const sheetNameError = current ? validateSheetName(current.name) : null;

  function updateRows(rows: CellGrid) {
    setSheets((prev) => prev.map((sheet, i) => (i === activeSheet ? { ...sheet, rows } : sheet)));
    setSaved(null);
  }

  function updateStyles(styles: CellStyleMap) {
    setSheets((prev) => prev.map((sheet, i) => (i === activeSheet ? { ...sheet, styles } : sheet)));
    setSaved(null);
  }

  function updateColWidths(colWidths: (number | null)[]) {
    setSheets((prev) =>
      prev.map((sheet, i) => (i === activeSheet ? { ...sheet, colWidths } : sheet)),
    );
    setSaved(null);
  }

  function setFrozenFirstRow(frozen: boolean) {
    setSheets((prev) =>
      prev.map((sheet, i) => (i === activeSheet ? { ...sheet, frozenRows: frozen ? 1 : 0 } : sheet)),
    );
    setSaved(null);
  }

  function renameSheet(name: string) {
    setSheets((prev) => prev.map((sheet, i) => (i === activeSheet ? { ...sheet, name } : sheet)));
    setSaved(null);
  }

  function addSheet() {
    const next = [...sheets, { name: `Sheet ${sheets.length + 1}`, rows: [[""]] as CellGrid }];
    setSheets(next);
    setActiveSheet(next.length - 1);
    setSaved(null);
  }

  function deleteSheet() {
    if (sheets.length <= 1) return;
    const next = sheets.filter((_, i) => i !== activeSheet);
    setSheets(next);
    setActiveSheet(Math.min(activeSheet, next.length - 1));
    setSaved(null);
  }

  async function handleDownload() {
    if (!sheets.length) return;
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const outName = swapExtension(sourceName || "spreadsheet.xlsx", format, "spreadsheet");
      // Formatting is only meaningful in a real workbook; the other writers
      // ignore it, so we strip it to keep the request small.
      const keepFormatting = format === "xlsx";
      const body = {
        format,
        filename: outName,
        sheets: sheets.map((sheet) =>
          keepFormatting
            ? {
                name: sheet.name,
                rows: sheet.rows,
                styles: sheet.styles ?? {},
                col_widths: sheet.colWidths ?? null,
                frozen_rows: sheet.frozenRows ?? null,
                frozen_cols: sheet.frozenCols ?? null,
              }
            : { name: sheet.name, rows: sheet.rows },
        ),
      };
      const { blob, filename } = await postJsonForBlob(
        "/api/v1/office/spreadsheet/write",
        body,
        { fallbackFilename: outName },
      );
      downloadBlob(blob, filename);
      setSaved(`Downloaded ${filename}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the spreadsheet.");
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    selection.clearFiles();
    setSheets([]);
    setActiveSheet(0);
    setSourceName("");
    setTruncated(false);
    setError(null);
    setSaved(null);
  }

  return (
    <ToolLayout tool={TOOL} info={INFO}>
      <DropZone
        accept={SHEET_ACCEPT_ATTR}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a spreadsheet here"
        hint={`XLSX, XLSM, XLS or CSV • up to ${MAX_UPLOAD_MB} MB`}
        onFiles={selection.addFiles}
        onDragEnter={selection.onDragEnter}
        onDragOver={selection.onDragOver}
        onDragLeave={selection.onDragLeave}
        onDrop={selection.onDrop}
      />
      {selection.error && <StatusMessage tone="error">{selection.error}</StatusMessage>}
      <FileList files={selection.files} onRemove={selection.removeFile} />

      {loading && <StatusMessage tone="info">Opening workbook…</StatusMessage>}
      {error && <StatusMessage tone="error">{error}</StatusMessage>}
      {truncated && (
        <StatusMessage tone="info">
          This workbook is very large, so only part of it is shown. Large sheets may be trimmed on
          save — split the file if you need everything.
        </StatusMessage>
      )}

      {current && (
        <>
          <div className="sheet-stats" role="status">
            <span>
              <strong>{sheets.length}</strong> sheet{sheets.length === 1 ? "" : "s"}
            </span>
            <span>
              <strong>{current.rows.length}</strong> rows
            </span>
            <span>
              <strong>
                {current.rows.reduce((max, row) => Math.max(max, row.length), 0)}
              </strong>{" "}
              columns
            </span>
          </div>

          <SpreadsheetGrid
            rows={current.rows}
            onChange={updateRows}
            ariaLabel={`Sheet ${current.name}`}
            styles={current.styles}
            onStylesChange={updateStyles}
            colWidths={current.colWidths}
            onColWidthsChange={updateColWidths}
            frozenRows={current.frozenRows ?? 0}
            frozenCols={current.frozenCols ?? 0}
          />

          <div className="sheet-toolbar">
            <label className="sheet-freeze">
              <input
                type="checkbox"
                checked={(current.frozenRows ?? 0) > 0}
                onChange={(event) => setFrozenFirstRow(event.target.checked)}
              />
              Freeze first row
            </label>
          </div>

          <div className="sheet-tabs" role="tablist" aria-label="Sheets">
            {sheets.map((sheet, index) => (
              <button
                key={`${sheet.name}-${index}`}
                type="button"
                role="tab"
                aria-selected={index === activeSheet}
                className={cx("sheet-tab", index === activeSheet && "sheet-tab--active")}
                onClick={() => setActiveSheet(index)}
              >
                {sheet.name}
              </button>
            ))}
            <button type="button" className="sheet-tab sheet-tab--add" onClick={addSheet}>
              + Add sheet
            </button>
          </div>

          <div className="field-grid field-grid--2">
            <div className={cx("field", sheetNameError && "field--invalid")}>
              <label htmlFor="sheet-name">Sheet name</label>
              <input
                id="sheet-name"
                type="text"
                maxLength={31}
                value={current.name}
                aria-invalid={Boolean(sheetNameError)}
                aria-describedby={sheetNameError ? "sheet-name-error" : undefined}
                onChange={(event) => renameSheet(event.target.value)}
              />
              <FieldError id="sheet-name-error" message={sheetNameError} />
            </div>
            <div className="field">
              <label htmlFor="sheet-format">Download as</label>
              <select
                id="sheet-format"
                value={format}
                onChange={(event) => setFormat(event.target.value as SheetFormat | "pdf" | "json")}
              >
                <option value="xlsx">Excel Workbook (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
                <option value="xls">Excel 97-2003 (.xls)</option>
                <option value="pdf">PDF document (.pdf)</option>
                <option value="json">JSON data (.json)</option>
              </select>
              <span className="field__help">
                CSV saves the active sheet only; XLSX/XLS keep every sheet.
              </span>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleDownload}
              disabled={busy || Boolean(sheetNameError)}
            >
              {busy ? "Saving…" : "⬇ Download spreadsheet"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={deleteSheet}
              disabled={sheets.length <= 1 || busy}
            >
              Delete sheet
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear} disabled={busy}>
              Clear
            </button>
          </div>

          {saved && <StatusMessage tone="success">{saved}</StatusMessage>}
        </>
      )}
    </ToolLayout>
  );
}
