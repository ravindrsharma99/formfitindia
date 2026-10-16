import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useAiStatus } from "../../hooks/useAiStatus";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson } from "../../utils/api";
import { cx } from "../../utils/cx";
import { numberField } from "../../utils/validation";

const TOOL = getToolById("ai-caption")!;

const validateMaxTags = numberField({
  label: "Max tags",
  integer: true,
  min: 1,
  max: 20,
});

interface CaptionResponse {
  caption: string;
  tags: string[];
  engine: string;
}

export function CaptionTool() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const status = useAiStatus();

  const [maxTags, setMaxTags] = useState("8");
  const [caption, setCaption] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [engine, setEngine] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedFile = selection.files[0];
  const maxTagsError = validateMaxTags(maxTags);

  useEffect(() => {
    setCaption("");
    setTags([]);
    setEngine("");
    setError(null);
  }, [selectedFile?.id]);

  async function handleRun() {
    if (!selectedFile || maxTagsError) return;
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const form = new FormData();
      form.append("file", selectedFile.file);
      form.append("max_tags", maxTags);
      const res = await postForJson<CaptionResponse>("/api/v1/ai/caption", form);
      setCaption(res.caption);
      setTags(res.tags ?? []);
      setEngine(res.engine);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not caption this image.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleClear() {
    selection.clearFiles();
    setCaption("");
    setTags([]);
    setEngine("");
    setError(null);
  }

  return (
    <ToolLayout tool={TOOL}>
      {status && !status.configured && (
        <StatusMessage tone="info">
          AI is not configured, so captions use a local fallback. Summarize, Ask, Caption and
          Classify all keep working offline; Translate needs AI. Ask your administrator to set{" "}
          <code>AI_ENABLED</code> and <code>AI_API_KEY</code> for higher-quality results.
        </StatusMessage>
      )}

      <DropZone
        accept={ACCEPTED_IMAGE_TYPES.join(",")}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop an image here"
        hint="JPG, PNG, WebP, GIF, BMP or TIFF • up to 25 MB"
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
          <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
            <div className={cx("field", maxTagsError && "field--invalid")}>
              <label htmlFor="caption-tags">Max tags</label>
              <input
                id="caption-tags"
                type="number"
                min={1}
                max={20}
                inputMode="numeric"
                value={maxTags}
                aria-invalid={Boolean(maxTagsError)}
                aria-describedby={maxTagsError ? "caption-tags-error" : undefined}
                onChange={(e) => setMaxTags(e.target.value)}
              />
              <FieldError id="caption-tags-error" message={maxTagsError} />
              <p className="field__help">Between 1 and 20 tags.</p>
            </div>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={busy || Boolean(maxTagsError)}
            >
              {busy ? "Captions…" : "🏷️ Caption image"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear}>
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

      {caption && (
        <>
          <StatusMessage tone="success">
            Captioned with <strong>{engine}</strong>.
          </StatusMessage>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="caption-result">Caption</label>
            <textarea
              id="caption-result"
              value={caption}
              readOnly
              rows={4}
              style={{ width: "100%" }}
            />
          </div>
          {tags.length > 0 && (
            <div className="field" style={{ marginTop: 8 }}>
              <label>Tags</label>
              <div className="chip-row">
                {tags.map((tag) => (
                  <span className="chip" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={handleCopy}>
              {copied ? "✅ Copied" : "Copy caption"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() =>
                downloadBlob(
                  new Blob([`${caption}\n\n${tags.join(", ")}`], { type: "text/plain" }),
                  "caption.txt",
                )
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
