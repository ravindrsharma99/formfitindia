import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";

const TOOL = getToolById("pdf-to-jpg")!;

export function PdfToJpg() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [dpi, setDpi] = useState(150);
  const [quality, setQuality] = useState(85);
  const [pageCount, setPageCount] = useState(0);

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    setPageCount(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, dpi, quality]);

  async function handleConvert() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("dpi", String(dpi));
    form.append("quality", String(quality));

    const result = await run.run("/api/v1/pdf/to-jpg", form, {
      fallbackFilename: "formfit-pages.zip",
    });
    if (result) {
      setPageCount(result.filename.endsWith(".zip") ? -1 : 1);
    }
  }

  const isZip = run.result?.blob.type === "application/zip" || run.result?.filename.endsWith(".zip");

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
          <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="jpg-dpi">Resolution (DPI): {dpi}</label>
              <input
                id="jpg-dpi"
                type="range"
                min={72}
                max={300}
                step={6}
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
              />
              <span className="field__help">Higher DPI means sharper but larger images.</span>
            </div>
            <div className="field">
              <label htmlFor="jpg-quality">JPEG quality: {quality}</label>
              <input
                id="jpg-quality"
                type="range"
                min={30}
                max={100}
                step={5}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleConvert}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Converting…" : "🖼️ Convert to JPG"}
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Rendering pages" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title={isZip ? "All pages exported (ZIP)" : "Page exported"}
          stats={[
            { label: "Pages", value: isZip ? "Multiple" : "1" },
            { label: "DPI", value: String(dpi) },
            { label: "Size", value: formatBytes(run.result.size) },
            { label: "Format", value: isZip ? "ZIP of JPGs" : "JPG" },
          ]}
          onDownload={() => run.download()}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPageCount(0);
          }}
          downloadLabel={isZip ? "Download ZIP" : "Download JPG"}
        >
          {pageCount > 0 && (
            <p className="field__help" style={{ marginTop: 8 }}>
              Tip: for a single page, download directly. For many pages, you get a ZIP.
            </p>
          )}
        </ResultPanel>
      )}
    </ToolLayout>
  );
}
