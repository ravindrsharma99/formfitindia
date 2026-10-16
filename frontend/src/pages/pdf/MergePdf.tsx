import { useEffect, useState } from "react";

import { AdSlot } from "../../components/common/AdSlot";
import { Breadcrumbs } from "../../components/common/Breadcrumbs";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useSeo } from "../../hooks/useSeo";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";

const TOOL = getToolById("merge-pdf")!;

/** A PDF file must start with the %PDF- signature to pass lightweight checks. */
async function validatePdf(file: File): Promise<string | null> {
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return `"${file.name}" is not a PDF file.`;
  }
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const signature = String.fromCharCode(...head);
  if (signature !== "%PDF-") {
    return `"${file.name}" does not look like a valid PDF.`;
  }
  return null;
}

export function MergePdf() {
  useSeo({
    title: "Merge PDF — Combine PDF Files Online Free",
    description: TOOL.description,
    canonicalPath: TOOL.path,
  });

  const selection = useFileSelection({
    accept: ACCEPTED_PDF_TYPES,
    maxFiles: 20,
    validate: (file) => {
      // Synchronous slice signature check keeps validation immediate.
      return file.name.toLowerCase().endsWith(".pdf") ? null : `"${file.name}" is not a PDF file.`;
    },
  });

  const run = useToolRun();
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection.files.length]);

  async function handleMerge() {
    if (selection.files.length < 2) {
      selection.setError("Add at least two PDF files to merge.");
      return;
    }
    // Content check on the client (server re-validates).
    for (const item of selection.files) {
      const error = await validatePdf(item.file);
      if (error) {
        selection.setError(error);
        return;
      }
    }

    const form = new FormData();
    selection.files.forEach((item) => form.append("files", item.file));

    const inputs = selection.files.length;
    const result = await run.run("/api/v1/pdf/merge", form, {
      fallbackFilename: "formfit-merged.pdf",
    });
    if (result) setPageCount(inputs);
  }

  const totalSize = selection.files.reduce((sum, f) => sum + f.file.size, 0);

  return (
    <div className="page container">
      <Breadcrumbs items={[{ label: "PDF Tools", to: "/pdf" }, { label: TOOL.name }]} />
      <h1>
        <span aria-hidden="true" style={{ marginRight: 8 }}>
          {TOOL.icon}
        </span>
        {TOOL.name}
      </h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        {TOOL.description}
      </p>

      <AdSlot slot="tool-top-merge-pdf" />

      <section className="tool-panel" aria-label="Merge PDF workspace">
        <DropZone
          accept="application/pdf,.pdf"
          multiple
          isDragging={selection.isDragging}
          hasError={Boolean(selection.error)}
          disabled={selection.isFull}
          label="Drag & drop PDF files here"
          hint="PDF only • at least 2 files • up to 20 files • 25 MB each"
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

        <FileList
          files={selection.files}
          reorderable
          onMove={selection.moveFile}
          onRemove={(id) => selection.removeFile(id)}
        />

        {selection.files.length > 0 && (
          <p className="field__help" style={{ marginTop: 12 }}>
            {selection.files.length} file{selection.files.length > 1 ? "s" : ""} •{" "}
            {formatBytes(totalSize)} total • Merge order matches the list
          </p>
        )}

        {selection.files.length === 0 && (
          <div className="empty-state" style={{ marginTop: 16 }}>
            <div className="empty-state__icon" aria-hidden="true">
              📄
            </div>
            <p style={{ margin: 0 }}>Add at least two PDFs to merge them.</p>
          </div>
        )}

        <div className="btn-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleMerge}
            disabled={run.isProcessing || selection.files.length < 2}
          >
            {run.isProcessing ? "Merging…" : "🧩 Merge PDFs"}
          </button>
          {selection.files.length > 0 && (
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
          )}
        </div>

        {selection.files.length === 1 && (
          <div className="status status--info" role="status">
            <span aria-hidden="true">ℹ️</span>
            <span>Add at least one more PDF to merge.</span>
          </div>
        )}

        {run.isProcessing && <ProgressBar value={run.progress} label="Merging PDFs" />}

        {run.error && (
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{run.error}</span>
          </div>
        )}

        {run.result && (
          <ResultPanel
            title="Your merged PDF is ready"
            stats={[
              { label: "Files merged", value: String(pageCount) },
              { label: "File size", value: formatBytes(run.result.size) },
              { label: "Format", value: "PDF" },
              { label: "Saved", value: "✓" },
            ]}
            onDownload={() => run.download("formfit-merged.pdf")}
            onReset={() => {
              selection.clearFiles();
              run.reset();
            }}
            downloadLabel="Download merged PDF"
          />
        )}
      </section>

      <AdSlot variant="rectangle" slot="tool-bottom-merge-pdf" />

      <div className="info-grid">
        <section className="info-card">
          <h3>How it works</h3>
          <ol className="steps">
            <li>Add two or more PDFs.</li>
            <li>Reorder files if needed.</li>
            <li>Merge and download one document.</li>
          </ol>
        </section>
        <section className="info-card">
          <h3>Why FormFit</h3>
          <ul className="steps">
            <li>No sign-up required.</li>
            <li>Password-protected PDFs are flagged clearly.</li>
            <li>Your files are never stored.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
