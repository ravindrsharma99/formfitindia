import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";

const TOOL = getToolById("print-sheet")!;

const PAGE_PRESETS = [
  { id: "4x6", label: '4×6" (152×102 mm)', w: 152.4, h: 101.6 },
  { id: "6x4", label: '6×4" (152×102 mm portrait)', w: 101.6, h: 152.4 },
  { id: "a4", label: "A4 (210×297 mm)", w: 210, h: 297 },
  { id: "5x7", label: '5×7" (127×178 mm)', w: 127, h: 178 },
];

export function PrintSheet() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();
  const [preset, setPreset] = useState(PAGE_PRESETS[0].id);
  const [rows, setRows] = useState(4);
  const [cols, setCols] = useState(2);
  const [gap, setGap] = useState(2);
  const [margin, setMargin] = useState(4);
  const [dpi, setDpi] = useState(300);
  const [copies, setCopies] = useState(0);

  const selectedFile = selection.files[0];
  const page = PAGE_PRESETS.find((p) => p.id === preset) ?? PAGE_PRESETS[0];

  useEffect(() => {
    run.reset();
    setCopies(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  async function handleGenerate() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("rows", String(rows));
    form.append("cols", String(cols));
    form.append("page_width_mm", String(page.w));
    form.append("page_height_mm", String(page.h));
    form.append("gap_mm", String(gap));
    form.append("margin_mm", String(margin));
    form.append("dpi", String(dpi));
    form.append("output", "pdf");

    const result = await run.run("/api/v1/image/print-sheet", form, {
      fallbackFilename: "print-sheet.pdf",
    });
    if (result) setCopies(rows * cols);
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="image/*"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a photo here"
        hint="JPG, PNG or WebP • up to 25 MB"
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
              <label htmlFor="sheet-page">Page size</label>
              <select id="sheet-page" value={preset} onChange={(e) => setPreset(e.target.value)}>
                {PAGE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sheet-dpi">DPI</label>
              <input
                id="sheet-dpi"
                type="number"
                min={72}
                max={600}
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="sheet-rows">Rows</label>
              <input
                id="sheet-rows"
                type="number"
                min={1}
                max={12}
                value={rows}
                onChange={(e) => setRows(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="sheet-cols">Columns</label>
              <input
                id="sheet-cols"
                type="number"
                min={1}
                max={12}
                value={cols}
                onChange={(e) => setCols(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="sheet-gap">Gap (mm)</label>
              <input
                id="sheet-gap"
                type="number"
                min={0}
                max={20}
                step={0.5}
                value={gap}
                onChange={(e) => setGap(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="sheet-margin">Margin (mm)</label>
              <input
                id="sheet-margin"
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={margin}
                onChange={(e) => setMargin(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="callout" style={{ marginTop: 16 }}>
            {rows} × {cols} = <strong>{rows * cols}</strong> copies per sheet
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleGenerate}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Generating…" : "🖨️ Generate print sheet"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
                setCopies(0);
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Generating sheet" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Print sheet ready"
          stats={[
            { label: "Copies", value: String(copies) },
            { label: "Layout", value: `${rows}×${cols}` },
            { label: "Size", value: formatBytes(run.result.size) },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("print-sheet.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setCopies(0);
          }}
          downloadLabel="Download print sheet"
        />
      )}
    </ToolLayout>
  );
}
