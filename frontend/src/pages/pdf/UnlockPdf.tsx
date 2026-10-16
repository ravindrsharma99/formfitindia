import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("unlock-pdf")!;

export function UnlockPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [password, setPassword] = useState("");

  const selectedFile = selection.files[0];

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  async function handleRun() {
    if (!selectedFile) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("password", password);
    await run.run("/api/v1/pdf/unlock", form, { fallbackFilename: "unlocked.pdf" });
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop the protected PDF here"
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

      {selectedFile && (
        <>
          <div className="field-grid" style={{ marginTop: 16, maxWidth: 420 }}>
            <div className="field">
              <label htmlFor="unlock-pw">Current password</label>
              <input
                id="unlock-pw"
                type="password"
                value={password}
                autoComplete="off"
                onChange={(e) => setPassword(e.target.value)}
              />
              <p className="field__help">
                Enter the password you already use to open this PDF. It is never stored.
              </p>
            </div>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Unlocking…" : "🔓 Unlock PDF"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
                setPassword("");
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Unlocking" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="PDF unlocked"
          onDownload={() => run.download("unlocked.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPassword("");
          }}
          downloadLabel="Download unlocked PDF"
        />
      )}
    </ToolLayout>
  );
}
