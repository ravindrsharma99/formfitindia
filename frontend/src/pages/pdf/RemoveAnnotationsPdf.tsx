import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { cx } from "../../utils/cx";
import { pageSelection } from "../../utils/validation";

const TOOL = getToolById("pdf-remove-annotations")!;

const validatePages = pageSelection({ label: "Page selection", optional: true });

export function RemoveAnnotationsPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [pages, setPages] = useState("");

  const selectedFile = selection.files[0];
  const pagesError = validatePages(pages);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, pages]);

  async function handleRun() {
    if (!selectedFile || pagesError) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    if (pages.trim()) form.append("pages", pages.trim());
    await run.run("/api/v1/pdf/remove-annotations", form, {
      fallbackFilename: "no-annotations.pdf",
    });
  }

  function handleClear() {
    selection.clearFiles();
    setPages("");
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
            <div className={cx("field", pagesError && "field--invalid")}>
              <label htmlFor="remove-annot-pages">Pages (optional)</label>
              <input
                id="remove-annot-pages"
                type="text"
                placeholder="e.g. 1-3 or 2,5,7"
                value={pages}
                aria-invalid={Boolean(pagesError)}
                aria-describedby={pagesError ? "remove-annot-pages-error" : undefined}
                onChange={(e) => setPages(e.target.value)}
              />
              <FieldError id="remove-annot-pages-error" message={pagesError} />
              <span className="field__help">Leave blank to clean every page.</span>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing || Boolean(pagesError)}
            >
              {run.isProcessing ? "Removing…" : "🧹 Remove annotations"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear}>
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Removing annotations" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Annotations removed"
          stats={[
            { label: "Pages", value: pages.trim() || "All" },
            { label: "Size", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("no-annotations.pdf")}
          onReset={handleClear}
          downloadLabel="Download cleaned PDF"
        />
      )}
    </ToolLayout>
  );
}
