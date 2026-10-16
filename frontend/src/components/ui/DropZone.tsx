import { useId, useRef } from "react";

import { classNames } from "../../utils/format";

interface DropZoneProps {
  accept: string;
  multiple?: boolean;
  isDragging: boolean;
  hasError?: boolean;
  disabled?: boolean;
  /** Describes accepted types, e.g. "JPG, PNG or WebP up to 25 MB". */
  hint: string;
  label: string;
  onFiles: (files: FileList) => void;
  onDragEnter: (event: React.DragEvent) => void;
  onDragOver: (event: React.DragEvent) => void;
  onDragLeave: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
}

export function DropZone({
  accept,
  multiple = false,
  isDragging,
  hasError,
  disabled,
  hint,
  label,
  onFiles,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  return (
    <div
      className={classNames(
        "dropzone",
        isDragging && "dropzone--active",
        hasError && "dropzone--error",
      )}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label={label}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragEnter={disabled ? undefined : onDragEnter}
      onDragOver={disabled ? undefined : onDragOver}
      onDragLeave={disabled ? undefined : onDragLeave}
      onDrop={disabled ? undefined : onDrop}
    >
      <span className="dropzone__icon" aria-hidden="true">
        {isDragging ? "📥" : "☁️"}
      </span>
      <p style={{ margin: 0, fontWeight: 600 }}>
        {isDragging ? "Drop your files here" : label}
      </p>
      <p className="dropzone__hint">{hint}</p>
      <input
        ref={inputRef}
        id={inputId}
        className="dropzone__input"
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(event) => {
          if (event.target.files?.length) onFiles(event.target.files);
          // Reset so selecting the same file again re-triggers change.
          event.target.value = "";
        }}
      />
    </div>
  );
}
