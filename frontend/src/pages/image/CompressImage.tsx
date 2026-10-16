import { useEffect, useMemo, useState } from "react";

import { Breadcrumbs } from "../../components/common/Breadcrumbs";
import { AdSlot } from "../../components/common/AdSlot";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useSeo } from "../../hooks/useSeo";
import { useToolRun } from "../../hooks/useToolRun";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { formatBytes, percentChange } from "../../utils/format";
import { cx } from "../../utils/cx";
import { numberField } from "../../utils/validation";

const TOOL = getToolById("compress-image")!;

const validateTargetKb = numberField({
  label: "Target size",
  integer: true,
  min: 1,
  max: 20480,
  optional: true,
});

interface ResultStats {
  originalSize: number;
  resultSize: number;
  quality: number;
  format: string;
}

export function CompressImage() {
  useSeo({
    title: "Image Compressor — Reduce JPG/PNG to Target KB",
    description: TOOL.description,
    canonicalPath: TOOL.path,
  });

  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });

  const run = useToolRun();
  const [quality, setQuality] = useState(80);
  const [targetKb, setTargetKb] = useState<string>("");
  const [outputFormat, setOutputFormat] = useState("auto");
  const [stats, setStats] = useState<ResultStats | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const selectedFile = selection.files[0];
  const originalSize = selectedFile?.file.size ?? 0;

  useEffect(() => {
    // Clear stale preview when a new file is chosen.
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    // Reset results when the selection changes.
    setStats(null);
    setPreviewUrl(null);
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  const targetKbNumber = useMemo(() => {
    const n = Number.parseInt(targetKb, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [targetKb]);

  const targetKbError = validateTargetKb(targetKb);

  async function handleCompress() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("quality", String(quality));
    if (outputFormat !== "auto") form.append("output_format", outputFormat);
    if (targetKbNumber) form.append("target_kb", String(targetKbNumber));

    setStats(null);
    const result = await run.run("/api/v1/image/compress", form, {
      fallbackFilename: `compressed-${selectedFile.file.name}`,
    });
    if (result) {
      setStats({
        originalSize,
        resultSize: result.size,
        quality,
        format: result.filename.split(".").pop()?.toUpperCase() ?? "IMAGE",
      });
      setPreviewUrl(URL.createObjectURL(result.blob));
    }
  }

  return (
    <div className="page container">
      <Breadcrumbs items={[{ label: "Image Tools", to: "/image" }, { label: TOOL.name }]} />

      <h1>
        <span aria-hidden="true" style={{ marginRight: 8 }}>
          {TOOL.icon}
        </span>
        {TOOL.name}
      </h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        {TOOL.description}
      </p>

      <AdSlot slot="tool-top-compress-image" />

      <section className="tool-panel" aria-label="Compress image workspace">
        <DropZone
          accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,image/tiff"
          multiple={false}
          isDragging={selection.isDragging}
          hasError={Boolean(selection.error)}
          label="Drag & drop an image here"
          hint="JPG, PNG, WebP, GIF, BMP or TIFF • up to 25 MB"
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

        <FileList files={selection.files} onRemove={(id) => {
          selection.removeFile(id);
          run.reset();
          setStats(null);
        }} />

        {selectedFile && (
          <>
            <div className="field-grid field-grid--2" style={{ marginTop: 24 }}>
              <div className="field">
                <label htmlFor="quality">
                  Quality: <strong>{quality}</strong>
                </label>
                <input
                  id="quality"
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={quality}
                  onChange={(event) => setQuality(Number(event.target.value))}
                />
                <span className="field__help">Lower quality means a smaller file.</span>
              </div>

              <div className={cx("field", targetKbError && "field--invalid")}>
                <label htmlFor="target-kb">Target size (KB) — optional</label>
                <input
                  id="target-kb"
                  type="number"
                  min={1}
                  max={20480}
                  placeholder="e.g. 100"
                  value={targetKb}
                  aria-invalid={Boolean(targetKbError)}
                  aria-describedby={targetKbError ? "target-kb-error" : undefined}
                  onChange={(event) => setTargetKb(event.target.value)}
                />
                <FieldError id="target-kb-error" message={targetKbError} />
                <span className="field__help">
                  We&apos;ll automatically lower quality or resize to meet it.
                </span>
              </div>

              <div className="field">
                <label htmlFor="output-format">Output format</label>
                <select
                  id="output-format"
                  value={outputFormat}
                  onChange={(event) => setOutputFormat(event.target.value)}
                >
                  <option value="auto">Keep original format</option>
                  <option value="JPEG">JPEG (.jpg)</option>
                  <option value="PNG">PNG (.png)</option>
                  <option value="WEBP">WebP (.webp)</option>
                </select>
              </div>

              <div className="field">
                <span className="field__help">
                  Original size: <strong>{formatBytes(originalSize)}</strong>
                </span>
              </div>
            </div>

            <div className="btn-row">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleCompress}
                disabled={run.isProcessing || Boolean(targetKbError)}
              >
                {run.isProcessing ? "Compressing…" : "🗜 Compress image"}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  selection.clearFiles();
                  run.reset();
                  setStats(null);
                  setPreviewUrl(null);
                }}
              >
                Clear
              </button>
            </div>
          </>
        )}

        {run.isProcessing && <ProgressBar value={run.progress} label="Compressing" />}

        {run.error && (
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{run.error}</span>
          </div>
        )}

        {run.result && stats && (
          <ResultPanel
            title="Compression complete"
            previewUrl={previewUrl ?? undefined}
            previewAlt="Compressed image preview"
            stats={[
              { label: "Before", value: formatBytes(stats.originalSize) },
              { label: "After", value: formatBytes(stats.resultSize) },
              { label: "Change", value: percentChange(stats.originalSize, stats.resultSize) },
              { label: "Saved", value: formatBytes(Math.max(0, stats.originalSize - stats.resultSize)) },
            ]}
            onDownload={() => run.download(`compressed-${selectedFile?.file.name ?? "image"}`)}
            onReset={() => {
              selection.clearFiles();
              run.reset();
              setStats(null);
              setPreviewUrl(null);
            }}
            downloadLabel="Download compressed image"
          />
        )}
      </section>

      <AdSlot variant="rectangle" slot="tool-bottom-compress-image" />

      <div className="info-grid">
        <section className="info-card">
          <h3>Common uses</h3>
          <ul className="steps">
            <li>Reducing a photo below a form&apos;s file size limit.</li>
            <li>Making images lighter before posting or emailing.</li>
            <li>Meeting exact maximum KB requirements for exam applications.</li>
          </ul>
        </section>
        <section className="info-card">
          <h3>Tips for best results</h3>
          <ul className="steps">
            <li>Use JPEG for photos, PNG for graphics with text.</li>
            <li>Set a target KB for form uploads (common: 20–100 KB).</li>
            <li>Preview the result before downloading.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
