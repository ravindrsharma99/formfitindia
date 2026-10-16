import type { SelectedFile } from "../../hooks/useFileSelection";
import { formatBytes } from "../../utils/format";

interface FileListProps {
  files: SelectedFile[];
  onRemove: (id: string) => void;
  onMove?: (from: number, to: number) => void;
  reorderable?: boolean;
}

export function FileList({ files, onRemove, onMove, reorderable }: FileListProps) {
  if (!files.length) return null;

  return (
    <ul className="file-list" aria-label="Selected files">
      {files.map((item, index) => (
        <li className="file-item" key={item.id}>
          {item.previewUrl ? (
            <img className="file-item__thumb" src={item.previewUrl} alt="" />
          ) : (
            <span className="file-item__thumb" aria-hidden="true" style={{ display: "grid", placeItems: "center" }}>
              📄
            </span>
          )}
          <div className="file-item__body">
            <div className="file-item__name" title={item.file.name}>
              {reorderable ? `${index + 1}. ` : ""}
              {item.file.name}
            </div>
            <div className="file-item__meta">{formatBytes(item.file.size)}</div>
          </div>
          <div className="file-item__actions">
            {reorderable && onMove && (
              <>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move ${item.file.name} up`}
                  disabled={index === 0}
                  onClick={() => onMove(index, index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move ${item.file.name} down`}
                  disabled={index === files.length - 1}
                  onClick={() => onMove(index, index + 1)}
                >
                  ↓
                </button>
              </>
            )}
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove ${item.file.name}`}
              onClick={() => onRemove(item.id)}
            >
              ✕
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
