import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import {
  fileExtension,
  swapExtension,
  type SpreadsheetReadResult,
} from "../../components/office/shared";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById, MAX_UPLOAD_MB } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson, postJsonForBlob } from "../../utils/api";

const TOOL = getToolById("excel-to-json")!;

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

interface JsonResult {
  blob: Blob;
  filename: string;
  sourceFormat: string;
  preview: string;
}

export function ExcelToJson() {
  const selection = useFileSelection({
    accept: NO_ACCEPT,
    maxFiles: 1,
    validate: validateSpreadsheet,
  });
  const selectedFile = selection.files[0];

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<JsonResult | null>(null);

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
      const outName = swapExtension(read.filename || selectedFile.file.name, "json", "spreadsheet");
      const { blob, filename } = await postJsonForBlob(
        "/api/v1/office/spreadsheet/write",
        {
          format: "json",
          filename: outName,
          sheets: read.sheets.map((sheet) => ({ name: sheet.name, rows: sheet.rows })),
        },
        { fallbackFilename: outName },
      );
      const preview = await blob.text();
      setResult({
        blob,
        filename,
        sourceFormat: read.format.toUpperCase(),
        preview,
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
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleConvert}
            disabled={busy}
          >
            {busy ? "Converting…" : "🧩 Convert to JSON"}
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleReset} disabled={busy}>
            Clear
          </button>
        </div>
      )}

      {error && <StatusMessage tone="error">{error}</StatusMessage>}

      {result && (
        <ResultPanel
          title="JSON ready"
          stats={[
            { label: "From", value: result.sourceFormat },
            { label: "To", value: "JSON" },
            { label: "Size", value: `${Math.max(1, Math.round(result.blob.size / 1024))} KB` },
          ]}
          onDownload={() => downloadBlob(result.blob, result.filename)}
          onReset={handleReset}
          downloadLabel="Download JSON"
        >
          {result.preview && (
            <pre className="code-output" aria-label="JSON preview">
              {result.preview}
            </pre>
          )}
        </ResultPanel>
      )}
    </ToolLayout>
  );
}
