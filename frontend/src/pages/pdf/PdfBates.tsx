import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

import { PdfPreview } from "../../components/pdf/PdfPreview";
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
import { numberField } from "../../utils/validation";

const TOOL = getToolById("pdf-bates")!;

const POSITIONS = [
  { value: "bottom-right", label: "Bottom right" },
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "top-right", label: "Top right" },
  { value: "top-center", label: "Top centre" },
  { value: "top-left", label: "Top left" },
];

const validateStart = numberField({ label: "Start number", min: 0, max: 1000000000, integer: true });
const validateDigits = numberField({ label: "Digits", min: 1, max: 12, integer: true });
const validateFontSize = numberField({ label: "Font size", min: 6, max: 72, integer: true });

export function PdfBates() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [start, setStart] = useState("1");
  const [digits, setDigits] = useState("6");
  const [position, setPosition] = useState("bottom-right");
  const [fontSize, setFontSize] = useState("10");
  const [submitted, setSubmitted] = useState(false);

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    setSubmitted(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  const errors = useMemo(
    () => ({
      start: validateStart(start),
      digits: validateDigits(digits),
      fontSize: validateFontSize(fontSize),
    }),
    [start, digits, fontSize],
  );

  const shown = (field: keyof typeof errors) => (submitted ? errors[field] : null);
  const invalid = Boolean(errors.start || errors.digits || errors.fontSize);

  async function handleRun() {
    if (!selectedFile) return;
    setSubmitted(true);
    run.reset();
    if (errors.start || errors.digits || errors.fontSize) return;

    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("prefix", prefix);
    form.append("suffix", suffix);
    form.append("start", String(Number(start)));
    form.append("digits", String(Number(digits)));
    form.append("position", position);
    form.append("font_size", String(Number(fontSize)));
    await run.run("/api/v1/pdf/bates", form, { fallbackFilename: "bates.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setPrefix("");
    setSuffix("");
    setStart("1");
    setDigits("6");
    setPosition("bottom-right");
    setFontSize("10");
    setSubmitted(false);
    run.reset();
  }

  const preview = `${prefix}${String(Number(start) || 0).padStart(Number(digits) || 0, "0")}${suffix}`;

  // Position the first stamp on the preview the same way the service does.
  const overlayFontSize = `calc(${fontSize || "10"} * var(--pdf-px-per-pt, 1px))`;
  const overlayMargin = "calc(24 * var(--pdf-px-per-pt, 1px))";
  const stampStyle: CSSProperties = {
    fontSize: overlayFontSize,
    ...(position.endsWith("left") ? { left: overlayMargin } : {}),
    ...(position.endsWith("right") ? { right: overlayMargin } : {}),
    ...(position.includes("center") ? { left: "50%", transform: "translateX(-50%)" } : {}),
    ...(position.startsWith("top") ? { top: overlayMargin } : { bottom: overlayMargin }),
  };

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
              overlay={
                <div className="pdf-text-overlay" aria-hidden="true">
                  <span className="pdf-stamp-overlay" style={stampStyle}>
                    {preview}
                  </span>
                </div>
              }
            />
            <p className="field__help" style={{ marginTop: 8 }}>
              The first stamp reads <strong>{preview}</strong> and increases by one on each page.
            </p>
          </div>

          <div className="pdf-live-editor__controls">
            <div className="field-grid field-grid--2">
              <div className="field">
                <label htmlFor="bates-prefix">Prefix (optional)</label>
                <input
                  id="bates-prefix"
                  type="text"
                  placeholder="e.g. CASE-"
                  value={prefix}
                  onChange={(event) => setPrefix(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="bates-suffix">Suffix (optional)</label>
                <input
                  id="bates-suffix"
                  type="text"
                  placeholder="e.g. -A"
                  value={suffix}
                  onChange={(event) => setSuffix(event.target.value)}
                />
              </div>
              <div className={cx("field", shown("start") && "field--invalid")}>
                <label htmlFor="bates-start">Start number</label>
                <input
                  id="bates-start"
                  type="number"
                  min={0}
                  value={start}
                  aria-invalid={Boolean(shown("start"))}
                  aria-describedby={shown("start") ? "bates-start-error" : undefined}
                  onChange={(event) => setStart(event.target.value)}
                />
                <FieldError id="bates-start-error" message={shown("start")} />
              </div>
              <div className={cx("field", shown("digits") && "field--invalid")}>
                <label htmlFor="bates-digits">Digits</label>
                <input
                  id="bates-digits"
                  type="number"
                  min={1}
                  max={12}
                  value={digits}
                  aria-invalid={Boolean(shown("digits"))}
                  aria-describedby={shown("digits") ? "bates-digits-error" : undefined}
                  onChange={(event) => setDigits(event.target.value)}
                />
                <FieldError id="bates-digits-error" message={shown("digits")} />
              </div>
              <div className="field">
                <label htmlFor="bates-position">Position</label>
                <select
                  id="bates-position"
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
                <label htmlFor="bates-font-size">Font size (points)</label>
                <input
                  id="bates-font-size"
                  type="number"
                  min={6}
                  max={72}
                  value={fontSize}
                  aria-invalid={Boolean(shown("fontSize"))}
                  aria-describedby={shown("fontSize") ? "bates-font-size-error" : undefined}
                  onChange={(event) => setFontSize(event.target.value)}
                />
                <FieldError id="bates-font-size-error" message={shown("fontSize")} />
              </div>
            </div>

            <p className="field__help" style={{ marginTop: 8 }}>
              First stamp will read <strong>{preview}</strong> and increase by one on each page.
            </p>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleRun}
                disabled={run.isProcessing || (submitted && invalid)}
              >
                {run.isProcessing ? "Stamping…" : "🔢 Add Bates numbers"}
              </button>
              <button type="button" className="btn btn--ghost" onClick={handleClear}>
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Stamping Bates numbers" />}
      {run.error && <StatusMessage tone="error">{run.error}</StatusMessage>}
      {run.result && (
        <ResultPanel
          title="Bates numbers added"
          stats={[
            { label: "Position", value: position.replace("-", " ") },
            { label: "Start", value: String(Number(start) || 0) },
            { label: "Digits", value: String(Number(digits) || 0) },
            { label: "Size", value: `${Math.max(1, Math.round(run.result.size / 1024))} KB` },
          ]}
          onDownload={() => run.download("bates.pdf")}
          onReset={handleClear}
          downloadLabel="Download PDF"
        />
      )}
    </ToolLayout>
  );
}
