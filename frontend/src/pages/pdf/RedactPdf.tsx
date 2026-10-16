import { useEffect, useMemo, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { formatPageSpec, parsePageSpec } from "../../components/pdf/pageSpec";
import { usePdfThumbnails } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("redact-pdf")!;

export function RedactPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [terms, setTerms] = useState("");
  const [pages, setPages] = useState("");

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);
  const pageCount = thumbs.pageCount;

  // The text input is the single source of truth; the grid marks are derived.
  const marked = useMemo(
    () => parsePageSpec(pages, pageCount > 0 ? pageCount : undefined),
    [pages, pageCount],
  );
  const outOfRange = useMemo(
    () => (pageCount > 0 ? parsePageSpec(pages).filter((page) => page > pageCount) : []),
    [pages, pageCount],
  );
  const spec = formatPageSpec(marked);
  const invalidRange = outOfRange.length > 0;

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, pages]);

  // Start with a clean selection whenever the user picks a different file.
  useEffect(() => {
    setPages("");
  }, [selectedFile?.id]);

  function togglePage(page: number) {
    const next = new Set(marked);
    if (next.has(page)) next.delete(page);
    else next.add(page);
    setPages(formatPageSpec(Array.from(next)));
  }

  async function handleRun() {
    if (!selectedFile || !terms.trim() || invalidRange) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("terms", terms);
    if (spec) form.append("pages", spec);
    await run.run("/api/v1/pdf/redact", form, { fallbackFilename: "redacted.pdf" });
  }

  const summary =
    marked.length === 0
      ? "No pages selected — all pages will be searched for the terms."
      : pageCount > 0
        ? `${marked.length} of ${pageCount} page${pageCount === 1 ? "" : "s"} will be searched.`
        : `${marked.length} page${marked.length === 1 ? "" : "s"} will be searched.`;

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
          <div className="field-grid" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="redact-terms">Words or phrases to redact</label>
              <textarea
                id="redact-terms"
                rows={4}
                value={terms}
                placeholder={"One per line, or comma separated\ne.g. Aadhaar number, 1234 5678 9012"}
                onChange={(e) => setTerms(e.target.value)}
              />
              <p className="field__help">
                Every occurrence is blacked out and removed from the file permanently.
              </p>
            </div>
            <div className="field">
              <label htmlFor="redact-pages">Pages (optional)</label>
              <input
                id="redact-pages"
                type="text"
                placeholder="e.g. 1-3 or 2,5,7"
                value={pages}
                onChange={(e) => setPages(e.target.value)}
              />
              <p className="field__help">
                Click a page below to target it, or type pages directly. Leave blank to
                search all pages.
              </p>
            </div>
          </div>

          <PdfPageGrid
            pages={thumbs.pages}
            loading={thumbs.loading}
            error={thumbs.error}
            marked={marked}
            action="select"
            onToggle={togglePage}
            label="Pages to redact"
          />

          {invalidRange ? (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>
                Page {outOfRange.join(", ")}{" "}
                {outOfRange.length === 1 ? "is" : "are"} beyond this document's {pageCount}{" "}
                page{pageCount === 1 ? "" : "s"}.
              </span>
            </div>
          ) : (
            !thumbs.error && (
              <p className="page-grid__summary" role="status">
                {summary}
              </p>
            )
          )}
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing || !terms.trim() || invalidRange}
            >
              {run.isProcessing ? "Redacting…" : "🖍️ Redact PDF"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
                setTerms("");
                setPages("");
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Redacting" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="PDF redacted"
          onDownload={() => run.download("redacted.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setTerms("");
            setPages("");
          }}
          downloadLabel="Download redacted PDF"
        />
      )}
    </ToolLayout>
  );
}
