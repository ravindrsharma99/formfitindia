import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_IMAGE_TYPES, ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useAiStatus } from "../../hooks/useAiStatus";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson } from "../../utils/api";

const TOOL = getToolById("ai-classify")!;

interface ClassifyResponse {
  category: string;
  confidence: number;
  reason: string;
  engine: string;
}

export function ClassifyTool() {
  const selection = useFileSelection({
    accept: [...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_PDF_TYPES],
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const status = useAiStatus();

  const [text, setText] = useState("");
  const [category, setCategory] = useState("");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [engine, setEngine] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedFile = selection.files[0];
  const hasInput = Boolean(selectedFile) || text.trim().length > 0;

  useEffect(() => {
    setCategory("");
    setConfidence(null);
    setReason("");
    setEngine("");
    setError(null);
  }, [selectedFile?.id]);

  async function handleRun() {
    if (!hasInput) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const form = new FormData();
      if (selectedFile) form.append("file", selectedFile.file);
      if (text.trim()) form.append("text", text);
      const res = await postForJson<ClassifyResponse>("/api/v1/ai/classify", form);
      setCategory(res.category);
      setConfidence(res.confidence);
      setReason(res.reason);
      setEngine(res.engine);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not classify this content.");
    } finally {
      setBusy(false);
    }
  }

  const summary = category
    ? `Category: ${category}\nConfidence: ${
        confidence != null ? `${Math.round(confidence * 100)}%` : "—"
      }\n\n${reason}`
    : "";

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleClear() {
    selection.clearFiles();
    setText("");
    setCategory("");
    setConfidence(null);
    setReason("");
    setEngine("");
    setError(null);
  }

  return (
    <ToolLayout tool={TOOL}>
      {status && !status.configured && (
        <StatusMessage tone="info">
          AI is not configured, so classification uses local keyword heuristics. Summarize, Ask,
          Caption and Classify all keep working offline; Translate needs AI. Ask your administrator
          to set <code>AI_ENABLED</code> and <code>AI_API_KEY</code> for higher-quality results.
        </StatusMessage>
      )}

      <DropZone
        accept={[...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_PDF_TYPES].join(",")}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a document or image here"
        hint="PDF, JPG, PNG or WebP • up to 25 MB"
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

      <div className="field" style={{ marginTop: 16 }}>
        <label htmlFor="classify-text">Text to classify</label>
        <textarea
          id="classify-text"
          rows={6}
          value={text}
          placeholder="Paste a document's text…"
          onChange={(e) => setText(e.target.value)}
        />
        <p className="field__help">Add a file above or paste text — you can use either one.</p>
      </div>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleRun}
          disabled={busy || !hasInput}
        >
          {busy ? "Classifying…" : "🗂️ Classify"}
        </button>
        <button type="button" className="btn btn--ghost" onClick={handleClear}>
          Clear
        </button>
      </div>

      {error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {category && (
        <>
          <StatusMessage tone="success">
            Classified with <strong>{engine}</strong>.
          </StatusMessage>
          <div className="result-card__stats" style={{ marginTop: 12 }}>
            <div className="stat">
              <div className="stat__value">{category}</div>
              <div className="stat__label">Category</div>
            </div>
            <div className="stat">
              <div className="stat__value">
                {confidence != null ? `${Math.round(confidence * 100)}%` : "—"}
              </div>
              <div className="stat__label">Confidence</div>
            </div>
          </div>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="classify-reason">Why</label>
            <textarea
              id="classify-reason"
              value={reason}
              readOnly
              rows={4}
              style={{ width: "100%" }}
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={handleCopy}>
              {copied ? "✅ Copied" : "Copy result"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() =>
                downloadBlob(new Blob([summary], { type: "text/plain" }), "classification.txt")
              }
            >
              Download .txt
            </button>
          </div>
        </>
      )}
    </ToolLayout>
  );
}
