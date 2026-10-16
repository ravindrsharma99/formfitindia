import { useEffect, useState } from "react";

import { ToolLayout } from "./ToolLayout";
import { ResultPanel } from "./ResultPanel";
import { DropZone } from "../ui/DropZone";
import { FieldError } from "../ui/FieldError";
import { ImageGrid } from "../image/ImageGrid";
import { ProgressBar } from "../ui/ProgressBar";
import type { Tool } from "../../types/tool";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";
import { cx } from "../../utils/cx";
import { numberField } from "../../utils/validation";

interface ImagesToPdfToolProps {
  tool: Tool;
  /** Heading shown on the drop zone. */
  dropLabel?: string;
}

const validateMargin = numberField({
  label: "Margin",
  integer: true,
  min: 0,
  max: 50,
  optional: true,
});

/**
 * Shared images → PDF tool. Both the "Image to PDF" and "JPG to PDF" tools are
 * powered by the same `/image/to-pdf` endpoint.
 */
export function ImagesToPdfTool({ tool, dropLabel }: ImagesToPdfToolProps) {
  const selection = useFileSelection({
    accept: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp", "image/tiff"],
    previewPrefix: "image/",
    maxFiles: 20,
  });

  const run = useToolRun();
  const [pageSize, setPageSize] = useState("fit");
  const [marginMm, setMarginMm] = useState("0");
  const [fitMode, setFitMode] = useState("contain");
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection.files.length]);

  const marginError = validateMargin(marginMm);

  async function handleConvert() {
    if (selection.files.length === 0 || marginError) return;
    const form = new FormData();
    selection.files.forEach((item) => form.append("files", item.file));
    form.append("page_size", pageSize);
    form.append("margin_mm", marginMm || "0");
    form.append("fit_mode", fitMode);

    setPageCount(0);
    const result = await run.run("/api/v1/image/to-pdf", form, {
      fallbackFilename: "formfit-images.pdf",
    });
    if (result) setPageCount(selection.files.length);
  }

  const totalSize = selection.files.reduce((sum, f) => sum + f.file.size, 0);

  return (
    <ToolLayout
      tool={tool}
      info={[
        {
          title: "How it works",
          items: [
            "Add one or more images (drag to reorder).",
            "Choose a page size and margins.",
            "Convert and download your PDF.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "One image per page.",
            "Portrait and landscape images are both supported.",
            "Transparent areas are filled with white.",
          ],
        },
      ]}
    >
      <DropZone
        accept="image/*"
        multiple
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        disabled={selection.isFull}
        label={dropLabel ?? "Drag & drop images here"}
        hint="JPG, PNG, WebP, GIF, BMP or TIFF • up to 20 files • 25 MB each"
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

      <ImageGrid
        items={selection.files}
        onMove={selection.moveFile}
        onRemove={(id) => selection.removeFile(id)}
      />

      {selection.files.length > 0 ? (
        <>
          <p className="field__help" style={{ marginTop: 12 }}>
            {selection.files.length} image{selection.files.length > 1 ? "s" : ""} •{" "}
            {formatBytes(totalSize)} total • Order shown = page order
          </p>

          <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor={`${tool.id}-page-size`}>Page size</label>
              <select
                id={`${tool.id}-page-size`}
                value={pageSize}
                onChange={(event) => setPageSize(event.target.value)}
              >
                <option value="fit">Fit to each image</option>
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
              </select>
            </div>

            {pageSize !== "fit" && (
              <>
                <div className={cx("field", marginError && "field--invalid")}>
                  <label htmlFor={`${tool.id}-margin`}>Margin (mm)</label>
                  <input
                    id={`${tool.id}-margin`}
                    type="number"
                    min={0}
                    max={50}
                    value={marginMm}
                    aria-invalid={Boolean(marginError)}
                    aria-describedby={marginError ? `${tool.id}-margin-error` : undefined}
                    onChange={(event) => setMarginMm(event.target.value)}
                  />
                  <FieldError id={`${tool.id}-margin-error`} message={marginError} />
                </div>
                <div className="field">
                  <label htmlFor={`${tool.id}-fit`}>Image fitting</label>
                  <select
                    id={`${tool.id}-fit`}
                    value={fitMode}
                    onChange={(event) => setFitMode(event.target.value)}
                  >
                    <option value="contain">Fit inside page</option>
                    <option value="cover">Fill page (crop)</option>
                  </select>
                </div>
              </>
            )}
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleConvert}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Converting…" : "📄 Convert to PDF"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
              }}
            >
              Clear all
            </button>
          </div>
        </>
      ) : (
        <div className="empty-state" style={{ marginTop: 16 }}>
          <div className="empty-state__icon" aria-hidden="true">
            🖼️
          </div>
          <p style={{ margin: 0 }}>No images yet. Add some to build your PDF.</p>
        </div>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Creating PDF" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}

      {run.result && (
        <ResultPanel
          title="Your PDF is ready"
          stats={[
            { label: "Pages", value: String(pageCount) },
            { label: "Page size", value: pageSize === "fit" ? "Fit" : pageSize.toUpperCase() },
            { label: "File size", value: formatBytes(run.result.size) },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("formfit-images.pdf")}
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
