import { useEffect, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { PdfPreview, type PdfPageSize } from "../../components/pdf/PdfPreview";
import { resolveTargetPoints } from "../../components/pdf/pdfPreviewUtils";
import { usePdfThumbnails } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("pdf-page-size")!;

const TARGETS = [
  { value: "a4", label: "A4" },
  { value: "letter", label: "Letter" },
  { value: "legal", label: "Legal" },
  { value: "fit", label: "Fit to content" },
];

const ORIENTATIONS = [
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
];

export function PageSizePdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [target, setTarget] = useState("a4");
  const [orientation, setOrientation] = useState("portrait");
  const [pageSize, setPageSize] = useState<PdfPageSize | null>(null);

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);

  useEffect(() => {
    setPageSize(null);
  }, [selectedFile?.id]);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, target, orientation]);

  const targetPoints = resolveTargetPoints(target, orientation);
  const targetLabel =
    target === "fit" ? "Fit to content" : `${target.toUpperCase()} · ${orientation}`;

  // Represent the resulting page box relative to the source page.
  let boxWidthPct = 100;
  let boxHeightPct = 100;
  if (targetPoints && pageSize && pageSize.width > 0 && pageSize.height > 0) {
    const fitScale = Math.min(
      pageSize.width / targetPoints.width,
      pageSize.height / targetPoints.height,
    );
    boxWidthPct = ((targetPoints.width * fitScale) / pageSize.width) * 100;
    boxHeightPct = ((targetPoints.height * fitScale) / pageSize.height) * 100;
  }

  async function handleRun() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("target", target);
    form.append("orientation", orientation);
    await run.run("/api/v1/pdf/page-size", form, { fallbackFilename: "resized.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setTarget("a4");
    setOrientation("portrait");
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
        <div className="pdf-live-editor">
          <div className="pdf-live-editor__preview">
            <PdfPreview
              file={selectedFile.file}
              onPageSize={setPageSize}
              overlay={
                pageSize ? (
                  <div className="page-size-overlay" aria-hidden="true">
                    <div
                      className="page-size-overlay__box"
                      style={{ width: `${boxWidthPct}%`, height: `${boxHeightPct}%` }}
                    >
                      <span className="page-size-overlay__label">{targetLabel}</span>
                    </div>
                  </div>
                ) : undefined
              }
            />
            <p className="field__help" style={{ marginTop: 8 }}>
              The dashed box shows the resulting page size relative to the current page.
            </p>
          </div>

          <div className="pdf-live-editor__controls">
            <div className="field-grid field-grid--2">
              <div className="field">
                <label htmlFor="page-size-target">Paper size</label>
                <select
                  id="page-size-target"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  {TARGETS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="page-size-orientation">Orientation</label>
                <select
                  id="page-size-orientation"
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value)}
                >
                  {ORIENTATIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleRun}
                disabled={run.isProcessing}
              >
                {run.isProcessing ? "Resizing…" : "📃 Convert page size"}
              </button>
              <button type="button" className="btn btn--ghost" onClick={handleClear}>
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedFile && (
        <>
          <PdfPageGrid
            pages={thumbs.pages}
            loading={thumbs.loading}
            error={thumbs.error}
            readOnly
            label="Pages in this document"
          />
          {!thumbs.error && thumbs.pages.length > 0 && (
            <p className="page-grid__summary" role="status">
              The new size is applied to every page.
            </p>
          )}
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Converting page size" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Page size updated"
          stats={[
            { label: "Size", value: target === "fit" ? "Fit" : target.toUpperCase() },
            { label: "Orientation", value: orientation },
            { label: "File", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("resized.pdf")}
          onReset={handleClear}
          downloadLabel="Download resized PDF"
        />
      )}
    </ToolLayout>
  );
}
