import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, postForJson } from "../../utils/api";

const TOOL = getToolById("pdf-compare")!;

interface CompareResponse {
  ok: boolean;
  pages_a: number;
  pages_b: number;
  identical: boolean;
  added: unknown;
  removed: unknown;
  changed: unknown;
  summary: string;
  diff: string;
}

/** Render an added/removed/changed value that may be a list, count or string. */
function describePages(value: unknown): string {
  if (Array.isArray(value)) {
    const items = value.map((entry) => String(entry));
    return items.length ? items.join(", ") : "None";
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim() || "None";
  return "None";
}

export function PdfCompare() {
  const first = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const second = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompareResponse | null>(null);

  const fileA = first.files[0];
  const fileB = second.files[0];

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [fileA?.id, fileB?.id]);

  async function handleCompare() {
    if (!fileA || !fileB) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file_a", fileA.file);
      form.append("file_b", fileB.file);
      const res = await postForJson<CompareResponse>("/api/v1/pdf/compare", form);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not compare these PDFs.");
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    first.clearFiles();
    second.clearFiles();
    setResult(null);
    setError(null);
  }

  return (
    <ToolLayout tool={TOOL}>
      <h2 className="sr-only">1. First PDF</h2>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={first.isDragging}
        hasError={Boolean(first.error)}
        label="Drag & drop the first PDF (A)"
        hint="PDF only • up to 25 MB"
        onFiles={first.addFiles}
        onDragEnter={first.onDragEnter}
        onDragOver={first.onDragOver}
        onDragLeave={first.onDragLeave}
        onDrop={first.onDrop}
      />
      {first.error && <StatusMessage tone="error">{first.error}</StatusMessage>}
      <FileList files={first.files} onRemove={(id) => first.removeFile(id)} />

      <h2 className="sr-only">2. Second PDF</h2>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={second.isDragging}
        hasError={Boolean(second.error)}
        label="Drag & drop the second PDF (B)"
        hint="PDF only • up to 25 MB"
        onFiles={second.addFiles}
        onDragEnter={second.onDragEnter}
        onDragOver={second.onDragOver}
        onDragLeave={second.onDragLeave}
        onDrop={second.onDrop}
      />
      {second.error && <StatusMessage tone="error">{second.error}</StatusMessage>}
      <FileList files={second.files} onRemove={(id) => second.removeFile(id)} />

      {fileA && fileB && (
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleCompare}
            disabled={busy}
          >
            {busy ? "Comparing…" : "🔍 Compare PDFs"}
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleClear}>
            Clear
          </button>
        </div>
      )}

      {busy && <StatusMessage tone="info">Comparing both PDFs…</StatusMessage>}
      {error && <StatusMessage tone="error">{error}</StatusMessage>}

      {result && (
        <>
          <StatusMessage tone={result.identical ? "success" : "info"}>
            {result.summary || (result.identical ? "The two PDFs are identical." : "The PDFs differ.")}
          </StatusMessage>

          <div className="stat-row">
            <div className="stat">
              <div className="stat__value">{result.pages_a}</div>
              <div className="stat__label">Pages in A</div>
            </div>
            <div className="stat">
              <div className="stat__value">{result.pages_b}</div>
              <div className="stat__label">Pages in B</div>
            </div>
            <div className="stat">
              <div className="stat__value">{describePages(result.added)}</div>
              <div className="stat__label">Added</div>
            </div>
            <div className="stat">
              <div className="stat__value">{describePages(result.removed)}</div>
              <div className="stat__label">Removed</div>
            </div>
            <div className="stat">
              <div className="stat__value">{describePages(result.changed)}</div>
              <div className="stat__label">Changed</div>
            </div>
          </div>

          {result.diff && (
            <pre className="diff-view" aria-label="Text differences">
              {result.diff}
            </pre>
          )}
        </>
      )}
    </ToolLayout>
  );
}
