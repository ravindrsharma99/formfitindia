/** A crop rectangle expressed in an image's natural pixel coordinates. */
export interface CropBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * The largest crop box with the given width/height ratio, centred inside the
 * image. A null (or invalid) ratio returns the full image.
 */
export function centeredBox(width: number, height: number, ratio: number | null): CropBox {
  if (!ratio || ratio <= 0) {
    return { left: 0, top: 0, right: width, bottom: height };
  }
  let w = width;
  let h = width / ratio;
  if (h > height) {
    h = height;
    w = height * ratio;
  }
  const left = Math.round((width - w) / 2);
  const top = Math.round((height - h) / 2);
  return { left, top, right: left + Math.round(w), bottom: top + Math.round(h) };
}

/** True when the box covers the whole image (within a one-pixel tolerance). */
export function isFullBox(box: CropBox, width: number, height: number): boolean {
  return (
    Math.round(box.left) <= 0 &&
    Math.round(box.top) <= 0 &&
    Math.round(box.right) >= width &&
    Math.round(box.bottom) >= height
  );
}
