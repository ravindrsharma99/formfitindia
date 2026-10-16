import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("protect-pdf")!;

export function ProtectPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(true);
  const [allowModifying, setAllowModifying] = useState(true);

  const selectedFile = selection.files[0];
  const mismatch = password.length > 0 && confirm.length > 0 && password !== confirm;

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  async function handleRun() {
    if (!selectedFile || !password || mismatch) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("password", password);
    if (ownerPassword) form.append("owner_password", ownerPassword);
    form.append("allow_printing", String(allowPrinting));
    form.append("allow_copying", String(allowCopying));
    form.append("allow_modifying", String(allowModifying));
    await run.run("/api/v1/pdf/protect", form, { fallbackFilename: "protected.pdf" });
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

      {selectedFile && (
        <>
          <div className="field-grid" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="protect-pw">Password</label>
              <input
                id="protect-pw"
                type="password"
                value={password}
                autoComplete="new-password"
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="protect-confirm">Confirm password</label>
              <input
                id="protect-confirm"
                type="password"
                value={confirm}
                autoComplete="new-password"
                onChange={(e) => setConfirm(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="protect-owner">Owner password (optional)</label>
              <input
                id="protect-owner"
                type="password"
                value={ownerPassword}
                autoComplete="new-password"
                onChange={(e) => setOwnerPassword(e.target.value)}
              />
            </div>
          </div>

          <fieldset className="field" style={{ marginTop: 12 }}>
            <legend>Permissions</legend>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={allowPrinting}
                onChange={(e) => setAllowPrinting(e.target.checked)}
              />
              Allow printing
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={allowCopying}
                onChange={(e) => setAllowCopying(e.target.checked)}
              />
              Allow copying text
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={allowModifying}
                onChange={(e) => setAllowModifying(e.target.checked)}
              />
              Allow editing
            </label>
          </fieldset>

          {mismatch && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>Passwords do not match.</span>
            </div>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing || !password || mismatch}
            >
              {run.isProcessing ? "Protecting…" : "🔐 Protect PDF"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                selection.clearFiles();
                run.reset();
                setPassword("");
                setConfirm("");
                setOwnerPassword("");
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Protecting" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="PDF protected"
          onDownload={() => run.download("protected.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
            setPassword("");
            setConfirm("");
            setOwnerPassword("");
          }}
          downloadLabel="Download protected PDF"
        />
      )}
    </ToolLayout>
  );
}
