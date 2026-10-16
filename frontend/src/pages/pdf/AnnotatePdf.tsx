import { useEffect, useMemo, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { parsePageSpec } from "../../components/pdf/pageSpec";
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
import { hexColor, numberField, required } from "../../utils/validation";

const TOOL = getToolById("pdf-annotate")!;

const validateText = required("Annotation text");
const validatePage = numberField({ label: "Page", integer: true, min: 1 });
const validateX = numberField({ label: "X position", min: 0 });
const validateY = numberField({ label: "Y position", min: 0 });
const validateFontSize = numberField({ label: "Font size", integer: true, min: 6, max: 96 });
const validateColor = hexColor({ label: "Colour" });

export function AnnotatePdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [text, setText] = useState("");
  const [page, setPage] = useState("1");
  const [x, setX] = useState("36");
  const [y, setY] = useState("36");
  const [fontSize, setFontSize] = useState("12");
  const [color, setColor] = useState("000000");

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);
  const pageCount = thumbs.pageCount;

  // The page number input is the single source of truth; the grid mark derives
  // from it. An annotation targets exactly one page.
  const marked = useMemo(() => parsePageSpec(page), [page]);
  const pageOutOfRange = pageCount > 0 && marked.some((value) => value > pageCount);

  const textError = validateText(text);
  const pageError = validatePage(page);
  const xError = validateX(x);
  const yError = validateY(y);
  const fontSizeError = validateFontSize(fontSize);
  const colorError = validateColor(color);
  const invalid = Boolean(
    textError || pageError || xError || yError || fontSizeError || colorError || pageOutOfRange,
  );

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, text, page, x, y, fontSize, color]);

  // Start on page 1 whenever the user picks a different file.
  useEffect(() => {
    setPage("1");
  }, [selectedFile?.id]);

  function selectPage(selected: number) {
    setPage(String(selected));
  }

  async function handleRun() {
    if (!selectedFile || invalid) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("text", text);
    form.append("page", page);
    form.append("x", x);
    form.append("y", y);
    form.append("font_size", fontSize);
    form.append("color", color.trim().replace(/^#/, ""));
    await run.run("/api/v1/pdf/annotate", form, { fallbackFilename: "annotated.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setText("");
    setPage("1");
    setX("36");
    setY("36");
    setFontSize("12");
    setColor("000000");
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
          <div className={cx("field", textError && "field--invalid")} style={{ marginTop: 16 }}>
            <label htmlFor="annotate-text">Annotation text</label>
            <textarea
              id="annotate-text"
              rows={3}
              value={text}
              placeholder="e.g. Approved — see section 4"
              aria-invalid={Boolean(textError)}
              aria-describedby={textError ? "annotate-text-error" : undefined}
              onChange={(e) => setText(e.target.value)}
            />
            <FieldError id="annotate-text-error" message={textError} />
          </div>

          <div className="field-grid field-grid--2" style={{ marginTop: 8 }}>
            <div className={cx("field", pageError && "field--invalid")}>
              <label htmlFor="annotate-page">Page</label>
              <input
                id="annotate-page"
                type="number"
                min={1}
                inputMode="numeric"
                value={page}
                aria-invalid={Boolean(pageError)}
                aria-describedby={pageError ? "annotate-page-error" : undefined}
                onChange={(e) => setPage(e.target.value)}
              />
              <FieldError id="annotate-page-error" message={pageError} />
            </div>
            <div className={cx("field", fontSizeError && "field--invalid")}>
              <label htmlFor="annotate-size">Font size</label>
              <input
                id="annotate-size"
                type="number"
                min={6}
                max={96}
                inputMode="numeric"
                value={fontSize}
                aria-invalid={Boolean(fontSizeError)}
                aria-describedby={fontSizeError ? "annotate-size-error" : undefined}
                onChange={(e) => setFontSize(e.target.value)}
              />
              <FieldError id="annotate-size-error" message={fontSizeError} />
              <span className="field__help">Between 6 and 96 points.</span>
            </div>
            <div className={cx("field", xError && "field--invalid")}>
              <label htmlFor="annotate-x">X position (points)</label>
              <input
                id="annotate-x"
                type="number"
                min={0}
                value={x}
                aria-invalid={Boolean(xError)}
                aria-describedby={xError ? "annotate-x-error" : undefined}
                onChange={(e) => setX(e.target.value)}
              />
              <FieldError id="annotate-x-error" message={xError} />
            </div>
            <div className={cx("field", yError && "field--invalid")}>
              <label htmlFor="annotate-y">Y position (points)</label>
              <input
                id="annotate-y"
                type="number"
                min={0}
                value={y}
                aria-invalid={Boolean(yError)}
                aria-describedby={yError ? "annotate-y-error" : undefined}
                onChange={(e) => setY(e.target.value)}
              />
              <FieldError id="annotate-y-error" message={yError} />
            </div>
            <div className={cx("field", colorError && "field--invalid")}>
              <label htmlFor="annotate-color">Colour (hex)</label>
              <input
                id="annotate-color"
                type="text"
                value={color}
                placeholder="000000"
                aria-invalid={Boolean(colorError)}
                aria-describedby={colorError ? "annotate-color-error" : undefined}
                onChange={(e) => setColor(e.target.value)}
              />
              <FieldError id="annotate-color-error" message={colorError} />
              <span className="field__help">Six hex digits, e.g. #ff0000 or ff0000.</span>
            </div>
          </div>

          <PdfPageGrid
            pages={thumbs.pages}
            loading={thumbs.loading}
            error={thumbs.error}
            marked={marked}
            action="select"
            onToggle={selectPage}
            label="Page to annotate"
          />

          {pageOutOfRange ? (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>
                Page {page} is beyond this document's {pageCount} page
                {pageCount === 1 ? "" : "s"}.
              </span>
            </div>
          ) : (
            !thumbs.error &&
            pageCount > 0 && (
              <p className="page-grid__summary" role="status">
                {marked.length > 0
                  ? `The annotation will be added to page ${marked[0]} of ${pageCount}.`
                  : "Enter or click a page to place the annotation."}
              </p>
            )
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing || invalid}
            >
              {run.isProcessing ? "Adding…" : "🖊️ Add annotation"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear}>
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Adding annotation" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Annotation added"
          stats={[
            { label: "Page", value: page },
            { label: "Font size", value: `${fontSize} pt` },
            { label: "Colour", value: `#${color.trim().replace(/^#/, "")}` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("annotated.pdf")}
          onReset={handleClear}
          downloadLabel="Download annotated PDF"
        />
      )}
    </ToolLayout>
  );
}
