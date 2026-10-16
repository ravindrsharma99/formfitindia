import type { CSSProperties } from "react";

import { cx } from "../../utils/cx";
import "../../styles/page-grid.css";
import type { PdfThumbnail } from "./usePdfThumbnails";

export interface PdfPageGridProps {
  /** Thumbnails in display order. */
  pages: PdfThumbnail[];
  loading?: boolean;
  error?: string | null;
  /** Page numbers the user has toggled (delete marks or extracted selection). */
  marked?: number[];
  /** Semantics of the per-page primary action. Defaults to "select". */
  action?: "delete" | "select";
  /** Fired when the primary per-page action is triggered. */
  onToggle?: (page: number) => void;
  /**
   * When provided, per-page reorder arrows are shown. `direction` is -1 to move
   * the page earlier in the displayed order, +1 to move it later.
   */
  onMove?: (page: number, direction: -1 | 1) => void;
  /** Degrees applied to *marked* pages so a rotate preview is visible. */
  previewRotation?: number;
  /**
   * Render as a read-only reference: thumbnails and page-number badges only,
   * with the per-page action bar hidden. Use this for tools whose backend can
   * only act on *every* page, so users can still recognise page numbers.
   */
  readOnly?: boolean;
  /** Accessible group label. */
  label?: string;
}

function normalizeRotation(degrees: number): number {
  return ((Math.round(degrees / 90) * 90) % 360 + 360) % 360;
}

/**
 * A responsive, accessible grid of PDF page thumbnails. Each card shows the
 * rendered page and a per-page action bar so users can act on a *specific*
 * page: toggle its removal (delete mode), toggle its selection (select mode)
 * and, optionally, move it earlier/later in the order.
 *
 * Pass `readOnly` to drop the action bar and keep just the thumbnails and page
 * badges, for tools whose backend can only act on every page.
 */
export function PdfPageGrid({
  pages,
  loading = false,
  error = null,
  marked = [],
  action = "select",
  onToggle,
  onMove,
  previewRotation = 0,
  readOnly = false,
  label = "Pages",
}: PdfPageGridProps) {
  if (error) {
    return (
      <div className="page-grid__state page-grid__state--error" role="alert">
        <span aria-hidden="true">⚠️</span>
        <span>{error}</span>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="page-grid__state" role="status" aria-live="polite">
        <span className="page-grid__spinner" aria-hidden="true" />
        <span>Rendering page thumbnails…</span>
      </div>
    );
  }

  if (pages.length === 0) return null;

  const markedSet = new Set(marked);
  const isDelete = action === "delete";
  const rotation = previewRotation && normalizeRotation(previewRotation) % 180 !== 0;

  return (
    <ul className="page-grid" aria-label={label}>
      {pages.map((page, index) => {
        const isMarked = markedSet.has(page.page);
        // Rotating 90/270 swaps the visual aspect ratio inside the portrait
        // thumbnail box, so shrink slightly to keep the whole page visible.
        const imageStyle: CSSProperties | undefined =
          previewRotation && isMarked
            ? {
                transform: `rotate(${previewRotation}deg)${
                  rotation ? " scale(0.72)" : ""
                }`,
              }
            : undefined;

        const toggleLabel = isMarked
          ? isDelete
            ? `Restore page ${page.page}`
            : `Unselect page ${page.page}`
          : isDelete
            ? `Delete page ${page.page}`
            : `Select page ${page.page}`;

        return (
          <li
            key={page.page}
            className={cx(
              "page-card",
              isMarked && "page-card--marked",
              isMarked && (isDelete ? "page-card--deleting" : "page-card--selected"),
            )}
          >
            <div className="page-card__thumb">
              {page.dataUrl ? (
                <img
                  className="page-card__img"
                  src={page.dataUrl}
                  alt={`Page ${page.page}`}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  style={imageStyle}
                />
              ) : (
                <span className="page-card__placeholder" aria-hidden="true">
                  📄
                </span>
              )}
              <span className="page-card__badge">{page.page}</span>
              {isMarked && (
                <span className="page-card__overlay" aria-hidden="true">
                  {isDelete ? "✕" : "✓"}
                </span>
              )}
            </div>

            {!readOnly && (
              <div className="page-card__actions">
                {onToggle && (
                  <button
                    type="button"
                    className={cx("page-card__btn", isMarked && "page-card__btn--active")}
                    aria-label={toggleLabel}
                    aria-pressed={isMarked}
                    onClick={() => onToggle(page.page)}
                  >
                    <span aria-hidden="true">
                      {isDelete ? (isMarked ? "↺" : "🗑") : "✓"}
                    </span>
                  </button>
                )}

                {onMove && (
                  <>
                    <button
                      type="button"
                      className="page-card__btn"
                      aria-label={`Move page ${page.page} earlier`}
                      disabled={index === 0}
                      onClick={() => onMove(page.page, -1)}
                    >
                      <span aria-hidden="true">◀</span>
                    </button>
                    <button
                      type="button"
                      className="page-card__btn"
                      aria-label={`Move page ${page.page} later`}
                      disabled={index === pages.length - 1}
                      onClick={() => onMove(page.page, 1)}
                    >
                      <span aria-hidden="true">▶</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
