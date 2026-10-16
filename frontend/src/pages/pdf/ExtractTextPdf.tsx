import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson } from "../../utils/api";

const TOOL = getToolById("extract-text-pdf")!;

interface ExtractTextResponse {
  ok: boolean;
  message: string;
  meta: { text: string; characters: number; words: number };
}

export function ExtractTextPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const [pages, setPages] = useState("");
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedFile = selection.files[0];

  useEffect(() => {
    setText("");
    setMessage("");
    setError(null);
  }, [selectedFile?.id]);

  async function handleRun() {
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const form = new FormData();
      form.append("file", selectedFile.file);
      if (pages.trim()) form.append("pages", pages.trim());
      const res = await postForJson<ExtractTextResponse>("/api/v1/pdf/extract-text", form);
      setText(res.meta.text);
      setMessage(res.message);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not extract text from this PDF.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a PDF here"
        hint="PDF only • up to 25 MB"
        onFiles={selection.addFiles}
        onDragEnter={selection.onDragEnter}
        onDragOver={selection.onDragOver}
        onDragLeave={selection.onDragLeave}
        onDrop={selection.onDrop}
      />
      {selection.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{selection.error}</span>
        </div>
      )}
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      {selectedFile && (
        <>
          <div className="field-grid" style={{ marginTop: 16, maxWidth: 420 }}>
            <div className="field">
              <label htmlFor="extract-pages">Pages (optional)</label>
              <input
                id="extract-pages"
                type="text"
                placeholder="e.g. 1-3 or 2,5,7"
                value={pages}
                onChange={(e) => setPages(e.target.value)}
              />
              <p className="field__help">Leave blank to extract text from every page.</p>
            </div>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={busy}
            >
              {busy ? "Extracting…" : "📝 Extract text"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                setText("");
                setMessage("");
                setError(null);
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {message && !error && <StatusMessage tone="success">{message}</StatusMessage>}

      {text && (
        <>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="extracted-text">Extracted text</label>
            <textarea
              id="extracted-text"
              value={text}
              readOnly
              rows={12}
              style={{ width: "100%", fontFamily: "monospace" }}
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={handleCopy}>
              {copied ? "✅ Copied" : "Copy text"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => downloadBlob(new Blob([text], { type: "text/plain" }), "formfit-text.txt")}
            >
              Download .txt
            </button>
          </div>
        </>
      )}
    </ToolLayout>
  );
}
