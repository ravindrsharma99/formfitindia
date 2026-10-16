import { useEffect, useMemo, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";

const TOOL = getToolById("passport-photo")!;

const PRESETS = [
  { id: "passport-in", label: "India Passport (35×45 mm)", wmm: 35, hmm: 45 },
  { id: "stamp-in", label: "Stamp Size (20×25 mm)", wmm: 20, hmm: 25 },
  { id: "visa-us", label: "US Visa 2×2 in (51×51 mm)", wmm: 51, hmm: 51 },
  { id: "schengen", label: "Schengen (35×45 mm)", wmm: 35, hmm: 45 },
];

export function PassportPhoto() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [dpi, setDpi] = useState(300);
  const [maxKb, setMaxKb] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [resultDims, setResultDims] = useState<string | null>(null);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const selectedFile = selection.files[0];

  const target = useMemo(() => {
    const w = Math.round((preset.wmm / 25.4) * dpi);
    const h = Math.round((preset.hmm / 25.4) * dpi);
    return { w, h };
  }, [preset, dpi]);

  useEffect(() => {
    run.reset();
    setPreviewUrl(null);
    setResultDims(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, presetId, dpi]);

  async function handleMake() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("width", String(target.w));
    form.append("height", String(target.h));
    form.append("keep_aspect_ratio", "false");
    form.append("fit", "cover");
    form.append("output_format", "JPEG");
    form.append("quality", "95");

    const resizeResult = await run.run("/api/v1/image/resize", form, {
      fallbackFilename: "passport-photo.jpg",
    });
    if (resizeResult) {
      setPreviewUrl(URL.createObjectURL(resizeResult.blob));
      setResultDims(`${target.w} × ${target.h} px`);
    }

    // Optional target size in KB via the compressor.
    if (resizeResult && maxKb) {
      const kb = Number.parseInt(maxKb, 10);
      if (Number.isFinite(kb) && kb > 0) {
        const compressForm = new FormData();
        compressForm.append("file", new File([resizeResult.blob], "passport.jpg", { type: "image/jpeg" }));
        compressForm.append("target_kb", String(kb));
        compressForm.append("output_format", "JPEG");
        await run.run("/api/v1/image/compress", compressForm, {
          fallbackFilename: "passport-photo.jpg",
        });
      }
    }
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="image/*"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop your photo here"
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
              <label htmlFor="pp-preset">Photo type</label>
              <select id="pp-preset" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pp-dpi">DPI</label>
              <input
                id="pp-dpi"
                type="number"
                min={72}
                max={600}
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="pp-kb">Target size (KB) — optional</label>
              <input
                id="pp-kb"
                type="number"
                min={1}
                max={2048}
                placeholder="e.g. 50"
                value={maxKb}
                onChange={(e) => setMaxKb(e.target.value)}
              />
            </div>
            <div className="field">
              <span className="field__help" style={{ marginTop: 24 }}>
                Output: <strong>{target.w} × {target.h} px</strong> (JPEG)
              </span>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleMake}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Creating…" : "🪪 Create passport photo"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
                setPreviewUrl(null);
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Creating photo" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Passport photo ready"
          previewUrl={previewUrl ?? undefined}
          stats={[
            { label: "Type", value: preset.label.split(" (")[0] },
            { label: "Pixels", value: resultDims ?? `${target.w}×${target.h}` },
            { label: "Size", value: formatBytes(run.result.size) },
            { label: "Format", value: "JPEG" },
          ]}
          onDownload={() => run.download("passport-photo.jpg")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPreviewUrl(null);
          }}
          downloadLabel="Download photo"
        />
      )}
    </ToolLayout>
  );
}
