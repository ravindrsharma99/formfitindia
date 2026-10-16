import { useEffect, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { PdfPreview } from "../../components/pdf/PdfPreview";
import { usePdfThumbnails } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("watermark-pdf")!;

export function WatermarkPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [text, setText] = useState("CONFIDENTIAL");
  const [angle, setAngle] = useState(45);
  const [fontSize, setFontSize] = useState(48);
  const [opacity, setOpacity] = useState(0.2);

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, text, angle, fontSize, opacity]);

  async function handleWatermark() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("text", text);
    form.append("opacity", String(opacity));
    form.append("angle", String(angle));
    form.append("font_size", String(fontSize));
    await run.run("/api/v1/pdf/watermark", form, { fallbackFilename: "watermarked.pdf" });
  }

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
        <div className="pdf-live-editor">
          <div className="pdf-live-editor__preview">
            <PdfPreview
              file={selectedFile.file}
              overlay={
                <div className="watermark-overlay" aria-hidden="true">
                  <span
                    className="watermark-overlay__text"
                    style={{
                      fontSize: `calc(${fontSize} * var(--pdf-px-per-pt, 1px))`,
                      opacity,
                      transform: `rotate(${angle}deg)`,
                    }}
                  >
                    {text.trim() || "WATERMARK"}
                  </span>
                </div>
              }
            />
            <p className="field__help" style={{ marginTop: 8 }}>
              Live watermark preview — the final PDF is stamped in mid-grey on every page.
            </p>
          </div>

          <div className="pdf-live-editor__controls">
            <div className="field-grid field-grid--2">
              <div className="field">
                <label htmlFor="wm-text">Watermark text</label>
                <input
                  id="wm-text"
                  type="text"
                  maxLength={120}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="wm-size">Font size: {fontSize}px</label>
                <input
                  id="wm-size"
                  type="range"
                  min={12}
                  max={140}
                  step={2}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="wm-angle">Angle: {angle}°</label>
                <input
                  id="wm-angle"
                  type="range"
                  min={0}
                  max={180}
                  step={5}
                  value={angle}
                  onChange={(e) => setAngle(Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="wm-opacity">Opacity: {Math.round(opacity * 100)}%</label>
                <input
                  id="wm-opacity"
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                />
              </div>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleWatermark}
                disabled={run.isProcessing || text.trim().length === 0}
              >
                {run.isProcessing ? "Adding…" : "💧 Add watermark"}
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
              The watermark is stamped on all {thumbs.pageCount} page
              {thumbs.pageCount === 1 ? "" : "s"}.
            </p>
          )}
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Applying watermark" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Watermark added"
          stats={[
            { label: "Text", value: text.length > 12 ? `${text.slice(0, 12)}…` : text },
            { label: "Angle", value: `${angle}°` },
            { label: "Opacity", value: `${Math.round(opacity * 100)}%` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("watermarked.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
          }}
          downloadLabel="Download watermarked PDF"
        />
      )}
    </ToolLayout>
  );
}
