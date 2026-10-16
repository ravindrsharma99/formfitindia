import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("enhance-image")!;

const DEFAULTS = { brightness: 1.05, contrast: 1.1, color: 1.1, sharpness: 1.2 };

export function EnhanceImage() {
  const selection = useFileSelection({ accept: ACCEPTED_IMAGE_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [auto, setAuto] = useState(true);
  const [equalize, setEqualize] = useState(false);
  const [values, setValues] = useState(DEFAULTS);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  useEffect(() => {
    if (run.result) {
      const url = URL.createObjectURL(run.result.blob);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreviewUrl(undefined);
  }, [run.result]);

  function set(key: keyof typeof DEFAULTS, value: number) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleRun() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("autocontrast", String(auto));
    form.append("equalize", String(equalize));
    form.append("brightness", String(values.brightness));
    form.append("contrast", String(values.contrast));
    form.append("color", String(values.color));
    form.append("sharpness", String(values.sharpness));
    await run.run("/api/v1/image/enhance", form, { fallbackFilename: "enhanced.jpg" });
  }

  const slider = (
    key: keyof typeof DEFAULTS,
    label: string,
  ) => (
    <div className="field" key={key}>
      <label htmlFor={`enh-${key}`}>
        {label} — {values[key].toFixed(2)}×
      </label>
      <input
        id={`enh-${key}`}
        type="range"
        min={0.5}
        max={2}
        step={0.05}
        value={values[key]}
        onChange={(e) => set(key, Number(e.target.value))}
      />
    </div>
  );

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept={ACCEPTED_IMAGE_TYPES.join(",")}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop an image here"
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
          <div className="field" style={{ marginTop: 16 }}>
            <label className="checkbox-row">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
              Auto-contrast (recommended)
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={equalize}
                onChange={(e) => setEqualize(e.target.checked)}
              />
              Equalise histogram
            </label>
          </div>

          <div className="field-grid" style={{ marginTop: 12 }}>
            {slider("brightness", "Brightness")}
            {slider("contrast", "Contrast")}
            {slider("color", "Colour")}
            {slider("sharpness", "Sharpness")}
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Enhancing…" : "✨ Enhance photo"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setValues(DEFAULTS)}
            >
              Reset settings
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Enhancing" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Photo enhanced"
          previewUrl={previewUrl}
          previewAlt="Enhanced photo preview"
          onDownload={() => run.download("enhanced.jpg")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setValues(DEFAULTS);
          }}
          downloadLabel="Download photo"
        />
      )}
    </ToolLayout>
  );
}
