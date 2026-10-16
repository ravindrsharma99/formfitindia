import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

import { PdfPreview } from "../../components/pdf/PdfPreview";
import { firstSelectedPage } from "../../components/pdf/pdfPreviewUtils";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { cx } from "../../utils/cx";
import { numberField, pageSelection } from "../../utils/validation";

const TOOL = getToolById("pdf-header-footer")!;

const POSITIONS = [
  { value: "left", label: "Left" },
  { value: "center", label: "Centre" },
  { value: "right", label: "Right" },
];

const validateFontSize = numberField({
  label: "Font size",
  min: 6,
  max: 72,
  integer: true,
});
const validateMargin = numberField({ label: "Margin", min: 0, max: 200 });
const validatePages = pageSelection({ label: "Pages", optional: true });

export function PdfHeaderFooter() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [header, setHeader] = useState("");
  const [footer, setFooter] = useState("");
  const [position, setPosition] = useState("center");
  const [fontSize, setFontSize] = useState("12");
  const [margin, setMargin] = useState("24");
  const [pages, setPages] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    setSubmitted(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  const errors = useMemo(
    () => ({
      fontSize: validateFontSize(fontSize),
      margin: validateMargin(margin),
      pages: validatePages(pages),
    }),
    [fontSize, margin, pages],
  );
  const contentError = header.trim() || footer.trim() ? null : "Add a header, a footer, or both.";

  const shown = (field: keyof typeof errors) => (submitted ? errors[field] : null);
  const invalid = Boolean(errors.fontSize || errors.margin || errors.pages || contentError);

  // Overlay sizes are expressed in PDF points and scaled by the live preview.
  const overlayFontSize = `calc(${fontSize || "12"} * var(--pdf-px-per-pt, 1px))`;
  const overlayMargin = `calc(${margin || "24"} * var(--pdf-px-per-pt, 1px))`;
  const overlayAlign = position as CSSProperties["textAlign"];

  async function handleRun() {
    if (!selectedFile) return;
    setSubmitted(true);
    run.reset();
    if (errors.fontSize || errors.margin || errors.pages || contentError) return;

    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("header", header.trim());
    form.append("footer", footer.trim());
    form.append("position", position);
    form.append("font_size", String(Number(fontSize)));
    form.append("margin", String(Number(margin)));
    form.append("pages", pages.trim());
    await run.run("/api/v1/pdf/header-footer", form, { fallbackFilename: "header-footer.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setHeader("");
    setFooter("");
    setPosition("center");
    setFontSize("12");
    setMargin("24");
    setPages("");
    setSubmitted(false);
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
      {selection.error && <StatusMessage tone="error">{selection.error}</StatusMessage>}
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      {selectedFile && (
        <div className="pdf-live-editor">
          <div className="pdf-live-editor__preview">
            <PdfPreview
              file={selectedFile.file}
              page={firstSelectedPage(pages)}
              overlay={
                <div className="pdf-text-overlay" aria-hidden="true">
                  {header.trim() ? (
                    <span
                      className="pdf-text-overlay__line"
                      style={{
                        top: overlayMargin,
                        textAlign: overlayAlign,
                        fontSize: overlayFontSize,
                      }}
                    >
                      {header}
                    </span>
                  ) : null}
                  {footer.trim() ? (
                    <span
                      className="pdf-text-overlay__line"
                      style={{
                        bottom: overlayMargin,
                        textAlign: overlayAlign,
                        fontSize: overlayFontSize,
                      }}
                    >
                      {footer}
                    </span>
                  ) : null}
                </div>
              }
            />
            <p className="field__help" style={{ marginTop: 8 }}>
              Live preview of the header and footer. Placeholders such as{" "}
              <code>{"{page}"}</code> are shown literally here and filled in the output.
            </p>
          </div>

          <div className="pdf-live-editor__controls">
            <div className="field-grid field-grid--2">
              <div className="field">
                <label htmlFor="hf-header">Header text</label>
                <input
                  id="hf-header"
                  type="text"
                  placeholder="e.g. Confidential"
                  value={header}
                  onChange={(event) => setHeader(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="hf-footer">Footer text</label>
                <input
                  id="hf-footer"
                  type="text"
                  placeholder="e.g. Page {page} of {total}"
                  value={footer}
                  onChange={(event) => setFooter(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="hf-position">Alignment</label>
                <select
                  id="hf-position"
                  value={position}
                  onChange={(event) => setPosition(event.target.value)}
                >
                  {POSITIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className={cx("field", shown("fontSize") && "field--invalid")}>
                <label htmlFor="hf-font-size">Font size (points)</label>
                <input
                  id="hf-font-size"
                  type="number"
                  min={6}
                  max={72}
                  value={fontSize}
                  aria-invalid={Boolean(shown("fontSize"))}
                  aria-describedby={shown("fontSize") ? "hf-font-size-error" : undefined}
                  onChange={(event) => setFontSize(event.target.value)}
                />
                <FieldError id="hf-font-size-error" message={shown("fontSize")} />
              </div>
              <div className={cx("field", shown("margin") && "field--invalid")}>
                <label htmlFor="hf-margin">Margin (points)</label>
                <input
                  id="hf-margin"
                  type="number"
                  min={0}
                  max={200}
                  step={1}
                  value={margin}
                  aria-invalid={Boolean(shown("margin"))}
                  aria-describedby={shown("margin") ? "hf-margin-error" : undefined}
                  onChange={(event) => setMargin(event.target.value)}
                />
                <FieldError id="hf-margin-error" message={shown("margin")} />
              </div>
              <div className={cx("field", shown("pages") && "field--invalid")}>
                <label htmlFor="hf-pages">Pages (optional)</label>
                <input
                  id="hf-pages"
                  type="text"
                  placeholder="All pages"
                  value={pages}
                  aria-invalid={Boolean(shown("pages"))}
                  aria-describedby={shown("pages") ? "hf-pages-error" : undefined}
                  onChange={(event) => setPages(event.target.value)}
                />
                <FieldError id="hf-pages-error" message={shown("pages")} />
              </div>
            </div>

            <p className="field__help" style={{ marginTop: 8 }}>
              Use <code>{"{page}"}</code>, <code>{"{total}"}</code> and <code>{"{date}"}</code> in
              the header or footer. Leave pages blank to stamp every page.
            </p>

            {submitted && contentError && <StatusMessage tone="error">{contentError}</StatusMessage>}

            <div className="btn-row">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleRun}
                disabled={run.isProcessing || (submitted && invalid)}
              >
                {run.isProcessing ? "Adding…" : "🔖 Add header & footer"}
              </button>
              <button type="button" className="btn btn--ghost" onClick={handleClear}>
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Adding header & footer" />}
      {run.error && <StatusMessage tone="error">{run.error}</StatusMessage>}
      {run.result && (
        <ResultPanel
          title="Header & footer added"
          stats={[
            { label: "Header", value: header.trim() || "—" },
            { label: "Footer", value: footer.trim() || "—" },
            { label: "Alignment", value: position },
            { label: "Size", value: `${Math.max(1, Math.round(run.result.size / 1024))} KB` },
          ]}
          onDownload={() => run.download("header-footer.pdf")}
          onReset={handleClear}
          downloadLabel="Download PDF"
        />
      )}
    </ToolLayout>
  );
}
