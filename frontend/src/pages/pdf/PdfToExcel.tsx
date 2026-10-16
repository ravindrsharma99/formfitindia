import { useEffect } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("pdf-to-excel")!;

export function PdfToExcel() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  async function handleRun() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    await run.run("/api/v1/pdf/to-excel", form, { fallbackFilename: "spreadsheet.xlsx" });
  }

  function handleClear() {
    selection.clearFiles();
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
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleRun}
            disabled={run.isProcessing}
          >
            {run.isProcessing ? "Converting…" : "📊 Convert to Excel"}
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleClear}>
            Clear
          </button>
        </div>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Converting to Excel" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Spreadsheet ready"
          stats={[
            { label: "Source", value: "PDF" },
            { label: "Result", value: "XLSX" },
            { label: "Size", value: `${Math.max(1, Math.round(run.result.size / 1024))} KB` },
          ]}
          onDownload={() => run.download("spreadsheet.xlsx")}
          onReset={handleClear}
          downloadLabel="Download XLSX"
        />
      )}
    </ToolLayout>
  );
}
