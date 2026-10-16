import { useEffect, useMemo, useState } from "react";

import { LiveImagePreview } from "../../components/image/LiveImagePreview";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ImageCropper } from "../../components/ui/ImageCropper";
import type { CropBox } from "../../components/ui/ImageCropper";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { centeredBox, clamp } from "../../utils/crop";

const TOOL = getToolById("crop-image")!;
const MIN_SIZE = 10;

interface AspectOption {
  id: string;
  label: string;
  /** width / height, or null for a free selection. */
  ratio: number | null;
}

const ASPECTS: AspectOption[] = [
  { id: "free", label: "Free", ratio: null },
  { id: "square", label: "1:1", ratio: 1 },
  { id: "landscape", label: "4:3", ratio: 4 / 3 },
  { id: "portrait", label: "3:4", ratio: 3 / 4 },
  { id: "wide", label: "16:9", ratio: 16 / 9 },
  { id: "tall", label: "9:16", ratio: 9 / 16 },
];

export function CropImage() {
  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState<CropBox>({ left: 0, top: 0, right: 0, bottom: 0 });
  const [aspectId, setAspectId] = useState("free");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const selectedFile = selection.files[0];
  const aspect = ASPECTS.find((item) => item.id === aspectId)?.ratio ?? null;

  useEffect(() => {
    run.reset();
    setPreviewUrl(null);
    setDims(null);
    if (!selectedFile) return;

    const url = URL.createObjectURL(selectedFile.file);
    const img = new Image();
    img.onload = () => {
      setDims({ w: img.naturalWidth, h: img.naturalHeight });
      setBox(
        centeredBox(
          img.naturalWidth,
          img.naturalHeight,
          ASPECTS.find((item) => item.id === aspectId)?.ratio ?? null,
        ),
      );
    };
    img.src = url;
    return () => URL.revokeObjectURL(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  function chooseAspect(option: AspectOption) {
    setAspectId(option.id);
    if (dims) setBox(centeredBox(dims.w, dims.h, option.ratio));
    run.reset();
    setPreviewUrl(null);
  }

  function resetBox() {
    if (dims) setBox(centeredBox(dims.w, dims.h, aspect));
    run.reset();
    setPreviewUrl(null);
  }

  function set(field: keyof CropBox, value: string) {
    const parsed = Number.parseInt(value, 10);
    const num = Number.isFinite(parsed) ? parsed : 0;
    setBox((prev) => {
      if (!dims) return prev;
      switch (field) {
        case "left":
          return { ...prev, left: clamp(num, 0, prev.right - MIN_SIZE) };
        case "top":
          return { ...prev, top: clamp(num, 0, prev.bottom - MIN_SIZE) };
        case "right":
          return { ...prev, right: clamp(num, prev.left + MIN_SIZE, dims.w) };
        case "bottom":
          return { ...prev, bottom: clamp(num, prev.top + MIN_SIZE, dims.h) };
        default:
          return prev;
      }
    });
  }

  const error = useMemo(() => {
    if (!dims) return null;
    if (box.right - box.left < MIN_SIZE || box.bottom - box.top < MIN_SIZE) {
      return `Crop area must be at least ${MIN_SIZE} × ${MIN_SIZE} px.`;
    }
    return null;
  }, [box, dims]);

  const cropWidth = Math.max(0, box.right - box.left);
  const cropHeight = Math.max(0, box.bottom - box.top);

  async function handleCrop() {
    if (!selectedFile || error) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("left", String(Math.round(box.left)));
    form.append("top", String(Math.round(box.top)));
    form.append("right", String(Math.round(box.right)));
    form.append("bottom", String(Math.round(box.bottom)));
    const result = await run.run("/api/v1/image/crop", form, { fallbackFilename: "cropped.jpg" });
    if (result) setPreviewUrl(URL.createObjectURL(result.blob));
  }

  function clearAll() {
    selection.clearFiles();
    run.reset();
    setPreviewUrl(null);
  }

  const ready = Boolean(selectedFile && dims && selectedFile.previewUrl);

  return (
    <ToolLayout tool={TOOL}>
      <div className="live-editor">
        <div className="live-editor__preview">
          {ready && dims && selectedFile?.previewUrl ? (
            <LiveImagePreview
              src={selectedFile.previewUrl}
              naturalWidth={dims.w}
              naturalHeight={dims.h}
              targetWidth={cropWidth}
              targetHeight={cropHeight}
              fit="stretch"
              crop={box}
              label="Cropped result"
              note="updates as you adjust"
            />
          ) : (
            <div className="live-preview__empty" role="status">
              <span className="live-preview__empty-icon" aria-hidden="true">
                ✂️
              </span>
              <p>Add an image to preview the cropped result as you adjust the selection.</p>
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
            hint="JPG, PNG, WebP • up to 25 MB"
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

          {selectedFile && dims && selectedFile.previewUrl && (
            <>
              <div className="cropper-frame">
                <ImageCropper
                  src={selectedFile.previewUrl}
                  naturalWidth={dims.w}
                  naturalHeight={dims.h}
                  value={box}
                  onChange={setBox}
                  aspect={aspect}
                />
              </div>

              <div className="cropper-toolbar">
                <span className="cropper-toolbar__label">Aspect ratio</span>
                <div className="chip-row" role="group" aria-label="Aspect ratio">
                  {ASPECTS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`chip${aspectId === option.id ? " chip--active" : ""}`}
                      aria-pressed={aspectId === option.id}
                      onClick={() => chooseAspect(option)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <button type="button" className="btn btn--ghost" onClick={resetBox}>
                  Reset selection
                </button>
              </div>

              <p className="field__help" style={{ marginTop: 12 }}>
                Drag the box to reposition it, drag a handle to resize, or click and drag on the image
                to draw a new selection.
              </p>

              <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
                <div className="field">
                  <label htmlFor="crop-left">Left (px)</label>
                  <input id="crop-left" type="number" value={Math.round(box.left)} onChange={(e) => set("left", e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="crop-top">Top (px)</label>
                  <input id="crop-top" type="number" value={Math.round(box.top)} onChange={(e) => set("top", e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="crop-right">Right (px)</label>
                  <input id="crop-right" type="number" value={Math.round(box.right)} onChange={(e) => set("right", e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="crop-bottom">Bottom (px)</label>
                  <input id="crop-bottom" type="number" value={Math.round(box.bottom)} onChange={(e) => set("bottom", e.target.value)} />
                </div>
              </div>

              <p className="field__help" style={{ marginTop: 8 }}>
                Source image: {dims.w} × {dims.h} px • Selection: {cropWidth} × {cropHeight} px
              </p>

              {error && (
                <div className="status status--error" role="alert">
                  <span aria-hidden="true">⚠️</span>
                  <span>{error}</span>
                </div>
              )}

              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleCrop}
                  disabled={run.isProcessing || Boolean(error)}
                >
                  {run.isProcessing ? "Cropping…" : "✂️ Crop image"}
                </button>
                <button type="button" className="btn btn--ghost" onClick={clearAll}>
                  Clear
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {run.isProcessing && <ProgressBar value={run.progress} label="Cropping" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Crop complete"
          previewUrl={previewUrl ?? undefined}
          previewAlt="Cropped image preview"
          stats={[
            { label: "Output size", value: `${cropWidth} × ${cropHeight} px` },
            { label: "Source size", value: `${dims?.w ?? "—"} × ${dims?.h ?? "—"} px` },
          ]}
          onDownload={() => run.download()}
          onReset={clearAll}
          downloadLabel="Download cropped image"
        />
      )}
    </ToolLayout>
  );
}
