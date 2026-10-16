import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { cx } from "../../utils/cx";

const TOOL = getToolById("pdf-attachments")!;

type Mode = "extract" | "add";

const MODES: { value: Mode; label: string }[] = [
  { value: "extract", label: "Extract" },
  { value: "add", label: "Add" },
];

export function PdfAttachments() {
  const pdfSelection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const attachSelection = useFileSelection({ accept: [], maxFiles: 10 });
  const run = useToolRun();

  const [mode, setMode] = useState<Mode>("extract");

  const pdfFile = pdfSelection.files[0];

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfFile?.id, attachSelection.files.length, mode]);

  async function handleRun() {
    if (!pdfFile) return;
    if (mode === "extract") {
      const form = new FormData();
      form.append("file", pdfFile.file);
      await run.run("/api/v1/pdf/attachments/extract", form, {
        fallbackFilename: "attachments.zip",
      });
      return;
    }
    if (!attachSelection.files.length) return;
    const form = new FormData();
    form.append("file", pdfFile.file);
    for (const item of attachSelection.files) {
      form.append("attachments", item.file);
    }
    await run.run("/api/v1/pdf/attachments/add", form, {
      fallbackFilename: "with-attachments.pdf",
    });
  }

  function handleClear() {
    pdfSelection.clearFiles();
    attachSelection.clearFiles();
    setMode("extract");
    run.reset();
  }

  const canRun = Boolean(pdfFile) && (mode === "extract" || attachSelection.files.length > 0);

  return (
    <ToolLayout tool={TOOL}>
      <div className="tool-tabs" role="tablist" aria-label="Attachment mode">
        {MODES.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={option.value === mode}
            className={cx("tool-tab", option.value === mode && "tool-tab--active")}
            onClick={() => setMode(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <h2 className="sr-only">Select the PDF</h2>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={pdfSelection.isDragging}
        hasError={Boolean(pdfSelection.error)}
        label="Drag & drop the PDF here"
        hint="PDF only • up to 25 MB"
        onFiles={pdfSelection.addFiles}
        onDragEnter={pdfSelection.onDragEnter}
        onDragOver={pdfSelection.onDragOver}
        onDragLeave={pdfSelection.onDragLeave}
        onDrop={pdfSelection.onDrop}
      />
      {pdfSelection.error && <StatusMessage tone="error">{pdfSelection.error}</StatusMessage>}
      <FileList files={pdfSelection.files} onRemove={(id) => pdfSelection.removeFile(id)} />

      {mode === "add" && (
        <>
          <h2 className="sr-only">Select files to attach</h2>
          <DropZone
            accept=""
            multiple
            isDragging={attachSelection.isDragging}
            hasError={Boolean(attachSelection.error)}
            label="Drag & drop files to embed (one or more)"
            hint="Any file type • up to 25 MB each"
            onFiles={attachSelection.addFiles}
            onDragEnter={attachSelection.onDragEnter}
            onDragOver={attachSelection.onDragOver}
            onDragLeave={attachSelection.onDragLeave}
            onDrop={attachSelection.onDrop}
          />
          {attachSelection.error && <StatusMessage tone="error">{attachSelection.error}</StatusMessage>}
          <FileList files={attachSelection.files} onRemove={(id) => attachSelection.removeFile(id)} />
        </>
      )}

      {pdfFile && (
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleRun}
            disabled={run.isProcessing || !canRun}
          >
            {run.isProcessing
              ? "Working…"
              : mode === "extract"
                ? "📦 Extract attachments"
                : "📎 Add attachments"}
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleClear}>
            Clear
          </button>
        </div>
      )}

      {pdfFile && mode === "add" && !attachSelection.files.length && (
        <p className="field__help" style={{ marginTop: 8 }}>
          Add at least one file to embed in the PDF.
        </p>
      )}

      {run.isProcessing && (
        <ProgressBar
          value={run.progress}
          label={mode === "extract" ? "Extracting attachments" : "Embedding attachments"}
        />
      )}
      {run.error && <StatusMessage tone="error">{run.error}</StatusMessage>}

      {run.result && (
        <ResultPanel
          title={mode === "extract" ? "Attachments extracted" : "Attachments embedded"}
          stats={[
            {
              label: "Result",
              value: mode === "extract" ? "ZIP archive" : "PDF",
            },
            { label: "Size", value: `${Math.max(1, Math.round(run.result.size / 1024))} KB` },
          ]}
          onDownload={() =>
            run.download(mode === "extract" ? "attachments.zip" : "with-attachments.pdf")
          }
          onReset={handleClear}
          downloadLabel={mode === "extract" ? "Download attachments (ZIP)" : "Download PDF"}
        />
      )}
    </ToolLayout>
  );
}
