/**
 * Shared helpers for the live PDF editors.
 *
 * The preview image is rendered at `PREVIEW_DPI` dots per inch, so a natural
 * pixel maps back to PDF points with `px * 72 / PREVIEW_DPI`. Keeping the
 * constant in one place means the preview and the point fields stay in sync.
 */

/** Dots per inch used by `/api/v1/pdf/preview`. */
export const PREVIEW_DPI = 110;

/** Natural pixels per PDF point in the rendered preview. */
export const PX_PER_POINT = PREVIEW_DPI / 72;

/** Convert PDF points to preview pixels. */
export function pointsToPx(points: number): number {
  return points * PX_PER_POINT;
}

/** Convert preview pixels to PDF points. */
export function pxToPoints(px: number): number {
  return px / PX_PER_POINT;
}

/**
 * The first page number referenced by a selection string such as `2,5,7` or
 * `3-6`. Returns undefined when no page can be parsed.
 */
export function firstSelectedPage(value: string): number | undefined {
  const match = /\d+/.exec(value);
  if (!match) return undefined;
  const page = Number(match[0]);
  return Number.isInteger(page) && page >= 1 ? page : undefined;
}

/** Standard paper sizes in PDF points, portrait orientation. */
export const PAPER_SIZES_PT: Record<string, { width: number; height: number }> = {
  a4: { width: 595.276, height: 841.89 },
  letter: { width: 612, height: 792 },
  legal: { width: 612, height: 1008 },
};

/** Resolve a target size (and orientation) to points, or null for "fit". */
export function resolveTargetPoints(
  target: string,
  orientation: string,
): { width: number; height: number } | null {
  const size = PAPER_SIZES_PT[target];
  if (!size) return null;
  return orientation === "landscape"
    ? { width: size.height, height: size.width }
    : { width: size.width, height: size.height };
}
