import { useEffect, useMemo, useState } from "react";

import { AdSlot } from "../../components/common/AdSlot";
import { Breadcrumbs } from "../../components/common/Breadcrumbs";
import { LiveImagePreview } from "../../components/image/LiveImagePreview";
import type { LivePreviewFit } from "../../components/image/LiveImagePreview";
import { readImageDimensions } from "../../components/image/readImageDimensions";
import type { ImageDimensions } from "../../components/image/readImageDimensions";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { ImageCropper } from "../../components/ui/ImageCropper";
import type { CropBox } from "../../components/ui/ImageCropper";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useSeo } from "../../hooks/useSeo";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes } from "../../utils/format";
import { centeredBox, isFullBox } from "../../utils/crop";
import { cx } from "../../utils/cx";
import { numberField } from "../../utils/validation";

const TOOL = getToolById("resize-image")!;

const validateWidth = numberField({
  label: "Width",
  integer: true,
  min: 1,
  max: 20000,
  optional: true,
});
const validateHeight = numberField({
  label: "Height",
  integer: true,
  min: 1,
  max: 20000,
  optional: true,
});

interface CropAspectOption {
  id: string;
  label: string;
}

const CROP_ASPECTS: CropAspectOption[] = [
  { id: "free", label: "Free" },
  { id: "square", label: "1:1" },
  { id: "original", label: "Original" },
  { id: "landscape", label: "4:3" },
  { id: "portrait", label: "3:4" },
  { id: "wide", label: "16:9" },
  { id: "tall", label: "9:16" },
];

/** Resolve a crop aspect preset to a width/height ratio (or null for free). */
function cropRatio(id: string, dims: ImageDimensions | null): number | null {
  switch (id) {
    case "square":
      return 1;
    case "original":
      return dims ? dims.width / dims.height : null;
    case "landscape":
      return 4 / 3;
    case "portrait":
      return 3 / 4;
    case "wide":
      return 16 / 9;
    case "tall":
      return 9 / 16;
    default:
      return null;
  }
}

export function ResizeImage() {
  useSeo({
    title: "Photo Resizer — Resize Images to Exact Pixels",
    description: TOOL.description,
    canonicalPath: TOOL.path,
  });

  const selection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });

  const run = useToolRun();
  const [width, setWidth] = useState("");
  const [height, setHeight] = useState("");
  const [keepAspect, setKeepAspect] = useState(true);
  const [fit, setFit] = useState("contain");
  const [outputFormat, setOutputFormat] = useState("auto");
  const [original, setOriginal] = useState<ImageDimensions | null>(null);
  const [resultDims, setResultDims] = useState<ImageDimensions | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cropEnabled, setCropEnabled] = useState(false);
  const [cropBox, setCropBox] = useState<CropBox | null>(null);
  const [cropAspectId, setCropAspectId] = useState("free");

  const selectedFile = selection.files[0];
  const cropRatioValue = cropRatio(cropAspectId, original);

  useEffect(() => {
    if (!selectedFile) {
      setOriginal(null);
      return;
    }
    let active = true;
    readImageDimensions(selectedFile.file)
      .then((dims) => {
        if (!active) return;
        setOriginal(dims);
        if (!width && !height) {
          setWidth(String(dims.width));
          setHeight(String(dims.height));
        }
      })
      .catch(() => setOriginal(null));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  useEffect(() => {
    setResultDims(null);
    setPreviewUrl(null);
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id, width, height, keepAspect, fit, outputFormat]);

  useEffect(() => {
    if (!cropEnabled || !original) {
      setCropBox(null);
      return;
    }
    setCropBox(centeredBox(original.width, original.height, cropRatioValue));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cropEnabled, original?.width, original?.height, cropAspectId]);

  const widthError = selectedFile ? validateWidth(width) : null;
  const heightError = selectedFile ? validateHeight(height) : null;
  const formError = useMemo(() => {
    if (!selectedFile) return null;
    if (!width.trim() && !height.trim()) return "Enter a width, a height, or both.";
    return null;
  }, [selectedFile, width, height]);
  const invalid = Boolean(widthError || heightError || formError);

  // ----- Live preview geometry -------------------------------------------
  // Size of the source *after* the optional crop (this is what gets resized).
  const sourceWidth =
    cropEnabled && cropBox
      ? Math.max(1, Math.round(cropBox.right - cropBox.left))
      : original?.width ?? 0;
  const sourceHeight =
    cropEnabled && cropBox
      ? Math.max(1, Math.round(cropBox.bottom - cropBox.top))
      : original?.height ?? 0;

  const parsedWidth = Number.parseFloat(width);
  const parsedHeight = Number.parseFloat(height);
  const hasWidth = Number.isFinite(parsedWidth) && parsedWidth > 0;
  const hasHeight = Number.isFinite(parsedHeight) && parsedHeight > 0;

  let previewWidth: number;
  let previewHeight: number;
  if (!hasWidth && !hasHeight) {
    // No dimensions entered yet — preview at the (cropped) natural size.
    previewWidth = sourceWidth || 1;
    previewHeight = sourceHeight || 1;
  } else if (hasWidth && hasHeight) {
    previewWidth = parsedWidth;
    previewHeight = parsedHeight;
  } else if (hasWidth) {
    previewWidth = parsedWidth;
    previewHeight =
      keepAspect && sourceWidth > 0
        ? Math.round((parsedWidth * sourceHeight) / sourceWidth)
        : sourceHeight || 1;
  } else {
    previewHeight = parsedHeight;
    previewWidth =
      keepAspect && sourceHeight > 0
        ? Math.round((parsedHeight * sourceWidth) / sourceHeight)
        : sourceWidth || 1;
  }

  const previewFit: LivePreviewFit = keepAspect
    ? (fit as LivePreviewFit)
    : "stretch";

  async function handleResize() {
    if (!selectedFile || invalid) return;

    // Optional first pass: crop the image to the interactive selection.
    let uploadFile: Blob = selectedFile.file;
    if (cropEnabled && cropBox && original && !isFullBox(cropBox, original.width, original.height)) {
      const cropForm = new FormData();
      cropForm.append("file", selectedFile.file);
      cropForm.append("left", String(Math.round(cropBox.left)));
      cropForm.append("top", String(Math.round(cropBox.top)));
      cropForm.append("right", String(Math.round(cropBox.right)));
      cropForm.append("bottom", String(Math.round(cropBox.bottom)));
      const cropResult = await run.run("/api/v1/image/crop", cropForm, {
        fallbackFilename: "cropped.png",
      });
      if (!cropResult) return;
      uploadFile = cropResult.blob;
    }

    const form = new FormData();
    form.append("file", uploadFile, selectedFile.file.name);
    if (width) form.append("width", width);
    if (height) form.append("height", height);
    form.append("keep_aspect_ratio", String(keepAspect));
    form.append("fit", keepAspect ? fit : "stretch");
    if (outputFormat !== "auto") form.append("output_format", outputFormat);

    setResultDims(null);
    const result = await run.run("/api/v1/image/resize", form, {
      fallbackFilename: `resized-${selectedFile.file.name}`,
    });
    if (result) {
      setPreviewUrl(URL.createObjectURL(result.blob));
      try {
        const dims = await readImageDimensions(new File([result.blob], "preview"));
        setResultDims(dims);
      } catch {
        setResultDims(null);
      }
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

      <AdSlot slot="tool-top-resize-image" />

      <section className="tool-panel" aria-label="Resize image workspace">
        <div className="live-editor">
          <div className="live-editor__preview">
            {selectedFile && original && selectedFile.previewUrl ? (
              <LiveImagePreview
                src={selectedFile.previewUrl}
                naturalWidth={original.width}
                naturalHeight={original.height}
                targetWidth={previewWidth}
                targetHeight={previewHeight}
                fit={previewFit}
                crop={cropEnabled ? cropBox : null}
                label="Live preview"
                note={
                  cropEnabled && cropBox ? "cropped, then resized" : "resized output"
                }
              />
            ) : (
              <div className="live-preview__empty" role="status">
                <span className="live-preview__empty-icon" aria-hidden="true">
                  🖼️
                </span>
                <p>Add an image to see a live preview of the resized result.</p>
              </div>
            )}
          </div>

          <div className="live-editor__controls">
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

            <FileList
              files={selection.files}
              onRemove={(id) => {
                selection.removeFile(id);
                run.reset();
              }}
            />

            {selectedFile && (
              <>
                {original && (
                  <p className="field__help" style={{ marginTop: 12 }}>
                    Original: <strong>{original.width} × {original.height}</strong> px
                  </p>
                )}

                <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
                  <div className={cx("field", widthError && "field--invalid")}>
                    <label htmlFor="width">Width (px)</label>
                    <input
                      id="width"
                      type="number"
                      min={1}
                      max={20000}
                      inputMode="numeric"
                      value={width}
                      aria-invalid={Boolean(widthError)}
                      aria-describedby={widthError ? "width-error" : undefined}
                      onChange={(event) => setWidth(event.target.value)}
                    />
                    <FieldError id="width-error" message={widthError} />
                  </div>
                  <div className={cx("field", heightError && "field--invalid")}>
                    <label htmlFor="height">Height (px)</label>
                    <input
                      id="height"
                      type="number"
                      min={1}
                      max={20000}
                      inputMode="numeric"
                      value={height}
                      aria-invalid={Boolean(heightError)}
                      aria-describedby={heightError ? "height-error" : undefined}
                      onChange={(event) => setHeight(event.target.value)}
                    />
                    <FieldError id="height-error" message={heightError} />
                  </div>

                  <div className="field">
                    <label>Options</label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={keepAspect}
                        onChange={(event) => setKeepAspect(event.target.checked)}
                      />
                      Keep aspect ratio
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={cropEnabled}
                        onChange={(event) => {
                          setCropEnabled(event.target.checked);
                          run.reset();
                          setResultDims(null);
                          setPreviewUrl(null);
                        }}
                      />
                      Crop before resizing
                    </label>
                  </div>

                  {keepAspect && (
                    <div className="field">
                      <label htmlFor="fit">Scaling mode</label>
                      <select id="fit" value={fit} onChange={(event) => setFit(event.target.value)}>
                        <option value="contain">Fit inside (add padding)</option>
                        <option value="cover">Fill &amp; crop</option>
                        <option value="stretch">Stretch to exact</option>
                      </select>
                    </div>
                  )}

                  <div className="field">
                    <label htmlFor="resize-format">Output format</label>
                    <select
                      id="resize-format"
                      value={outputFormat}
                      onChange={(event) => setOutputFormat(event.target.value)}
                    >
                      <option value="auto">Keep original format</option>
                      <option value="JPEG">JPEG (.jpg)</option>
                      <option value="PNG">PNG (.png)</option>
                      <option value="WEBP">WebP (.webp)</option>
                    </select>
                  </div>
                </div>

                {cropEnabled && original && selectedFile?.previewUrl && cropBox && (
                  <>
                    <div className="cropper-frame">
                      <ImageCropper
                        src={selectedFile.previewUrl}
                        naturalWidth={original.width}
                        naturalHeight={original.height}
                        value={cropBox}
                        onChange={setCropBox}
                        aspect={cropRatio(cropAspectId, original)}
                      />
                    </div>

                    <div className="cropper-toolbar">
                      <span className="cropper-toolbar__label">Crop aspect</span>
                      <div className="chip-row" role="group" aria-label="Crop aspect ratio">
                        {CROP_ASPECTS.map((option) => {
                          const active = cropAspectId === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              className={`chip${active ? " chip--active" : ""}`}
                              aria-pressed={active}
                              onClick={() => setCropAspectId(option.id)}
                            >
                              {option.label}
                              {option.id === "original" && original
                                ? ` (${original.width}:${original.height})`
                                : ""}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <p className="field__help" style={{ marginTop: 8 }}>
                      Crop selection:{" "}
                      <strong>
                        {Math.round(cropBox.right - cropBox.left)} ×{" "}
                        {Math.round(cropBox.bottom - cropBox.top)} px
                      </strong>
                    </p>
                  </>
                )}

                {formError && (
                  <div className="status status--error" role="alert">
                    <span aria-hidden="true">⚠️</span>
                    <span>{formError}</span>
                  </div>
                )}

                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={handleResize}
                    disabled={run.isProcessing || invalid}
                  >
                    {run.isProcessing ? "Resizing…" : "📐 Resize image"}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => {
                      selection.clearFiles();
                      run.reset();
                      setResultDims(null);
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

        {run.isProcessing && <ProgressBar value={run.progress} label="Resizing" />}

        {run.error && (
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{run.error}</span>
          </div>
        )}

        {run.result && (
          <ResultPanel
            title="Resize complete"
            previewUrl={previewUrl ?? undefined}
            previewAlt="Resized image preview"
            stats={[
              {
                label: "New size",
                value: resultDims ? `${resultDims.width}×${resultDims.height}` : "—",
              },
              { label: "Pixels", value: original ? `${original.width}×${original.height}` : "—" },
              { label: "File size", value: formatBytes(run.result.size) },
              {
                label: "Format",
                value: run.result.filename.split(".").pop()?.toUpperCase() ?? "—",
              },
            ]}
            onDownload={() => run.download(`resized-${selectedFile?.file.name ?? "image"}`)}
            onReset={() => {
              selection.clearFiles();
              run.reset();
              setResultDims(null);
              setPreviewUrl(null);
            }}
            downloadLabel="Download resized image"
          />
        )}
      </section>

      <AdSlot variant="rectangle" slot="tool-bottom-resize-image" />

      <div className="info-grid">
        <section className="info-card">
          <h3>Popular sizes</h3>
          <ul className="steps">
            <li>Passport photo: 35 × 45 mm (approx. 413 × 531 px).</li>
            <li>Signature: 140 × 60 px.</li>
            <li>Social profile: 500 × 500 px.</li>
          </ul>
        </section>
        <section className="info-card">
          <h3>Good to know</h3>
          <ul className="steps">
            <li>Uncheck &quot;keep aspect ratio&quot; to set exact dimensions.</li>
            <li>Use PNG for graphics, JPEG for photos.</li>
            <li>Up to 20,000 px per side is supported.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
