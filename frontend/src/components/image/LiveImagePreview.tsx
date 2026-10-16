import { useEffect, useRef, useState } from "react";

import "../../styles/live-preview.css";

/** How the source is mapped onto the target canvas. */
export type LivePreviewFit = "contain" | "cover" | "stretch";

/** Crop rectangle in the source image's natural pixel coordinates. */
export interface LivePreviewCrop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LiveImagePreviewProps {
  /** Object URL of the source image. The caller owns and revokes it. */
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  /** Target width in px. Values <= 0 / NaN fall back to the natural width. */
  targetWidth: number;
  targetHeight: number;
  /** Contains = letterbox with `background`; cover = centre-crop; stretch = exact. */
  fit?: LivePreviewFit;
  crop?: LivePreviewCrop | null;
  /** Padding colour used by the "contain" fit. Defaults to white. */
  background?: string;
  /** Optional heading shown above the canvas. */
  label?: string;
  /** Optional extra text shown beside the pixel dimensions. */
  note?: string;
  /** Clockwise rotation in degrees (snapped to 0 / 90 / 180 / 270). */
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
}

/** Coerce to a positive integer pixel count (min 1). */
function positive(value: number, fallback = 1): number {
  if (!Number.isFinite(value) || value <= 0) return Math.max(1, Math.round(fallback));
  return Math.max(1, Math.round(value));
}

/** Snap a rotation to the nearest quarter turn and normalise into [0, 360). */
function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const snapped = Math.round(angle / 90) * 90;
  return ((snapped % 360) + 360) % 360;
}

/**
 * Renders the result of the current editing settings onto a canvas — no server
 * round-trip. The canvas keeps its true pixel dimensions while its CSS size is
 * scaled down to fit the container.
 */
export function LiveImagePreview({
  src,
  naturalWidth,
  naturalHeight,
  targetWidth,
  targetHeight,
  fit = "contain",
  crop = null,
  background = "#ffffff",
  label,
  note,
  rotate = 0,
  flipH = false,
  flipV = false,
}: LiveImagePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);

  const targetW = positive(targetWidth, positive(naturalWidth));
  const targetH = positive(targetHeight, positive(naturalHeight));

  // Decode the source image whenever its URL changes. The URL is owned by the
  // caller, so we never revoke it here.
  useEffect(() => {
    if (!src) {
      setImage(null);
      return;
    }
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) setImage(img);
    };
    img.onerror = () => {
      if (active) setImage(null);
    };
    img.src = src;
    return () => {
      active = false;
    };
  }, [src]);

  // Redraw on every change to the settings or the decoded image.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    if (!image) return;

    const iw = positive(naturalWidth, image.naturalWidth || 1);
    const ih = positive(naturalHeight, image.naturalHeight || 1);

    // Source sub-rectangle (natural px), clamped to the image bounds.
    let sx = 0;
    let sy = 0;
    let sw = image.naturalWidth || iw;
    let sh = image.naturalHeight || ih;
    if (crop) {
      const left = Math.max(0, Math.min(crop.left, iw));
      const top = Math.max(0, Math.min(crop.top, ih));
      const right = Math.max(left, Math.min(crop.right, iw));
      const bottom = Math.max(top, Math.min(crop.bottom, ih));
      sx = left;
      sy = top;
      sw = Math.max(1, right - left);
      sh = Math.max(1, bottom - top);
    }

    const angle = normalizeAngle(rotate);
    const swapped = angle === 90 || angle === 270;
    // Dimensions of the content once rotation is applied.
    const contentW = swapped ? sh : sw;
    const contentH = swapped ? sw : sh;

    if (fit === "contain") {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, targetW, targetH);
    }

    // Destination rectangle for the rotated content.
    let dw: number;
    let dh: number;
    let dx: number;
    let dy: number;
    if (fit === "stretch") {
      dw = targetW;
      dh = targetH;
      dx = 0;
      dy = 0;
    } else {
      const scale =
        fit === "cover"
          ? Math.max(targetW / contentW, targetH / contentH)
          : Math.min(targetW / contentW, targetH / contentH);
      dw = contentW * scale;
      dh = contentH * scale;
      dx = (targetW - dw) / 2;
      dy = (targetH - dh) / 2;
    }

    // The unrotated box that becomes dw × dh after the rotation below.
    const boxW = swapped ? dh : dw;
    const boxH = swapped ? dw : dh;

    ctx.save();
    ctx.translate(dx + dw / 2, dy + dh / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, sx, sy, sw, sh, -boxW / 2, -boxH / 2, boxW, boxH);
    ctx.restore();
  }, [
    image,
    targetW,
    targetH,
    fit,
    crop,
    background,
    rotate,
    flipH,
    flipV,
    naturalWidth,
    naturalHeight,
  ]);

  return (
    <div className="live-preview">
      {label && <span className="live-preview__label">{label}</span>}
      <div className="live-preview__canvas-wrap">
        <canvas
          ref={canvasRef}
          className="live-preview__canvas"
          role="img"
          aria-label={`${label ?? "Live preview"} — ${targetW} by ${targetH} pixels`}
        />
      </div>
      <div className="live-preview__caption">
        <span>
          <strong>
            {targetW} × {targetH}
          </strong>{" "}
          px
        </span>
        {note && <span className="live-preview__note">{note}</span>}
      </div>
    </div>
  );
}
