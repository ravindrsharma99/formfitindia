import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { ApiError, postForJson } from "../../utils/api";
import { cx } from "../../utils/cx";

const TOOL = getToolById("pdf-bookmarks")!;

interface Bookmark {
  level: number;
  title: string;
  page: number;
}

interface BookmarksResponse {
  ok: boolean;
  toc: Bookmark[];
}

function normalize(entries: Bookmark[] | undefined): Bookmark[] {
  return (entries ?? []).map((entry) => ({
    level: Math.min(6, Math.max(1, Number(entry.level) || 1)),
    title: String(entry.title ?? ""),
    page: Math.max(1, Number(entry.page) || 1),
  }));
}

export function PdfBookmarks() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const selectedFile = selection.files[0];

  useEffect(() => {
    setBookmarks([]);
    setLoaded(false);
    setLoadError(null);
    setSubmitted(false);
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  async function handleLoad() {
    if (!selectedFile) return;
    setLoading(true);
    setLoadError(null);
    try {
      const form = new FormData();
      form.append("file", selectedFile.file);
      form.append("toc", "");
      const res = await postForJson<BookmarksResponse>("/api/v1/pdf/bookmarks", form);
      setBookmarks(normalize(res.toc));
      setLoaded(true);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Could not read this PDF's bookmarks.");
    } finally {
      setLoading(false);
    }
  }

  function updateRow(index: number, patch: Partial<Bookmark>) {
    setBookmarks((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    setBookmarks((prev) => [...prev, { level: 1, title: "", page: 1 }]);
  }

  function removeRow(index: number) {
    setBookmarks((prev) => prev.filter((_, i) => i !== index));
  }

  const rowErrors = bookmarks.map((row) => (row.title.trim() ? null : "Title is required."));
  const invalid = rowErrors.some(Boolean);

  async function handleApply() {
    if (!selectedFile) return;
    setSubmitted(true);
    run.reset();
    if (invalid) return;

    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("toc", JSON.stringify(bookmarks));
    await run.run("/api/v1/pdf/bookmarks", form, { fallbackFilename: "bookmarks.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setBookmarks([]);
    setLoaded(false);
    setLoadError(null);
    setSubmitted(false);
    run.reset();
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
      {selection.error && <StatusMessage tone="error">{selection.error}</StatusMessage>}
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      {selectedFile && (
        <>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleLoad}
              disabled={loading || run.isProcessing}
            >
              {loading ? "Loading…" : "📖 Load bookmarks"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={addRow}
              disabled={loading || run.isProcessing}
            >
              + Add bookmark
            </button>
          </div>

          {loadError && <StatusMessage tone="error">{loadError}</StatusMessage>}
          {loaded && !bookmarks.length && (
            <StatusMessage tone="info">
              This PDF has no bookmarks yet. Add a row below to create one.
            </StatusMessage>
          )}

          {bookmarks.length > 0 && (
            <div className="bm-list">
              <div className="bm-row bm-row--head" aria-hidden="true">
                <span>Level</span>
                <span>Title</span>
                <span>Page</span>
                <span />
              </div>
              {bookmarks.map((row, index) => (
                <div className="bm-row" key={index}>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    aria-label={`Level for bookmark ${index + 1}`}
                    value={row.level}
                    onChange={(event) =>
                      updateRow(index, { level: Number(event.target.value) || 1 })
                    }
                  />
                  <div className={cx("bm-title", submitted && rowErrors[index] && "field--invalid")}>
                    <input
                      type="text"
                      aria-label={`Title for bookmark ${index + 1}`}
                      placeholder="Section title"
                      value={row.title}
                      aria-invalid={Boolean(submitted && rowErrors[index])}
                      aria-describedby={
                        submitted && rowErrors[index] ? `bm-error-${index}` : undefined
                      }
                      onChange={(event) => updateRow(index, { title: event.target.value })}
                    />
                    <FieldError id={`bm-error-${index}`} message={submitted ? rowErrors[index] : null} />
                  </div>
                  <input
                    type="number"
                    min={1}
                    aria-label={`Page for bookmark ${index + 1}`}
                    value={row.page}
                    onChange={(event) => updateRow(index, { page: Number(event.target.value) || 1 })}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove bookmark ${index + 1}`}
                    onClick={() => removeRow(index)}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleApply}
              disabled={run.isProcessing || loading || (submitted && invalid)}
            >
              {run.isProcessing ? "Applying…" : "💾 Apply & download"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear}>
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Applying bookmarks" />}
      {run.error && <StatusMessage tone="error">{run.error}</StatusMessage>}
      {run.result && (
        <ResultPanel
          title="Bookmarks updated"
          stats={[
            { label: "Bookmarks", value: String(bookmarks.length) },
            { label: "Size", value: `${Math.max(1, Math.round(run.result.size / 1024))} KB` },
          ]}
          onDownload={() => run.download("bookmarks.pdf")}
          onReset={handleClear}
          downloadLabel="Download PDF"
        />
      )}
    </ToolLayout>
  );
}
