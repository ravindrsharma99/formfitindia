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

const TOOL = getToolById("page-numbers")!;

const POSITIONS = [
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
  { value: "top-left", label: "Top left" },
];

export function AddPageNumbers() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [position, setPosition] = useState("bottom-center");
  const [start, setStart] = useState(1);
  const [template, setTemplate] = useState("Page {n} of {total}");

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, position, start, template]);

  async function handleAdd() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("position", position);
    form.append("start", String(start));
    form.append("template", template);
    await run.run("/api/v1/pdf/page-numbers", form, { fallbackFilename: "numbered.pdf" });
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
        <>
          <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="pn-position">Position</label>
              <select id="pn-position" value={position} onChange={(e) => setPosition(e.target.value)}>
                {POSITIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pn-start">Start numbering at</label>
              <input
                id="pn-start"
                type="number"
                min={0}
                max={100000}
                value={start}
                onChange={(e) => setStart(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="pn-template">Format</label>
              <input
                id="pn-template"
                type="text"
                maxLength={60}
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
              />
              <span className="field__help">
                Use <code>{"{n}"}</code> for the page number and <code>{"{total}"}</code> for the total.
              </span>
            </div>
          </div>

          <PdfPageGrid
            pages={thumbs.pages}
            loading={thumbs.loading}
            error={thumbs.error}
            readOnly
            label="Pages in this document"
          />

          {!thumbs.error && thumbs.pages.length > 0 && (
            <p className="page-grid__summary" role="status">
              Numbers are stamped on every page, starting at {start}.
            </p>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleAdd}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Adding…" : "🔢 Add page numbers"}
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Adding numbers" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Page numbers added"
          stats={[
            { label: "Position", value: position.replace("-", " ") },
            { label: "Start", value: String(start) },
            { label: "Size", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("numbered.pdf")}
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
