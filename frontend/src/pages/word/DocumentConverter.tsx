import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import {
  fileExtension,
  swapExtension,
  textToHtml,
  type DocFormat,
  type DocumentReadResult,
} from "../../components/office/shared";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById, MAX_UPLOAD_MB } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson, postJsonForBlob } from "../../utils/api";

const TOOL = getToolById("doc-convert")!;

const NO_ACCEPT: string[] = [];
const DOC_ACCEPT_ATTR =
  ".docx,.txt,.html,.htm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/html";
const DOC_EXTENSIONS = ["docx", "txt", "html", "htm"];

function validateDocument(file: File): string | null {
  const ext = fileExtension(file.name);
  if (!DOC_EXTENSIONS.includes(ext)) {
    return `"${file.name}" is not a supported document — use DOCX, TXT or HTML.`;
  }
  return null;
}

interface ConvertResult {
  blob: Blob;
  filename: string;
  sourceKind: string;
  size: number;
}

export function DocumentConverter() {
  const selection = useFileSelection({
    accept: NO_ACCEPT,
    maxFiles: 1,
    validate: validateDocument,
  });
  const selectedFile = selection.files[0];

  const [format, setFormat] = useState<DocFormat | "pdf" | "markdown">("docx");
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
      const file = selectedFile.file;
      const ext = fileExtension(file.name);
      let html: string;
      let baseName: string;

      if (ext === "docx") {
        const form = new FormData();
        form.append("file", file);
        const read = await postForJson<DocumentReadResult>("/api/v1/office/document/read", form);
        html = read.html ?? "";
        baseName = read.filename || file.name;
      } else {
        const raw = await file.text();
        html = ext === "txt" ? textToHtml(raw) : raw;
        baseName = file.name;
      }

      const outName = swapExtension(baseName, format, "document");
      const { blob, filename } = await postJsonForBlob(
        "/api/v1/office/document/write",
        { format, html, filename: outName },
        { fallbackFilename: outName },
      );
      setResult({
        blob,
        filename,
        sourceKind: ext.toUpperCase(),
        size: blob.size,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not convert that document.");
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
        accept={DOC_ACCEPT_ATTR}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a document here"
        hint={`DOCX, TXT or HTML • up to ${MAX_UPLOAD_MB} MB`}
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
              <label htmlFor="doc-convert-format">Convert to</label>
              <select
                id="doc-convert-format"
                value={format}
                onChange={(event) => {
                  setFormat(event.target.value as DocFormat | "pdf" | "markdown");
                  setResult(null);
                }}
              >
                <option value="docx">Word document (.docx)</option>
                <option value="html">Web page (.html)</option>
                <option value="txt">Plain text (.txt)</option>
                <option value="pdf">PDF document (.pdf)</option>
                <option value="markdown">Markdown (.md)</option>
              </select>
              <span className="field__help">
                HTML and text files can be turned into a Word document.
              </span>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleConvert}
              disabled={busy}
            >
              {busy ? "Converting…" : "🔁 Convert"}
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
            { label: "From", value: result.sourceKind },
            { label: "To", value: format.toUpperCase() },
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
