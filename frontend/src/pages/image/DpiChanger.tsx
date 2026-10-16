import { useEffect, useState } from "react";

import { LiveImagePreview } from "../../components/image/LiveImagePreview";
import { readImageDimensions } from "../../components/image/readImageDimensions";
import type { ImageDimensions } from "../../components/image/readImageDimensions";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";

const TOOL = getToolById("dpi-changer")!;
const PRESETS = [72, 96, 150, 200, 300, 600];

export function DpiChanger() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();
  const [dpi, setDpi] = useState(300);
  const [dims, setDims] = useState<ImageDimensions | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const selectedFile = selection.files[0];

  useEffect(() => {
    if (!selectedFile) {
      setDims(null);
      return;
    }
    let active = true;
    readImageDimensions(selectedFile.file)
      .then((value) => {
        if (active) setDims(value);
      })
      .catch(() => {
        if (active) setDims(null);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  useEffect(() => {
    run.reset();
    setPreviewUrl(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, dpi]);

  async function handleChange() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("dpi", String(dpi));
    const result = await run.run("/api/v1/image/dpi", form, { fallbackFilename: `dpi-${dpi}.jpg` });
    if (result) setPreviewUrl(URL.createObjectURL(result.blob));
  }

  const validDpi = Number.isFinite(dpi) && dpi > 0;
  const printW = dims && validDpi ? (dims.width / dpi).toFixed(1) : "—";
  const printH = dims && validDpi ? (dims.height / dpi).toFixed(1) : "—";
  const dpiLabel = validDpi ? String(dpi) : "—";

  return (
    <ToolLayout tool={TOOL}>
      <div className="live-editor">
        <div className="live-editor__preview">
          {selectedFile && dims && selectedFile.previewUrl ? (
            <LiveImagePreview
              src={selectedFile.previewUrl}
              naturalWidth={dims.width}
              naturalHeight={dims.height}
              targetWidth={dims.width}
              targetHeight={dims.height}
              fit="stretch"
              label="Live preview"
              note={`${dpiLabel} DPI • ≈ ${printW} × ${printH} in`}
            />
          ) : (
            <div className="live-preview__empty" role="status">
              <span className="live-preview__empty-icon" aria-hidden="true">
                📏
              </span>
              <p>Add an image to preview its print size at the selected DPI.</p>
            </div>
          )}
        </div>

        <div className="live-editor__controls">
          <DropZone
            accept="image/*"
            multiple={false}
            isDragging={selection.isDragging}
            hasError={Boolean(selection.error)}
            label="Drag & drop an image here"
            hint="JPG, PNG or TIFF • up to 25 MB"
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
                  <label htmlFor="dpi">DPI (dots per inch)</label>
                  <input
                    id="dpi"
                    type="number"
                    min={36}
                    max={1200}
                    value={dpi}
                    onChange={(e) => setDpi(Number(e.target.value))}
                  />
                </div>
                <div className="field">
                  <label>Quick presets</label>
                  <div className="btn-row" style={{ marginTop: 0 }}>
                    {PRESETS.map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={`btn ${dpi === value ? "btn--primary" : "btn--ghost"}`}
                        onClick={() => setDpi(value)}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleChange}
                  disabled={run.isProcessing || dpi < 36 || dpi > 1200}
                >
                  {run.isProcessing ? "Updating…" : `📏 Set ${dpi} DPI`}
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
        </div>
      </div>

      {run.isProcessing && <ProgressBar value={run.progress} label="Updating DPI" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="DPI updated"
          previewUrl={previewUrl ?? undefined}
          stats={[
            { label: "DPI", value: String(dpi) },
            { label: "Size", value: formatBytes(run.result.size) },
          ]}
          onDownload={() => run.download()}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPreviewUrl(null);
          }}
          downloadLabel="Download image"
        />
      )}
    </ToolLayout>
  );
}
