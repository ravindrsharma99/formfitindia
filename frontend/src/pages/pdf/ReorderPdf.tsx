import { useEffect, useMemo, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import type { PdfThumbnail } from "../../components/pdf/usePdfThumbnails";
import { usePdfThumbnails } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { postForJson } from "../../utils/api";

const TOOL = getToolById("reorder-pdf")!;

interface PdfInfoResponse {
  ok: boolean;
  meta: { page_count: number };
}

export function ReorderPdf() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();
  const [order, setOrder] = useState<number[]>([]);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);

  const selectedFile = selection.files[0];
  const thumbs = usePdfThumbnails(selectedFile?.file ?? null);

  // Look thumbnails up by their original (1-based) page number so the grid can
  // render them in whatever order the user has arranged.
  const thumbByPage = useMemo(
    () => new Map(thumbs.pages.map((page) => [page.page, page])),
    [thumbs.pages],
  );
  const orderedPages = useMemo<PdfThumbnail[]>(
    () =>
      order.map(
        (pageNo) =>
          thumbByPage.get(pageNo) ?? { page: pageNo, width: 0, height: 0, dataUrl: "" },
      ),
    [order, thumbByPage],
  );

  useEffect(() => {
    run.reset();
    setOrder([]);
    setInfoError(null);
    if (!selectedFile) return;

    let active = true;
    setLoadingInfo(true);
    const form = new FormData();
    form.append("file", selectedFile.file);
    postForJson<PdfInfoResponse>("/api/v1/pdf/info", form)
      .then((res) => {
        if (!active) return;
        setOrder(Array.from({ length: res.meta.page_count }, (_, i) => i + 1));
      })
      .catch((err) => {
        if (!active) return;
        setInfoError(err instanceof Error ? err.message : "Could not read the PDF.");
      })
      .finally(() => {
        if (active) setLoadingInfo(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  function move(index: number, delta: -1 | 1) {
    setOrder((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function handleMove(page: number, direction: -1 | 1) {
    const index = order.indexOf(page);
    if (index === -1) return;
    move(index, direction);
  }

  async function handleReorder() {
    if (!selectedFile || order.length === 0) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("order", order.join(","));
    await run.run("/api/v1/pdf/reorder", form, { fallbackFilename: "reordered.pdf" });
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a PDF here"
        hint="PDF • up to 25 MB"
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
          {loadingInfo && <p className="field__help">Reading page count…</p>}
          {infoError && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{infoError}</span>
            </div>
          )}

          {order.length > 0 && (
            <>
              <p className="field__help" style={{ marginTop: 12 }}>
                Use ◀ ▶ to arrange pages — the grid order is the new order.{" "}
                {order.length} pages.
              </p>

              <PdfPageGrid
                pages={orderedPages}
                loading={thumbs.loading}
                error={thumbs.error}
                onMove={handleMove}
                label="Pages to reorder"
              />

              {/* Text fallback so reordering still works if thumbnails fail. */}
              {thumbs.error && (
                <ul className="file-list">
                  {order.map((pageNo, index) => (
                    <li className="file-item" key={`${pageNo}-${index}`}>
                      <span
                        className="file-item__thumb"
                        style={{ display: "grid", placeItems: "center" }}
                      >
                        {index + 1}
                      </span>
                      <div className="file-item__body">
                        <div className="file-item__name">Page {pageNo}</div>
                      </div>
                      <div className="file-item__actions">
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Move page ${pageNo} up`}
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Move page ${pageNo} down`}
                          disabled={index === order.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          ↓
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleReorder}
              disabled={run.isProcessing || order.length === 0}
            >
              {run.isProcessing ? "Saving…" : "📑 Apply new order"}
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

      {run.isProcessing && <ProgressBar value={run.progress} label="Reordering" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Pages reordered"
          stats={[
            { label: "Pages", value: String(order.length) },
            { label: "Size", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
            { label: "Saved", value: "✓" },
          ]}
          onDownload={() => run.download("reordered.pdf")}
          onReset={() => {
            selection.clearFiles();
            run.reset();
          }}
          downloadLabel="Download PDF"
        />
      )}
    </ToolLayout>
  );
}
