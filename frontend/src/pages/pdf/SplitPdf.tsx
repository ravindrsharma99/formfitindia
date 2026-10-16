import { useEffect, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { usePdfThumbnails } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";

const TOOL = getToolById("split-pdf")!;

export function SplitPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [ranges, setRanges] = useState("");
  const [isZip, setIsZip] = useState(false);

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);

  useEffect(() => {
    run.reset();
    setIsZip(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, ranges]);

  async function handleSplit() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("ranges", ranges);

    const result = await run.run("/api/v1/pdf/split", form, {
      fallbackFilename: "formfit-split.pdf",
    });
    if (result) {
      setIsZip(result.blob.type === "application/zip" || result.filename.endsWith(".zip"));
    }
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
            <div className="field">
              <label htmlFor="split-ranges">Page groups (optional)</label>
              <input
                id="split-ranges"
                type="text"
                placeholder="e.g. 1-2; 3-4; 5"
                value={ranges}
                onChange={(e) => setRanges(e.target.value)}
              />
              <span className="field__help">
                Separate groups with a semicolon. Leave empty to split every page
                into its own PDF. Multiple files download as a ZIP.
              </span>
            </div>
          </div>

          <PdfPageGrid
            pages={thumbs.pages}
            loading={thumbs.loading}
            error={thumbs.error}
            readOnly
            label="Pages you can split"
          />

          {!thumbs.error && thumbs.pages.length > 0 && (
            <p className="page-grid__summary" role="status">
              {thumbs.pageCount} page{thumbs.pageCount === 1 ? "" : "s"} available to split —
              use the numbers above to group them.
            </p>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleSplit}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Splitting…" : "✂️ Split PDF"}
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Splitting" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title={isZip ? "Your split files are ready (ZIP)" : "Your split PDF is ready"}
          stats={[
            { label: "Groups", value: ranges ? String(ranges.split(";").filter((s) => s.trim()).length) : "Auto" },
            { label: "Size", value: formatBytes(run.result.size) },
            { label: "Format", value: isZip ? "ZIP" : "PDF" },
            { label: "Saved", value: "✓" },
          ]}
          onDownload={() => run.download()}
          onReset={() => {
            selection.clearFiles();
            run.reset();
          }}
          downloadLabel={isZip ? "Download ZIP" : "Download PDF"}
        />
      )}
    </ToolLayout>
  );
}
