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

const TOOL = getToolById("convert-image")!;
const FORMATS = ["JPEG", "PNG", "WEBP", "BMP", "TIFF"];

export function ConvertImage() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();
  const [format, setFormat] = useState("PNG");
  const [quality, setQuality] = useState(90);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    setPreviewUrl(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, format]);

  async function handleConvert() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("output_format", format);
    form.append("quality", String(quality));
    const result = await run.run("/api/v1/image/convert", form);
    if (result) setPreviewUrl(URL.createObjectURL(result.blob));
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="image/*"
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
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      {selectedFile && (
        <>
          <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="convert-format">Output format</label>
              <select id="convert-format" value={format} onChange={(e) => setFormat(e.target.value)}>
                {FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="convert-quality">Quality: {quality}</label>
              <input
                id="convert-quality"
                type="range"
                min={10}
                max={100}
                step={5}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleConvert}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Converting…" : `🔄 Convert to ${format}`}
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Converting" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Conversion complete"
          previewUrl={previewUrl ?? undefined}
          stats={[
            { label: "Format", value: format },
            { label: "Size", value: formatBytes(run.result.size) },
          ]}
          onDownload={() => run.download()}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPreviewUrl(null);
          }}
          downloadLabel={`Download ${format}`}
        />
      )}
    </ToolLayout>
  );
}
