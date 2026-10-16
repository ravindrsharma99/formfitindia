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

const TOOL = getToolById("delete-pdf-pages")!;

export function DeletePdfPages() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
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
  const wouldDeleteAll = pageCount > 0 && marked.length >= pageCount;
  const valid = spec.length > 0 && !wouldDeleteAll && !invalidRange;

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

  async function handleDelete() {
    if (!selectedFile || !valid) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("pages", spec);
    await run.run("/api/v1/pdf/delete-pages", form, { fallbackFilename: "edited.pdf" });
  }

  const summary =
    marked.length === 0
      ? "Click a page to mark it for deletion."
      : pageCount > 0
        ? `${marked.length} of ${pageCount} page${pageCount === 1 ? "" : "s"} will be deleted.`
        : `${marked.length} page${marked.length === 1 ? "" : "s"} will be deleted.`;

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a PDF here"
        hint="PDF • up to 25 MB"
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
          <div className="field-grid" style={{ marginTop: 16, maxWidth: 520 }}>
            <div className="field">
              <label htmlFor="del-pages">Pages to delete</label>
              <input
                id="del-pages"
                type="text"
                placeholder="e.g. 1,4,7-9"
                value={pages}
                onChange={(e) => setPages(e.target.value)}
              />
              <span className="field__help">
                Click a 🗑 icon on any page below, or type pages directly. Page numbering
                starts at 1.
              </span>
            </div>
          </div>

          <PdfPageGrid
            pages={thumbs.pages}
            loading={thumbs.loading}
            error={thumbs.error}
            marked={marked}
            action="delete"
            onToggle={togglePage}
            label="Pages to delete"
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
              <p
                className={
                  wouldDeleteAll
                    ? "page-grid__summary page-grid__summary--warning"
                    : "page-grid__summary"
                }
                role="status"
              >
                {summary}
              </p>
            )
          )}
          {wouldDeleteAll && !invalidRange && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>At least one page must remain — you can't delete every page.</span>
            </div>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleDelete}
              disabled={run.isProcessing || !valid}
            >
              {run.isProcessing ? "Deleting…" : "🗑️ Delete pages"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Deleting pages" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Pages deleted"
          stats={[
            { label: "Removed", value: spec || "—" },
            { label: "Size", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
            { label: "Saved", value: "✓" },
          ]}
          onDownload={() => run.download("edited.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
          }}
          downloadLabel="Download PDF"
        />
      )}
    </ToolLayout>
  );
}
