import { useEffect, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { usePdfThumbnails } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { cx } from "../../utils/cx";
import { numberField } from "../../utils/validation";

const TOOL = getToolById("pdf-nup")!;

const validateCols = numberField({ label: "Columns", integer: true, min: 1, max: 8 });
const validateRows = numberField({ label: "Rows", integer: true, min: 1, max: 8 });

const PRESETS = [
  { label: "2-up", cols: 2, rows: 1 },
  { label: "4-up", cols: 2, rows: 2 },
  { label: "6-up", cols: 3, rows: 2 },
  { label: "9-up", cols: 3, rows: 3 },
];

export function NupPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [cols, setCols] = useState("2");
  const [rows, setRows] = useState("1");

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);

  const colsError = validateCols(cols);
  const rowsError = validateRows(rows);
  const invalid = Boolean(colsError || rowsError);
  const perSheet = Number(cols) * Number(rows);

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, cols, rows]);

  async function handleRun() {
    if (!selectedFile || invalid) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("cols", cols);
    form.append("rows", rows);
    await run.run("/api/v1/pdf/n-up", form, { fallbackFilename: "nup.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setCols("2");
    setRows("1");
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
        <>
          <div className="field" style={{ marginTop: 16 }}>
            <label>Quick presets</label>
            <div className="chip-row" role="group" aria-label="N-up presets">
              {PRESETS.map((preset) => {
                const active = Number(cols) === preset.cols && Number(rows) === preset.rows;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    className={cx("chip", active && "chip--active")}
                    aria-pressed={active}
                    onClick={() => {
                      setCols(String(preset.cols));
                      setRows(String(preset.rows));
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field-grid field-grid--2" style={{ marginTop: 8 }}>
            <div className={cx("field", colsError && "field--invalid")}>
              <label htmlFor="nup-cols">Columns</label>
              <input
                id="nup-cols"
                type="number"
                min={1}
                max={8}
                inputMode="numeric"
                value={cols}
                aria-invalid={Boolean(colsError)}
                aria-describedby={colsError ? "nup-cols-error" : undefined}
                onChange={(e) => setCols(e.target.value)}
              />
              <FieldError id="nup-cols-error" message={colsError} />
            </div>
            <div className={cx("field", rowsError && "field--invalid")}>
              <label htmlFor="nup-rows">Rows</label>
              <input
                id="nup-rows"
                type="number"
                min={1}
                max={8}
                inputMode="numeric"
                value={rows}
                aria-invalid={Boolean(rowsError)}
                aria-describedby={rowsError ? "nup-rows-error" : undefined}
                onChange={(e) => setRows(e.target.value)}
              />
              <FieldError id="nup-rows-error" message={rowsError} />
              <span className="field__help">Between 1 and 8 each.</span>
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
              All {thumbs.pageCount} page{thumbs.pageCount === 1 ? "" : "s"} are arranged
              {invalid ? "." : ` ${perSheet} per sheet.`}
            </p>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing || invalid}
            >
              {run.isProcessing ? "Arranging…" : "🔲 Arrange pages"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear}>
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Arranging pages" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Pages arranged"
          stats={[
            { label: "Layout", value: `${cols} × ${rows}` },
            { label: "Per sheet", value: invalid ? "—" : String(perSheet) },
            { label: "Size", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("nup.pdf")}
          onReset={handleClear}
          downloadLabel="Download N-up PDF"
        />
      )}
    </ToolLayout>
  );
}
