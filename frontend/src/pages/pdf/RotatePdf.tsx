import { useEffect, useMemo, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { PdfPreview } from "../../components/pdf/PdfPreview";
import { formatPageSpec, parsePageSpec } from "../../components/pdf/pageSpec";
import { firstSelectedPage } from "../../components/pdf/pdfPreviewUtils";
import { usePdfThumbnails } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("rotate-pdf")!;

export function RotatePdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [degrees, setDegrees] = useState(90);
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
  }, [selectedFile?.id, degrees, pages]);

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

  async function handleRotate() {
    if (!selectedFile || invalidRange) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("degrees", String(degrees));
    form.append("pages", spec);
    await run.run("/api/v1/pdf/rotate", form, { fallbackFilename: "rotated.pdf" });
  }

  const rotateSummary =
    marked.length === 0
      ? "No pages selected — every page will be rotated. Click a page to target just that page."
      : pageCount > 0
        ? `${marked.length} of ${pageCount} page${pageCount === 1 ? "" : "s"} will be rotated by ${degrees}°.`
        : `${marked.length} page${marked.length === 1 ? "" : "s"} will be rotated by ${degrees}°.`;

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
          <div className="pdf-live-editor">
            <div className="pdf-live-editor__preview">
              <PdfPreview
                file={selectedFile.file}
                rotation={degrees}
                page={firstSelectedPage(pages)}
              />
              <p className="field__help" style={{ marginTop: 8 }}>
                Live preview rotates the shown page by the selected angle. The first page
                number in the selection is previewed; use ◀ ▶ to check other pages.
              </p>
            </div>

            <div className="pdf-live-editor__controls">
              <div className="field-grid field-grid--2">
                <div className="field">
                  <label htmlFor="rpd">Rotation</label>
                  <select id="rpd" value={degrees} onChange={(e) => setDegrees(Number(e.target.value))}>
                    <option value={90}>90° clockwise</option>
                    <option value={180}>180°</option>
                    <option value={270}>270° clockwise</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="rp-pages">Pages (optional)</label>
                  <input
                    id="rp-pages"
                    type="text"
                    placeholder="e.g. 1,3,5-7 — blank rotates all"
                    value={pages}
                    onChange={(e) => setPages(e.target.value)}
                  />
                  <span className="field__help">Leave blank to rotate every page.</span>
                </div>
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleRotate}
                  disabled={run.isProcessing || invalidRange}
                >
                  {run.isProcessing ? "Rotating…" : "🔄 Rotate PDF"}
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
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <PdfPageGrid
              pages={thumbs.pages}
              loading={thumbs.loading}
              error={thumbs.error}
              marked={marked}
              action="select"
              onToggle={togglePage}
              previewRotation={degrees}
              label="Pages to rotate"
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
                  {rotateSummary}
                </p>
              )
            )}
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Rotating" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="PDF rotated"
          stats={[
            { label: "Rotation", value: `${degrees}°` },
            { label: "Pages", value: spec.trim() || "All" },
            { label: "Size", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("rotated.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
          }}
          downloadLabel="Download rotated PDF"
        />
      )}
    </ToolLayout>
  );
}
