import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import {
  fileExtension,
  swapExtension,
  type SheetFormat,
  type SpreadsheetReadResult,
} from "../../components/office/shared";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById, MAX_UPLOAD_MB } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson, postJsonForBlob } from "../../utils/api";

const TOOL = getToolById("sheet-convert")!;

const NO_ACCEPT: string[] = [];
const SHEET_ACCEPT_ATTR =
  ".xlsx,.xlsm,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv";
const SHEET_EXTENSIONS = ["xlsx", "xlsm", "xls", "csv"];

function validateSpreadsheet(file: File): string | null {
  if (!SHEET_EXTENSIONS.includes(fileExtension(file.name))) {
    return `"${file.name}" is not a spreadsheet — use XLSX, XLSM, XLS or CSV.`;
  }
  return null;
}

interface ConvertResult {
  blob: Blob;
  filename: string;
  sourceFormat: string;
  sheetCount: number;
  size: number;
}

export function SpreadsheetConverter() {
  const selection = useFileSelection({
    accept: NO_ACCEPT,
    maxFiles: 1,
    validate: validateSpreadsheet,
  });
  const selectedFile = selection.files[0];

  const [format, setFormat] = useState<SheetFormat | "pdf" | "json">("csv");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConvertResult | null>(null);

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [selectedFile]);

  async function handleConvert() {
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", selectedFile.file);
      const read = await postForJson<SpreadsheetReadResult>(
        "/api/v1/office/spreadsheet/read",
        form,
      );
      const outName = swapExtension(read.filename || selectedFile.file.name, format, "spreadsheet");
      const { blob, filename } = await postJsonForBlob(
        "/api/v1/office/spreadsheet/write",
        {
          format,
          filename: outName,
          // Preserve formatting when writing a real workbook; other formats
          // would ignore it anyway.
          sheets: read.sheets.map((sheet) =>
            format === "xlsx"
              ? {
                  name: sheet.name,
                  rows: sheet.rows,
                  styles: sheet.styles ?? {},
                  col_widths: sheet.col_widths ?? null,
                  frozen_rows: sheet.frozen_rows ?? null,
                  frozen_cols: sheet.frozen_cols ?? null,
                }
              : { name: sheet.name, rows: sheet.rows },
          ),
        },
        { fallbackFilename: outName },
      );
      setResult({
        blob,
        filename,
        sourceFormat: read.format.toUpperCase(),
        sheetCount: read.sheets.length,
        size: blob.size,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not convert that spreadsheet.");
    } finally {
      setBusy(false);
    }
  }

  function handleReset() {
    selection.clearFiles();
    setResult(null);
    setError(null);
  }

  return (
    <ToolLayout tool={TOOL}>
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

      {selectedFile && (
        <>
          <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="convert-format">Convert to</label>
              <select
                id="convert-format"
                value={format}
                onChange={(event) => {
                  setFormat(event.target.value as SheetFormat | "pdf" | "json");
                  setResult(null);
                }}
              >
                <option value="xlsx">Excel Workbook (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
                <option value="xls">Excel 97-2003 (.xls)</option>
                <option value="pdf">PDF document (.pdf)</option>
                <option value="json">JSON data (.json)</option>
              </select>
              <span className="field__help">CSV keeps the first sheet only.</span>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleConvert}
              disabled={busy}
            >
              {busy ? "Converting…" : "🔄 Convert"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleReset} disabled={busy}>
              Clear
            </button>
          </div>
        </>
      )}

      {error && <StatusMessage tone="error">{error}</StatusMessage>}

      {result && (
        <ResultPanel
          title="Conversion complete"
          stats={[
            { label: "From", value: result.sourceFormat },
            { label: "To", value: format.toUpperCase() },
            { label: "Sheets", value: String(result.sheetCount) },
            { label: "Size", value: `${Math.max(1, Math.round(result.size / 1024))} KB` },
          ]}
          onDownload={() => downloadBlob(result.blob, result.filename)}
          onReset={handleReset}
          downloadLabel="Download converted file"
        />
      )}
    </ToolLayout>
  );
}
