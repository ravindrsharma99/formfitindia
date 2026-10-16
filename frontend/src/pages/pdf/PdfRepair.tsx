import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { API_BASE_URL, ApiError, downloadBlob } from "../../utils/api";
import { formatBytes } from "../../utils/format";

const TOOL = getToolById("pdf-repair")!;

interface RepairResult {
  blob: Blob;
  filename: string;
  originalSize: number | null;
  resultSize: number | null;
}

function toSize(value: string | null): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Repair is a multipart upload that also returns size information in response
 * headers, so it is posted directly rather than via the shared download helper.
 */
async function repairPdf(file: File): Promise<RepairResult> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(`${API_BASE_URL}/api/v1/pdf/repair`, {
    method: "POST",
    body: form,
  });
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    let code = "http_error";
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      if (body.error?.message) {
        message = body.error.message;
        code = body.error.code ?? code;
      }
    } catch {
      // Non-JSON error body; keep the default message.
    }
    throw new ApiError(message, code, response.status);
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return {
    blob: await response.blob(),
    filename: match?.[1]?.trim() || "repaired.pdf",
    originalSize: toSize(response.headers.get("X-Original-Size")),
    resultSize: toSize(response.headers.get("X-Result-Size")),
  };
}

export function PdfRepair() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RepairResult | null>(null);

  const selectedFile = selection.files[0];

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [selectedFile?.id]);

  async function handleRun() {
    if (!selectedFile) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await repairPdf(selectedFile.file));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not repair this PDF.");
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    selection.clearFiles();
    setResult(null);
    setError(null);
  }

  const original = result?.originalSize ?? null;
  const repaired = result?.resultSize ?? result?.blob.size ?? null;
  const saved =
    original != null && repaired != null && original > 0
      ? Math.max(0, Math.round(((original - repaired) / original) * 100))
      : null;

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a PDF here"
        hint="PDF only • up to 25 MB"
        onFiles={selection.addFiles}
        onDragEnter={selection.onDragEnter}
        onDragOver={selection.onDragOver}
        onDragLeave={selection.onDragLeave}
        onDrop={selection.onDrop}
      />
      {selection.error && <StatusMessage tone="error">{selection.error}</StatusMessage>}
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      {selectedFile && (
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleRun}
            disabled={busy}
          >
            {busy ? "Repairing…" : "🛠️ Repair PDF"}
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleClear}>
            Clear
          </button>
        </div>
      )}

      {busy && <StatusMessage tone="info">Rebuilding the PDF…</StatusMessage>}
      {error && <StatusMessage tone="error">{error}</StatusMessage>}

      {result && (
        <ResultPanel
          title="PDF repaired"
          stats={[
            {
              label: "Original size",
              value: original != null ? formatBytes(original) : "—",
            },
            {
              label: "Repaired size",
              value: repaired != null ? formatBytes(repaired) : "—",
            },
            { label: "Saved", value: saved != null ? `${saved}%` : "—" },
          ]}
          onDownload={() => downloadBlob(result.blob, result.filename)}
          onReset={handleClear}
          downloadLabel="Download repaired PDF"
        />
      )}
    </ToolLayout>
  );
}
