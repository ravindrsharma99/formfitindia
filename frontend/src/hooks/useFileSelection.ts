import { useCallback, useMemo, useRef, useState } from "react";

import { MAX_FILES, MAX_UPLOAD_MB } from "../constants/tools";
import { formatBytes } from "../utils/format";

export interface SelectedFile {
  id: string;
  file: File;
  /** Object URL for image previews; undefined for non-images. */
  previewUrl?: string;
}

export interface UseFileSelectionOptions {
  accept: string[];
  /** Optional MIME prefix used to build previews, e.g. "image/". */
  previewPrefix?: string;
  maxFiles?: number;
  maxSizeMb?: number;
  /** Validate a file beyond MIME/extension. Return an error string or null. */
  validate?: (file: File) => string | null;
}

export interface FileSelection {
  files: SelectedFile[];
  error: string | null;
  isDragging: boolean;
  isFull: boolean;
  addFiles: (incoming: FileList | File[]) => void;
  removeFile: (id: string) => void;
  clearFiles: () => void;
  moveFile: (from: number, to: number) => void;
  setError: (message: string | null) => void;
  onDragEnter: (event: React.DragEvent) => void;
  onDragOver: (event: React.DragEvent) => void;
  onDragLeave: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
}

let counter = 0;
function nextId(): string {
  counter += 1;
  return `file-${Date.now()}-${counter}`;
}

function pluralizeFiles(count: number): string {
  return `${count} ${count === 1 ? "file" : "files"}`;
}

export function useFileSelection(options: UseFileSelectionOptions): FileSelection {
  const {
    accept,
    previewPrefix,
    maxFiles = MAX_FILES,
    maxSizeMb = MAX_UPLOAD_MB,
    validate,
  } = options;

  const [files, setFiles] = useState<SelectedFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  // Mirror of the committed list. Kept in sync synchronously so that multiple
  // `addFiles` calls within one render tick see the correct running total, and
  // so all validation happens once (outside any state updater).
  const filesRef = useRef<SelectedFile[]>([]);

  const maxBytes = maxSizeMb * 1024 * 1024;

  // Single place that commits a new list to both the ref and React state. The
  // value passed to setState is computed eagerly, keeping the updater pure
  // (important under React StrictMode, which invokes updaters twice in dev).
  const commitFiles = useCallback((next: SelectedFile[]) => {
    filesRef.current = next;
    setFiles(next);
  }, []);

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      const current = filesRef.current;
      const list = Array.from(incoming);
      const errors: string[] = [];
      const accepted: SelectedFile[] = [];

      const room = maxFiles - current.length;
      if (room <= 0) {
        setError(`You can upload up to ${pluralizeFiles(maxFiles)} at a time.`);
        return;
      }

      for (const file of list) {
        if (accepted.length >= room) {
          errors.push(`Only ${pluralizeFiles(maxFiles)} allowed at a time.`);
          break;
        }
        const typeOk =
          accept.length === 0 ||
          accept.includes(file.type) ||
          // Some browsers report an empty type for uncommon formats; fall
          // back to an extension check here. The server re-validates content.
          accept.some((a) => file.name.toLowerCase().endsWith(a.split("/")[1] ?? ""));
        if (!typeOk) {
          errors.push(`"${file.name}" is not an accepted file type.`);
          continue;
        }
        if (file.size === 0) {
          errors.push(`"${file.name}" is empty.`);
          continue;
        }
        if (file.size > maxBytes) {
          errors.push(`"${file.name}" is ${formatBytes(file.size)} - over the ${maxSizeMb} MB limit.`);
          continue;
        }
        const custom = validate?.(file);
        if (custom) {
          errors.push(custom);
          continue;
        }
        accepted.push({
          id: nextId(),
          file,
          previewUrl:
            previewPrefix && file.type.startsWith(previewPrefix)
              ? URL.createObjectURL(file)
              : undefined,
        });
      }

      setError(errors.length ? errors.join(" ") : null);
      if (accepted.length) {
        commitFiles([...current, ...accepted]);
      }
    },
    [accept, commitFiles, maxBytes, maxFiles, maxSizeMb, previewPrefix, validate],
  );

  const removeFile = useCallback(
    (id: string) => {
      const current = filesRef.current;
      const target = current.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      commitFiles(current.filter((f) => f.id !== id));
    },
    [commitFiles],
  );

  const clearFiles = useCallback(() => {
    filesRef.current.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
    commitFiles([]);
    setError(null);
  }, [commitFiles]);

  const moveFile = useCallback(
    (from: number, to: number) => {
      const current = filesRef.current;
      if (from === to || from < 0 || to < 0 || from >= current.length || to >= current.length) {
        return;
      }
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      commitFiles(next);
    },
    [commitFiles],
  );

  const onDragEnter = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragging(true);
  }, []);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  }, []);

  const onDragLeave = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragging(false);
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      dragDepth.current = 0;
      setIsDragging(false);
      if (event.dataTransfer?.files?.length) {
        addFiles(event.dataTransfer.files);
      }
    },
    [addFiles],
  );

  return useMemo(
    () => ({
      files,
      error,
      isDragging,
      isFull: files.length >= maxFiles,
      addFiles,
      removeFile,
      clearFiles,
      moveFile,
      setError,
      onDragEnter,
      onDragOver,
      onDragLeave,
      onDrop,
    }),
    [
      files,
      error,
      isDragging,
      maxFiles,
      addFiles,
      removeFile,
      clearFiles,
      moveFile,
      onDragEnter,
      onDragOver,
      onDragLeave,
      onDrop,
    ],
  );
}
