import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_IMAGE_TYPES, ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, apiJson, downloadBlob, postForJson } from "../../utils/api";

const TOOL = getToolById("ocr")!;

interface OcrResponse {
  text: string;
  engine: string;
  pages: number;
}

interface AiStatus {
  enabled: boolean;
  configured: boolean;
  provider: string;
  model: string;
}

export function OcrTool() {
  const selection = useFileSelection({
    accept: [...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_PDF_TYPES],
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const [text, setText] = useState("");
  const [engine, setEngine] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<AiStatus | null>(null);

  const selectedFile = selection.files[0];

  useEffect(() => {
    apiJson<AiStatus>("/api/v1/ai/status")
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    setText("");
    setEngine("");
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
      const res = await postForJson<OcrResponse>("/api/v1/ai/ocr", form);
      setText(res.text);
      setEngine(res.engine);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not read text from this file.");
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
      {status && !status.configured && (
        <StatusMessage tone="info">
          Digital PDFs are read instantly. Scanned images and scanned PDFs need AI — ask your
          administrator to configure <code>AI_ENABLED</code> and <code>AI_API_KEY</code>.
        </StatusMessage>
      )}

      <DropZone
        accept={[...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_PDF_TYPES].join(",")}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop an image or PDF here"
        hint="JPG, PNG, WebP or PDF • up to 25 MB"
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
        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={handleRun} disabled={busy}>
            {busy ? "Reading…" : "🔎 Extract text"}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              selection.clearFiles();
              setText("");
              setEngine("");
              setError(null);
            }}
          >
            Clear
          </button>
        </div>
      )}

      {error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {text && (
        <>
          {engine && (
            <StatusMessage tone="success">
              Text found using <strong>{engine}</strong>.
            </StatusMessage>
          )}
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="ocr-text">Recognised text</label>
            <textarea
              id="ocr-text"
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
              onClick={() => downloadBlob(new Blob([text], { type: "text/plain" }), "ocr-text.txt")}
            >
              Download .txt
            </button>
          </div>
        </>
      )}
    </ToolLayout>
  );
}
