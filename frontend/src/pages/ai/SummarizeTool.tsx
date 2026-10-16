import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_IMAGE_TYPES, ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useAiStatus } from "../../hooks/useAiStatus";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson } from "../../utils/api";
import { cx } from "../../utils/cx";
import { numberField } from "../../utils/validation";

const TOOL = getToolById("ai-summarize")!;

const validateMaxSentences = numberField({
  label: "Max sentences",
  integer: true,
  min: 1,
  max: 20,
});

interface SummarizeResponse {
  summary: string;
  engine: string;
  words: number;
  truncated: boolean;
}

export function SummarizeTool() {
  const selection = useFileSelection({
    accept: [...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_PDF_TYPES],
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const status = useAiStatus();

  const [text, setText] = useState("");
  const [maxSentences, setMaxSentences] = useState("3");
  const [summary, setSummary] = useState("");
  const [engine, setEngine] = useState("");
  const [words, setWords] = useState<number | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedFile = selection.files[0];
  const maxSentencesError = validateMaxSentences(maxSentences);
  const hasInput = Boolean(selectedFile) || text.trim().length > 0;
  const invalid = Boolean(maxSentencesError) || !hasInput;

  useEffect(() => {
    setSummary("");
    setEngine("");
    setWords(null);
    setTruncated(false);
    setError(null);
  }, [selectedFile?.id]);

  async function handleRun() {
    if (invalid) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const form = new FormData();
      if (selectedFile) form.append("file", selectedFile.file);
      if (text.trim()) form.append("text", text);
      form.append("max_sentences", maxSentences);
      const res = await postForJson<SummarizeResponse>("/api/v1/ai/summarize", form);
      setSummary(res.summary);
      setEngine(res.engine);
      setWords(res.words);
      setTruncated(res.truncated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not summarise this content.");
    } finally {
      setBusy(false);
    }
  }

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
    setSummary("");
    setEngine("");
    setWords(null);
    setTruncated(false);
    setError(null);
  }

  return (
    <ToolLayout tool={TOOL}>
      {status && !status.configured && (
        <StatusMessage tone="info">
          AI is not configured, so summaries use a local fallback. Summarize, Ask, Caption and
          Classify all keep working offline; Translate needs AI. Ask your administrator to set{" "}
          <code>AI_ENABLED</code> and <code>AI_API_KEY</code> for higher-quality results.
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
        <label htmlFor="summarize-text">Text to summarise</label>
        <textarea
          id="summarize-text"
          rows={6}
          value={text}
          placeholder="Paste an article, report or notes…"
          onChange={(e) => setText(e.target.value)}
        />
        <p className="field__help">Add a file above or paste text — you can use either one.</p>
      </div>

      <div className="field-grid field-grid--2" style={{ marginTop: 8 }}>
        <div className={cx("field", maxSentencesError && "field--invalid")}>
          <label htmlFor="summarize-sentences">Max sentences</label>
          <input
            id="summarize-sentences"
            type="number"
            min={1}
            max={20}
            inputMode="numeric"
            value={maxSentences}
            aria-invalid={Boolean(maxSentencesError)}
            aria-describedby={maxSentencesError ? "summarize-sentences-error" : undefined}
            onChange={(e) => setMaxSentences(e.target.value)}
          />
          <FieldError id="summarize-sentences-error" message={maxSentencesError} />
          <p className="field__help">Between 1 and 20 sentences.</p>
        </div>
      </div>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleRun}
          disabled={busy || invalid}
        >
          {busy ? "Summarising…" : "🧠 Summarise"}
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

      {summary && (
        <>
          <StatusMessage tone="success">
            Summarised with <strong>{engine}</strong>
            {words != null ? ` • ${words} words` : ""}
            {truncated ? " • trimmed to fit" : ""}.
          </StatusMessage>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="summarize-result">Summary</label>
            <textarea
              id="summarize-result"
              value={summary}
              readOnly
              rows={8}
              style={{ width: "100%" }}
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={handleCopy}>
              {copied ? "✅ Copied" : "Copy summary"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => downloadBlob(new Blob([summary], { type: "text/plain" }), "summary.txt")}
            >
              Download .txt
            </button>
          </div>
        </>
      )}
    </ToolLayout>
  );
}
