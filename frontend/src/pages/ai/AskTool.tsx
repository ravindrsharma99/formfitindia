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
import { required } from "../../utils/validation";

const TOOL = getToolById("ai-ask")!;

const validateQuestion = required("Question");

interface AskSource {
  document_id: string;
  chunk: number;
  score: number;
}

interface AskResponse {
  answer: string;
  engine: string;
  sources: AskSource[];
}

export function AskTool() {
  const selection = useFileSelection({
    accept: [...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_PDF_TYPES],
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const status = useAiStatus();

  const [question, setQuestion] = useState("");
  const [text, setText] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [answer, setAnswer] = useState("");
  const [engine, setEngine] = useState("");
  const [sources, setSources] = useState<AskSource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedFile = selection.files[0];
  const questionError = validateQuestion(question);

  useEffect(() => {
    setAnswer("");
    setEngine("");
    setSources([]);
    setError(null);
  }, [selectedFile?.id]);

  async function handleRun() {
    if (questionError || !question.trim()) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const form = new FormData();
      form.append("question", question);
      if (selectedFile) form.append("file", selectedFile.file);
      if (text.trim()) form.append("text", text);
      if (documentId.trim()) form.append("document_id", documentId.trim());
      const res = await postForJson<AskResponse>("/api/v1/ai/ask", form);
      setAnswer(res.answer);
      setEngine(res.engine);
      setSources(res.sources ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not answer that question.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleClear() {
    selection.clearFiles();
    setQuestion("");
    setText("");
    setDocumentId("");
    setAnswer("");
    setEngine("");
    setSources([]);
    setError(null);
  }

  return (
    <ToolLayout tool={TOOL}>
      {status && !status.configured && (
        <StatusMessage tone="info">
          AI is not configured, so answers use a local search fallback. Summarize, Ask, Caption and
          Classify all keep working offline; Translate needs AI. Ask your administrator to set{" "}
          <code>AI_ENABLED</code> and <code>AI_API_KEY</code> for higher-quality results.
        </StatusMessage>
      )}

      <DropZone
        accept={[...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_PDF_TYPES].join(",")}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a document or image here (optional)"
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

      <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
        <div className={cx("field", questionError && "field--invalid")}>
          <label htmlFor="ask-question">Your question</label>
          <textarea
            id="ask-question"
            rows={3}
            value={question}
            placeholder="e.g. What is the invoice total?"
            aria-invalid={Boolean(questionError)}
            aria-describedby={questionError ? "ask-question-error" : undefined}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <FieldError id="ask-question-error" message={questionError} />
        </div>
        <div className="field">
          <label htmlFor="ask-text">Extra text (optional)</label>
          <textarea
            id="ask-text"
            rows={3}
            value={text}
            placeholder="Paste the passage to search…"
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="ask-document">Document ID (optional)</label>
          <input
            id="ask-document"
            type="text"
            value={documentId}
            placeholder="Indexed document to search"
            onChange={(e) => setDocumentId(e.target.value)}
          />
          <p className="field__help">
            Leave blank to search the file or text you added above.
          </p>
        </div>
      </div>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleRun}
          disabled={busy || Boolean(questionError)}
        >
          {busy ? "Thinking…" : "💬 Ask"}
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

      {answer && (
        <>
          <StatusMessage tone="success">
            Answered with <strong>{engine}</strong>.
          </StatusMessage>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="ask-answer">Answer</label>
            <textarea
              id="ask-answer"
              value={answer}
              readOnly
              rows={8}
              style={{ width: "100%" }}
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={handleCopy}>
              {copied ? "✅ Copied" : "Copy answer"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => downloadBlob(new Blob([answer], { type: "text/plain" }), "answer.txt")}
            >
              Download .txt
            </button>
          </div>

          {sources.length > 0 && (
            <div className="field" style={{ marginTop: 16 }}>
              <label>Sources</label>
              <ol className="steps">
                {sources.map((source, index) => (
                  <li key={`${source.document_id}-${source.chunk}-${index}`}>
                    <code>{source.document_id}</code> — chunk {source.chunk} • score{" "}
                    {source.score.toFixed(2)}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </ToolLayout>
  );
}
