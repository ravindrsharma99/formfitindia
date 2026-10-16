import type { SelectedFile } from "../../hooks/useFileSelection";
import { formatBytes } from "../../utils/format";
import { cx } from "../../utils/cx";
import "../../styles/image-grid.css";

interface ImageGridProps {
  /** Images in display order. The order maps to the generated PDF's pages. */
  items: SelectedFile[];
  onRemove: (id: string) => void;
  /** 0-based indices, matching `useFileSelection`'s `moveFile`. */
  onMove?: (from: number, to: number) => void;
  /** Optional label shown when there are no images yet. */
  emptyLabel?: string;
}

/**
 * A visual, responsive grid of selected images. Each card shows a large
 * thumbnail with its page order, plus controls to reorder or remove that
 * specific image — mirroring the visual PDF page manager.
 */
export function ImageGrid({ items, onRemove, onMove, emptyLabel }: ImageGridProps) {
  if (items.length === 0) {
    if (!emptyLabel) return null;
    return (
      <div className="image-grid__empty">
        <span className="image-grid__empty-icon" aria-hidden="true">
          🖼️
        </span>
        <p>{emptyLabel}</p>
      </div>
    );
  }

  return (
    <ul className="image-grid" aria-label="Selected images">
      {items.map((item, index) => (
        <li className="image-card" key={item.id}>
          <div className="image-card__thumb">
            {item.previewUrl ? (
              <img
                className="image-card__img"
                src={item.previewUrl}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ) : (
              <span className="image-card__empty" aria-hidden="true">
                📄
              </span>
            )}
            <span className="image-card__badge" aria-hidden="true">
              {index + 1}
            </span>
          </div>

          <div className="image-card__body">
            <span className="image-card__name" title={item.file.name}>
              {item.file.name}
            </span>
            <span className="image-card__meta">{formatBytes(item.file.size)}</span>
          </div>

          <div className="image-card__actions">
            {onMove && (
              <>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move ${item.file.name} earlier`}
                  disabled={index === 0}
                  onClick={() => onMove(index, index - 1)}
                >
                  ◀
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move ${item.file.name} later`}
                  disabled={index === items.length - 1}
                  onClick={() => onMove(index, index + 1)}
                >
                  ▶
                </button>
              </>
            )}
            <button
              type="button"
              className={cx("icon-button", "image-card__remove")}
              aria-label={`Remove ${item.file.name}`}
              onClick={() => onRemove(item.id)}
            >
              🗑
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
