import { useEffect, useRef, useState } from "react";

import { AdSlot } from "../../components/common/AdSlot";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useSeo } from "../../hooks/useSeo";
import { ApiError, apiJson, downloadBlob, fetchBlob, postForJson } from "../../utils/api";
import { formatBytes } from "../../utils/format";

interface QueueableTool {
  id: string;
  name: string;
  accepts: string;
}

interface JobStatus {
  id: string;
  tool_id: string;
  status: "queued" | "processing" | "done" | "error";
  progress: number;
  result_filename: string | null;
  result_size: number | null;
  error_message: string | null;
  created_at: string;
  expires_at: string | null;
}

export function BackgroundJobs() {
  useSeo({
    title: "Background jobs",
    description:
      "Queue large image and PDF jobs and download the result when they finish.",
    canonicalPath: "/jobs",
  });

  const selection = useFileSelection({
    accept: ["application/pdf", "image/*"],
    maxFiles: 20,
  });
  const [tools, setTools] = useState<QueueableTool[]>([]);
  const [toolId, setToolId] = useState("");
  const [params, setParams] = useState("{}");
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    apiJson<QueueableTool[]>("/api/v1/jobs/tools")
      .then((list) => {
        setTools(list);
        setToolId((current) => current || list[0]?.id || "");
      })
      .catch(() => setError("Could not load the list of queueable tools."));
  }, []);

  // Poll while a job is queued or processing.
  useEffect(() => {
    if (!job || job.status === "done" || job.status === "error") {
      return;
    }
    pollRef.current = window.setTimeout(async () => {
      try {
        const next = await apiJson<JobStatus>(`/api/v1/jobs/${job.id}`);
        setJob(next);
      } catch {
        /* keep polling on transient errors */
      }
    }, 1200);
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current);
    };
  }, [job]);

  async function handleEnqueue() {
    if (!toolId || selection.files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      JSON.parse(params || "{}"); // validate early for a clear message
    } catch {
      setError("Parameters must be valid JSON (leave as {} when unsure).");
      setBusy(false);
      return;
    }
    try {
      const form = new FormData();
      form.append("tool_id", toolId);
      form.append("params", params || "{}");
      for (const item of selection.files) {
        form.append("files", item.file, item.file.name);
      }
      const created = await postForJson<JobStatus>("/api/v1/jobs", form);
      setJob(created);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not queue the job.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload() {
    if (!job) return;
    try {
      const { blob, filename } = await fetchBlob(`/api/v1/jobs/${job.id}/result`);
      downloadBlob(blob, job.result_filename ?? filename);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Download failed.");
    }
  }

  const selectedTool = tools.find((t) => t.id === toolId);

  return (
    <div className="page container">
      <h1>Background jobs</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        Queue larger operations so they run in the background. You can keep browsing and
        come back to download the result.
      </p>

      <AdSlot slot="jobs-top" />

      <div className="field-grid" style={{ maxWidth: 520 }}>
        <div className="field">
          <label htmlFor="job-tool">Operation</label>
          <select id="job-tool" value={toolId} onChange={(e) => setToolId(e.target.value)}>
            {tools.map((tool) => (
              <option key={tool.id} value={tool.id}>
                {tool.name} — {tool.accepts}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="job-params">Parameters (JSON)</label>
          <input
            id="job-params"
            type="text"
            value={params}
            onChange={(e) => setParams(e.target.value)}
          />
          <p className="field__help">
            {selectedTool?.id === "compress-pdf"
              ? 'e.g. {"level": "high"}'
              : selectedTool?.id === "compress-image"
                ? 'e.g. {"target_kb": 100}'
                : 'leave as {}'}
          </p>
        </div>
      </div>

      <DropZone
        accept="application/pdf,image/*"
        multiple
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop your files here"
        hint="PDF or images • up to 20 files, 25 MB each"
        onFiles={selection.addFiles}
        onDragEnter={selection.onDragEnter}
        onDragOver={selection.onDragOver}
        onDragLeave={selection.onDragLeave}
        onDrop={selection.onDrop}
      />
      {selection.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{selection.error}</span>
        </div>
      )}
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleEnqueue}
          disabled={busy || !toolId || selection.files.length === 0}
        >
          {busy ? "Queueing…" : "🚀 Queue job"}
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={() => {
            selection.clearFiles();
            setJob(null);
            setError(null);
          }}
        >
          Clear
        </button>
      </div>

      {error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {job && (
        <div className="result-card" style={{ marginTop: 20 }} role="region" aria-label="Job status">
          <div className="result-card__body">
            <div
              className={`status ${job.status === "error" ? "status--error" : "status--success"}`}
              role="status"
            >
              <span aria-hidden="true">
                {job.status === "error" ? "⚠️" : job.status === "done" ? "✅" : "⏳"}
              </span>
              <span>
                Job {job.id.slice(0, 8)} — {job.status}
              </span>
            </div>

            {job.status === "error" && job.error_message && (
              <p style={{ color: "var(--color-danger)" }}>{job.error_message}</p>
            )}

            {job.status === "done" && (
              <>
                <div className="result-card__stats">
                  <div className="stat">
                    <div className="stat__value">{job.result_filename}</div>
                    <div className="stat__label">File</div>
                  </div>
                  {job.result_size != null && (
                    <div className="stat">
                      <div className="stat__value">{formatBytes(job.result_size)}</div>
                      <div className="stat__label">Size</div>
                    </div>
                  )}
                </div>
                <div className="btn-row">
                  <button type="button" className="btn btn--primary" onClick={handleDownload}>
                    Download result
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => {
                      selection.clearFiles();
                      setJob(null);
                    }}
                  >
                    Start another
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <AdSlot variant="rectangle" slot="jobs-bottom" />
    </div>
  );
}
