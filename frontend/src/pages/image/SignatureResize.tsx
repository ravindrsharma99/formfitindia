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

const TOOL = getToolById("signature-resize")!;

const PRESETS = [
  { id: "s140x60", label: "140 × 60 px", w: 140, h: 60 },
  { id: "s200x80", label: "200 × 80 px", w: 200, h: 80 },
  { id: "s300x100", label: "300 × 100 px", w: 300, h: 100 },
];

export function SignatureResize() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();
  const [presetId, setPresetId] = useState(PRESETS[0].id);
  const [targetKb, setTargetKb] = useState("20");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    setPreviewUrl(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, presetId]);

  async function handleResize() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("width", String(preset.w));
    form.append("height", String(preset.h));
    form.append("keep_aspect_ratio", "false");
    form.append("fit", "stretch");
    form.append("output_format", "JPEG");
    form.append("quality", "90");

    let result = await run.run("/api/v1/image/resize", form, {
      fallbackFilename: "signature.jpg",
    });
    if (!result) return;

    const kb = Number.parseInt(targetKb, 10);
    if (Number.isFinite(kb) && kb > 0) {
      const compressForm = new FormData();
      compressForm.append(
        "file",
        new File([result.blob], "signature.jpg", { type: "image/jpeg" }),
      );
      compressForm.append("target_kb", String(kb));
      compressForm.append("output_format", "JPEG");
      const compressed = await run.run("/api/v1/image/compress", compressForm, {
        fallbackFilename: "signature.jpg",
      });
      if (compressed) result = compressed;
    }
    setPreviewUrl(URL.createObjectURL(result.blob));
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="image/*"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop your signature image here"
        hint="JPG or PNG • up to 25 MB"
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
              <label htmlFor="sig-preset">Target size</label>
              <select id="sig-preset" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sig-kb">Max file size (KB)</label>
              <input
                id="sig-kb"
                type="number"
                min={1}
                max={500}
                value={targetKb}
                onChange={(e) => setTargetKb(e.target.value)}
              />
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleResize}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Resizing…" : "✍️ Resize signature"}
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Resizing" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Signature resized"
          previewUrl={previewUrl ?? undefined}
          stats={[
            { label: "Pixels", value: `${preset.w}×${preset.h}` },
            { label: "Size", value: formatBytes(run.result.size) },
            { label: "Format", value: "JPEG" },
          ]}
          onDownload={() => run.download("signature.jpg")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPreviewUrl(null);
          }}
          downloadLabel="Download signature"
        />
      )}
    </ToolLayout>
  );
}
