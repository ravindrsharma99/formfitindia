import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import {
  fileExtension,
  swapExtension,
  type DocumentReadResult,
} from "../../components/office/shared";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById, MAX_UPLOAD_MB } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson, postJsonForBlob } from "../../utils/api";

const TOOL = getToolById("word-to-pdf")!;

const DOC_ACCEPT_ATTR =
  ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function validateDocx(file: File): string | null {
  if (fileExtension(file.name) !== "docx") {
    return `"${file.name}" is not a Word .docx file.`;
  }
  return null;
}

interface PdfResult {
  blob: Blob;
  filename: string;
  words: number;
}

export function WordToPdf() {
  const selection = useFileSelection({
    accept: [],
    maxFiles: 1,
    validate: validateDocx,
  });
  const selectedFile = selection.files[0];

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PdfResult | null>(null);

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
      const read = await postForJson<DocumentReadResult>("/api/v1/office/document/read", form);
      const outName = swapExtension(read.filename || selectedFile.file.name, "pdf", "document");
      const { blob, filename } = await postJsonForBlob(
        "/api/v1/office/document/write",
        { format: "pdf", html: read.html ?? "", filename: outName },
        { fallbackFilename: outName },
      );
      setResult({ blob, filename, words: read.words ?? 0 });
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
        label="Drag & drop a Word document here"
        hint={`DOCX • up to ${MAX_UPLOAD_MB} MB`}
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
            {busy ? "Converting…" : "📄 Convert to PDF"}
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleReset} disabled={busy}>
            Clear
          </button>
        </div>
      )}

      {error && <StatusMessage tone="error">{error}</StatusMessage>}

      {result && (
        <ResultPanel
          title="PDF ready"
          stats={[
            { label: "From", value: "DOCX" },
            { label: "To", value: "PDF" },
            { label: "Words", value: String(result.words) },
            { label: "Size", value: `${Math.max(1, Math.round(result.blob.size / 1024))} KB` },
          ]}
          onDownload={() => downloadBlob(result.blob, result.filename)}
          onReset={handleReset}
          downloadLabel="Download PDF"
        />
      )}
    </ToolLayout>
  );
}
