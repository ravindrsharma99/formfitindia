import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_IMAGE_TYPES, ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";

const TOOL = getToolById("sign-pdf")!;

export function SignPdf() {
  const pdfSelection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const sigSelection = useFileSelection({
    accept: ACCEPTED_IMAGE_TYPES,
    previewPrefix: "image/",
    maxFiles: 1,
  });
  const run = useToolRun();

  const [page, setPage] = useState(1);
  const [width, setWidth] = useState(160);
  const [x, setX] = useState("");
  const [y, setY] = useState("");

  const pdfFile = pdfSelection.files[0];
  const sigFile = sigSelection.files[0];

  useEffect(() => {
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfFile?.id, sigFile?.id]);

  async function handleRun() {
    if (!pdfFile || !sigFile) return;
    const form = new FormData();
    form.append("file", pdfFile.file);
    form.append("signature", sigFile.file);
    form.append("page", String(page));
    if (width > 0) form.append("width", String(width));
    if (x.trim()) form.append("x", x.trim());
    if (y.trim()) form.append("y", y.trim());
    await run.run("/api/v1/pdf/sign", form, { fallbackFilename: "signed.pdf" });
  }

  return (
    <ToolLayout tool={TOOL}>
      <h2 className="sr-only">1. Choose the PDF to sign</h2>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={pdfSelection.isDragging}
        hasError={Boolean(pdfSelection.error)}
        label="Drag & drop the PDF to sign"
        hint="PDF only • up to 25 MB"
        onFiles={pdfSelection.addFiles}
        onDragEnter={pdfSelection.onDragEnter}
        onDragOver={pdfSelection.onDragOver}
        onDragLeave={pdfSelection.onDragLeave}
        onDrop={pdfSelection.onDrop}
      />
      <FileList files={pdfSelection.files} onRemove={(id) => pdfSelection.removeFile(id)} />

      <h2 className="sr-only">2. Add your signature image</h2>
      <DropZone
        accept={ACCEPTED_IMAGE_TYPES.join(",")}
        multiple={false}
        isDragging={sigSelection.isDragging}
        hasError={Boolean(sigSelection.error)}
        label="Drag & drop your signature image (PNG with transparency works best)"
        hint="JPG or PNG • up to 25 MB"
        onFiles={sigSelection.addFiles}
        onDragEnter={sigSelection.onDragEnter}
        onDragOver={sigSelection.onDragOver}
        onDragLeave={sigSelection.onDragLeave}
        onDrop={sigSelection.onDrop}
      />
      <FileList files={sigSelection.files} onRemove={(id) => sigSelection.removeFile(id)} />

      {pdfFile && sigFile && (
        <>
          <div className="field-grid" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="sign-page">Page number</label>
              <input
                id="sign-page"
                type="number"
                min={1}
                value={page}
                onChange={(e) => setPage(Math.max(1, Number(e.target.value)))}
              />
            </div>
            <div className="field">
              <label htmlFor="sign-width">Signature width (points)</label>
              <input
                id="sign-width"
                type="number"
                min={40}
                max={600}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
              />
              <p className="field__help">1 point ≈ 1/72 inch. 160 pt ≈ 5.6 cm.</p>
            </div>
            <div className="field">
              <label htmlFor="sign-x">Left position (optional)</label>
              <input
                id="sign-x"
                type="number"
                placeholder="auto"
                value={x}
                onChange={(e) => setX(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="sign-y">Top position (optional)</label>
              <input
                id="sign-y"
                type="number"
                placeholder="auto"
                value={y}
                onChange={(e) => setY(e.target.value)}
              />
              <p className="field__help">Leave blank to place it bottom-right.</p>
            </div>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRun}
              disabled={run.isProcessing}
            >
              {run.isProcessing ? "Signing…" : "✍️ Sign PDF"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                pdfSelection.clearFiles();
                sigSelection.clearFiles();
                run.reset();
              }}
            >
              Clear
            </button>
          </div>
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Signing" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="PDF signed"
          onDownload={() => run.download("signed.pdf")}
          onReset={() => {
            pdfSelection.clearFiles();
            sigSelection.clearFiles();
            run.reset();
          }}
          downloadLabel="Download signed PDF"
        />
      )}
    </ToolLayout>
  );
}
