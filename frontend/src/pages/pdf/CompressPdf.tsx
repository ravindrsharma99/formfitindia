import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { formatBytes, percentChange } from "../../utils/format";

const TOOL = getToolById("compress-pdf")!;

export function CompressPdf() {
  const selection = useFileSelection({
    accept: ACCEPTED_PDF_TYPES,
    maxFiles: 1,
  });
  const run = useToolRun();
  const [level, setLevel] = useState("medium");
  const [stats, setStats] = useState<{ before: number; after: number } | null>(null);

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    setStats(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  async function handleCompress() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("level", level);

    const before = selectedFile.file.size;
    const result = await run.run("/api/v1/pdf/compress", form, {
      fallbackFilename: "compressed.pdf",
    });
    if (result) setStats({ before, after: result.size });
  }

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
      {selection.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{selection.error}</span>
        </div>
      )}
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      {selection.files[0] && (
        <>
          <div className="field-grid" style={{ marginTop: 16, maxWidth: 420 }}>
            <div className="field">
              <label htmlFor="compress-level">Compression level</label>
              <select id="compress-level" value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="low">Low — fastest, safest</option>
                <option value="medium">Medium — balanced</option>
                <option value="high">High — smallest size</option>
              </select>
            </div>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleCompress}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Compressing…" : "🗜️ Compress PDF"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Compressing" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="PDF compressed"
          stats={[
            { label: "Before", value: formatBytes(stats?.before ?? 0) },
            { label: "After", value: formatBytes(run.result.size) },
            {
              label: "Change",
              value: stats ? percentChange(stats.before, stats.after) : "—",
            },
            { label: "Level", value: level },
          ]}
          onDownload={() => run.download("compressed.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setStats(null);
          }}
          downloadLabel="Download compressed PDF"
        />
      )}
    </ToolLayout>
  );
}
