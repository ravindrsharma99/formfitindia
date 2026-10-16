import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("watermark-image")!;

const POSITIONS = [
  { value: "top-left", label: "Top left" },
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
  { value: "middle-left", label: "Middle left" },
  { value: "center", label: "Centre" },
  { value: "middle-right", label: "Middle right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "tile", label: "Tiled (repeat)" },
];

export function WatermarkImage() {
  const selection = useFileSelection({ accept: ACCEPTED_IMAGE_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [text, setText] = useState("FormFit India");
  const [opacity, setOpacity] = useState(0.3);
  const [position, setPosition] = useState("bottom-right");
  const [fontSize, setFontSize] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    setPreviewUrl(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  useEffect(() => {
    // Result blobs have no filename header for images; create a local preview.
    if (run.result) {
      const url = URL.createObjectURL(run.result.blob);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreviewUrl(undefined);
  }, [run.result]);

  async function handleRun() {
    if (!selectedFile || !text.trim()) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("text", text);
    form.append("opacity", String(opacity));
    form.append("position", position);
    if (fontSize > 0) form.append("font_size", String(fontSize));
    await run.run("/api/v1/image/watermark", form, { fallbackFilename: "watermarked.jpg" });
  }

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
          <div className="field-grid" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="wm-text">Watermark text</label>
              <input
                id="wm-text"
                type="text"
                value={text}
                maxLength={80}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="wm-pos">Position</label>
              <select id="wm-pos" value={position} onChange={(e) => setPosition(e.target.value)}>
                {POSITIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="wm-opacity">
                Opacity — {Math.round(opacity * 100)}%
              </label>
              <input
                id="wm-opacity"
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="wm-size">Font size (0 = automatic)</label>
              <input
                id="wm-size"
                type="number"
                min={0}
                max={500}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing || !text.trim()}
            >
              {run.isProcessing ? "Applying…" : "💧 Add watermark"}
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Applying watermark" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Watermark added"
          previewUrl={previewUrl}
          previewAlt="Watermarked image preview"
          onDownload={() => run.download("watermarked.jpg")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
          }}
          downloadLabel="Download image"
        />
      )}
    </ToolLayout>
  );
}
