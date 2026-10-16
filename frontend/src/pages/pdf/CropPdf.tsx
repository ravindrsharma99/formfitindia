import { useEffect, useMemo, useState } from "react";

import { PdfPreview, type PdfPageSize } from "../../components/pdf/PdfPreview";
import { firstSelectedPage, pointsToPx, pxToPoints } from "../../components/pdf/pdfPreviewUtils";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { ImageCropper } from "../../components/ui/ImageCropper";
import type { CropBox } from "../../components/ui/ImageCropper";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { clamp } from "../../utils/crop";
import { cx } from "../../utils/cx";
import { compose, numberField, pageSelection } from "../../utils/validation";

const TOOL = getToolById("pdf-crop")!;

const validateLeft = numberField({ label: "Left", min: 0 });
const validateTop = numberField({ label: "Top", min: 0 });
const validatePages = pageSelection({ label: "Page selection", optional: true });

/** Right must be greater than left; combine with the numeric rules. */
function validateRight(left: string) {
  return compose(numberField({ label: "Right", min: 0 }), (value: string) => {
    const l = Number(left);
    const r = Number(value);
    if (left.trim() && value.trim() && Number.isFinite(l) && Number.isFinite(r) && r <= l) {
      return "Right must be greater than left.";
    }
    return null;
  });
}

/** Bottom must be greater than top; combine with the numeric rules. */
function validateBottom(top: string) {
  return compose(numberField({ label: "Bottom", min: 0 }), (value: string) => {
    const t = Number(top);
    const b = Number(value);
    if (top.trim() && value.trim() && Number.isFinite(t) && Number.isFinite(b) && b <= t) {
      return "Bottom must be greater than top.";
    }
    return null;
  });
}

export function CropPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [left, setLeft] = useState("0");
  const [top, setTop] = useState("0");
  const [right, setRight] = useState("595");
  const [bottom, setBottom] = useState("842");
  const [pages, setPages] = useState("");
  const [pageSize, setPageSize] = useState<PdfPageSize | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  const selectedFile = selection.files[0];

  // Reset the preview-derived state whenever a new document is chosen.
  useEffect(() => {
    setPageSize(null);
    setImageUrl(null);
  }, [selectedFile?.id]);

  // The interactive crop box (natural preview pixels) mirrors the point fields.
  const cropBox: CropBox = useMemo(() => {
    const box: CropBox = {
      left: pointsToPx(Number(left) || 0),
      top: pointsToPx(Number(top) || 0),
      right: pointsToPx(Number(right) || 0),
      bottom: pointsToPx(Number(bottom) || 0),
    };
    if (!pageSize) return box;
    return {
      left: clamp(box.left, 0, pageSize.width),
      top: clamp(box.top, 0, pageSize.height),
      right: clamp(box.right, 0, pageSize.width),
      bottom: clamp(box.bottom, 0, pageSize.height),
    };
  }, [left, top, right, bottom, pageSize]);

  function handleCropChange(box: CropBox) {
    setLeft(String(Math.round(pxToPoints(box.left))));
    setTop(String(Math.round(pxToPoints(box.top))));
    setRight(String(Math.round(pxToPoints(box.right))));
    setBottom(String(Math.round(pxToPoints(box.bottom))));
  }

  const leftError = validateLeft(left);
  const topError = validateTop(top);
  const rightError = validateRight(left)(right);
  const bottomError = validateBottom(top)(bottom);
  const pagesError = validatePages(pages);
  const invalid = Boolean(leftError || topError || rightError || bottomError || pagesError);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, left, top, right, bottom, pages]);

  async function handleRun() {
    if (!selectedFile || invalid) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("left", left);
    form.append("top", top);
    form.append("right", right);
    form.append("bottom", bottom);
    if (pages.trim()) form.append("pages", pages.trim());
    await run.run("/api/v1/pdf/crop", form, { fallbackFilename: "cropped.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setLeft("0");
    setTop("0");
    setRight("595");
    setBottom("842");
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
        <div className="pdf-live-editor">
          <div className="pdf-live-editor__preview">
            <PdfPreview
              file={selectedFile.file}
              page={firstSelectedPage(pages)}
              onPageSize={setPageSize}
              onImageUrl={setImageUrl}
              overlay={
                imageUrl && pageSize ? (
                  <div className="crop-overlay">
                    <ImageCropper
                      src={imageUrl}
                      naturalWidth={pageSize.width}
                      naturalHeight={pageSize.height}
                      value={cropBox}
                      onChange={handleCropChange}
                      alt="Crop selection over the current PDF page"
                    />
                  </div>
                ) : undefined
              }
            />
            <p className="field__help" style={{ marginTop: 8 }}>
              Drag the shaded region to move it, or the handles to resize. The point
              values on the right update live.
            </p>
          </div>

          <div className="pdf-live-editor__controls">
            <div className="field-grid field-grid--2">
              <div className={cx("field", leftError && "field--invalid")}>
                <label htmlFor="crop-left">Left (points)</label>
                <input
                  id="crop-left"
                  type="number"
                  min={0}
                  value={left}
                  aria-invalid={Boolean(leftError)}
                  aria-describedby={leftError ? "crop-left-error" : undefined}
                  onChange={(e) => setLeft(e.target.value)}
                />
                <FieldError id="crop-left-error" message={leftError} />
              </div>
              <div className={cx("field", topError && "field--invalid")}>
                <label htmlFor="crop-top">Top (points)</label>
                <input
                  id="crop-top"
                  type="number"
                  min={0}
                  value={top}
                  aria-invalid={Boolean(topError)}
                  aria-describedby={topError ? "crop-top-error" : undefined}
                  onChange={(e) => setTop(e.target.value)}
                />
                <FieldError id="crop-top-error" message={topError} />
              </div>
              <div className={cx("field", rightError && "field--invalid")}>
                <label htmlFor="crop-right">Right (points)</label>
                <input
                  id="crop-right"
                  type="number"
                  min={0}
                  value={right}
                  aria-invalid={Boolean(rightError)}
                  aria-describedby={rightError ? "crop-right-error" : undefined}
                  onChange={(e) => setRight(e.target.value)}
                />
                <FieldError id="crop-right-error" message={rightError} />
              </div>
              <div className={cx("field", bottomError && "field--invalid")}>
                <label htmlFor="crop-bottom">Bottom (points)</label>
                <input
                  id="crop-bottom"
                  type="number"
                  min={0}
                  value={bottom}
                  aria-invalid={Boolean(bottomError)}
                  aria-describedby={bottomError ? "crop-bottom-error" : undefined}
                  onChange={(e) => setBottom(e.target.value)}
                />
                <FieldError id="crop-bottom-error" message={bottomError} />
              </div>
              <div className={cx("field", pagesError && "field--invalid")}>
                <label htmlFor="crop-pages">Pages (optional)</label>
                <input
                  id="crop-pages"
                  type="text"
                  placeholder="e.g. 1-3 or 2,5,7"
                  value={pages}
                  aria-invalid={Boolean(pagesError)}
                  aria-describedby={pagesError ? "crop-pages-error" : undefined}
                  onChange={(e) => setPages(e.target.value)}
                />
                <FieldError id="crop-pages-error" message={pagesError} />
                <span className="field__help">Leave blank to crop every page.</span>
              </div>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleRun}
                disabled={run.isProcessing || invalid}
              >
                {run.isProcessing ? "Cropping…" : "✂️ Crop PDF"}
              </button>
              <button type="button" className="btn btn--ghost" onClick={handleClear}>
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Cropping" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="PDF cropped"
          stats={[
            { label: "Width", value: `${right} pt` },
            { label: "Height", value: `${bottom} pt` },
            { label: "Pages", value: pages.trim() || "All" },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("cropped.pdf")}
          onReset={handleClear}
          downloadLabel="Download cropped PDF"
        />
      )}
    </ToolLayout>
  );
}
