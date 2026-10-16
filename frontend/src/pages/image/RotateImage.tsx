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

const TOOL = getToolById("rotate-image")!;
const ANGLES = [90, 180, 270];

export function RotateImage() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();
  const [rotate, setRotate] = useState(90);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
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
  }, [selectedFile?.id, rotate, flipH, flipV]);

  async function handleRotate() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("rotate", String(rotate));
    form.append("flip_horizontal", String(flipH));
    form.append("flip_vertical", String(flipV));

    const result = await run.run("/api/v1/image/rotate", form, {
      fallbackFilename: "rotated.jpg",
    });
    if (result) setPreviewUrl(URL.createObjectURL(result.blob));
  }

  const swapped = rotate === 90 || rotate === 270;

  return (
    <ToolLayout tool={TOOL}>
      <div className="live-editor">
        <div className="live-editor__preview">
          {selectedFile && dims && selectedFile.previewUrl ? (
            <LiveImagePreview
              src={selectedFile.previewUrl}
              naturalWidth={dims.width}
              naturalHeight={dims.height}
              targetWidth={swapped ? dims.height : dims.width}
              targetHeight={swapped ? dims.width : dims.height}
              fit="stretch"
              rotate={rotate}
              flipH={flipH}
              flipV={flipV}
              label="Live preview"
              note="updates instantly"
            />
          ) : (
            <div className="live-preview__empty" role="status">
              <span className="live-preview__empty-icon" aria-hidden="true">
                🔄
              </span>
              <p>Add an image to preview the rotation and flips before applying.</p>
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
              <fieldset
                className="field-grid field-grid--2"
                style={{ marginTop: 16, border: 0, padding: 0 }}
              >
                <legend className="sr-only">Rotation</legend>
                <div className="field">
                  <label htmlFor="rotate">Rotate</label>
                  <select id="rotate" value={rotate} onChange={(e) => setRotate(Number(e.target.value))}>
                    {ANGLES.map((a) => (
                      <option key={a} value={a}>
                        {a === 90 ? "90° clockwise" : a === 180 ? "180°" : "270° clockwise"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Flip</label>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={flipH} onChange={(e) => setFlipH(e.target.checked)} />
                    Horizontal
                  </label>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={flipV} onChange={(e) => setFlipV(e.target.checked)} />
                    Vertical
                  </label>
                </div>
              </fieldset>

              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleRotate}
                  disabled={run.isProcessing}
                >
                  {run.isProcessing ? "Applying…" : "🔄 Apply rotation & flip"}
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
        </div>
      </div>

      {run.isProcessing && <ProgressBar value={run.progress} label="Rotating" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Image rotated"
          previewUrl={previewUrl ?? undefined}
          stats={[{ label: "File size", value: formatBytes(run.result.size) }]}
          onDownload={() => run.download()}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPreviewUrl(null);
          }}
        />
      )}
    </ToolLayout>
  );
}
