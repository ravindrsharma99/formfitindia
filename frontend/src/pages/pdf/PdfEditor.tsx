import { useEffect, useMemo, useState } from "react";

import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { PdfPreview } from "../../components/pdf/PdfPreview";
import { formatPageSpec, parsePageSpec } from "../../components/pdf/pageSpec";
import { usePdfThumbnails, type PdfThumbnail } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForFile } from "../../utils/api";
import { cx } from "../../utils/cx";
import { formatBytes } from "../../utils/format";
import "../../styles/pdf-editor.css";

const TOOL = getToolById("pdf-editor")!;

/** How tall the working page may be rendered in the editor preview. */
const EDITOR_STAGE_HEIGHT = 760;

type EditorTool = "rotate" | "delete" | "reorder" | "extract";

/** One applied change: the document it produced, plus a label for the log. */
interface Step {
  file: File;
  label: string;
}

const EDITOR_TOOLS: { id: EditorTool; label: string; icon: string; hint: string }[] = [
  {
    id: "rotate",
    label: "Rotate",
    icon: "🔄",
    hint: "Turn pages by 90°, 180° or 270°. Select pages below, or leave none selected to rotate the whole document.",
  },
  {
    id: "delete",
    label: "Delete pages",
    icon: "🗑️",
    hint: "Remove pages you no longer need. Click a thumbnail below to mark it for deletion.",
  },
  {
    id: "reorder",
    label: "Reorder",
    icon: "🔢",
    hint: "Move pages with the ◀ ▶ buttons until the order below is what you want, then apply it.",
  },
  {
    id: "extract",
    label: "Extract pages",
    icon: "✂️",
    hint: "Keep just the pages you pick and drop the rest. Click the thumbnails you want to keep.",
  },
];

const INFO = [
  {
    title: "How the editor works",
    items: [
      "Open one PDF — it becomes a working copy that lives only in your browser.",
      "Pick a tool, mark the pages, then apply the change.",
      "Changes stack up and every one can be undone or redone.",
      "Download the finished document whenever you are ready.",
    ],
  },
  {
    title: "Privacy",
    items: [
      "No sign-up required.",
      "The working copy is never stored on the server.",
      "Each change is a single pass in memory, then discarded.",
    ],
  },
];

/**
 * A manual, page-by-page PDF editor. Every action is applied to a browser-held
 * working copy by calling one of the stateless PDF endpoints and swapping the
 * returned file back in as the new working copy, so changes stack up (with undo
 * and redo) and nothing is ever persisted server-side.
 *
 * The stack of applied steps *is* the source of truth for the working document:
 * it is either the chosen file or the file produced by the last applied step,
 * which keeps the undo history and the change log impossible to desync.
 */
export function PdfEditor() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const sourceFile = selection.files[0]?.file ?? null;

  const [applied, setApplied] = useState<Step[]>([]);
  const [undone, setUndone] = useState<Step[]>([]);
  const [tool, setTool] = useState<EditorTool>("rotate");
  const [degrees, setDegrees] = useState(90);
  const [pages, setPages] = useState("");
  const [order, setOrder] = useState<number[]>([]);
  const [viewPage, setViewPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const working = applied.length > 0 ? applied[applied.length - 1].file : sourceFile;

  const thumbs = usePdfThumbnails(working);
  const pageCount = thumbs.pageCount;

  const marked = useMemo(
    () => parsePageSpec(pages, pageCount > 0 ? pageCount : undefined),
    [pages, pageCount],
  );
  const outOfRange = useMemo(
    () => (pageCount > 0 ? parsePageSpec(pages).filter((page) => page > pageCount) : []),
    [pages, pageCount],
  );
  const spec = formatPageSpec(marked);

  const byPage = useMemo(
    () => new Map(thumbs.pages.map((page) => [page.page, page])),
    [thumbs.pages],
  );
  const orderChanged = useMemo(
    () => order.length > 0 && order.some((page, index) => page !== index + 1),
    [order],
  );
  /** In reorder mode the grid is drawn in the pending order, not document order. */
  const gridPages = useMemo(() => {
    if (tool !== "reorder" || order.length !== thumbs.pages.length) return thumbs.pages;
    return order
      .map((page) => byPage.get(page))
      .filter((page): page is PdfThumbnail => Boolean(page));
  }, [tool, order, thumbs.pages, byPage]);

  // Start a fresh editor session whenever a different source file is chosen.
  useEffect(() => {
    setApplied([]);
    setUndone([]);
    setPages("");
    setOrder([]);
    setViewPage(1);
    setError(null);
  }, [sourceFile]);

  // A new working copy invalidates the pending order and can shrink the document.
  useEffect(() => {
    setOrder(pageCount > 0 ? Array.from({ length: pageCount }, (_, index) => index + 1) : []);
    setViewPage((current) => (pageCount > 0 ? Math.min(Math.max(1, current), pageCount) : 1));
  }, [pageCount, working]);

  async function applyEdit(path: string, fields: Record<string, string>, label: string) {
    if (!working || busy) return;
    setBusy(true);
    setProgress(0);
    setError(null);

    const form = new FormData();
    form.append("file", working);
    for (const [key, value] of Object.entries(fields)) form.append(key, value);

    try {
      const result = await postForFile(path, form, {
        fallbackFilename: "edited.pdf",
        onProgress: setProgress,
      });
      const next = new File([result.blob], result.filename || "edited.pdf", {
        type: "application/pdf",
      });
      setApplied((prev) => [...prev, { file: next, label }]);
      setUndone([]);
      // The next change renumbers pages, so the old selection no longer applies.
      setPages("");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not apply that change. Please try again.",
      );
    } finally {
      setBusy(false);
      setProgress(0);
    }
  }

  function undo() {
    if (busy || applied.length === 0) return;
    setApplied(applied.slice(0, -1));
    setUndone([applied[applied.length - 1], ...undone]);
    setError(null);
  }

  function redo() {
    if (busy || undone.length === 0) return;
    setUndone(undone.slice(1));
    setApplied([...applied, undone[0]]);
    setError(null);
  }

  function resetDocument() {
    if (busy || applied.length === 0) return;
    setApplied([]);
    setUndone([]);
    setPages("");
    setOrder([]);
    setViewPage(1);
    setError(null);
  }

  function togglePage(page: number) {
    const next = new Set(marked);
    if (next.has(page)) next.delete(page);
    else next.add(page);
    setPages(formatPageSpec(Array.from(next)));
    setViewPage(page);
  }

  function movePage(page: number, direction: -1 | 1) {
    setOrder((prev) => {
      const index = prev.indexOf(page);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function handleApply() {
    if (tool === "rotate") {
      void applyEdit(
        "/api/v1/pdf/rotate",
        { degrees: String(degrees), pages: spec },
        spec ? `Rotated pages ${spec} by ${degrees}°` : `Rotated every page by ${degrees}°`,
      );
    } else if (tool === "delete") {
      void applyEdit("/api/v1/pdf/delete-pages", { pages: spec }, `Deleted pages ${spec}`);
    } else if (tool === "extract") {
      void applyEdit("/api/v1/pdf/extract", { pages: spec }, `Kept only pages ${spec}`);
    } else {
      void applyEdit("/api/v1/pdf/reorder", { order: order.join(",") }, "Reordered pages");
    }
  }

  const activeTool = EDITOR_TOOLS.find((item) => item.id === tool)!;

  /** Why "Apply" is unavailable right now, or null when it can run. */
  const blocked =
    pageCount === 0
      ? "Waiting for the document to load…"
      : outOfRange.length > 0
        ? `Page ${outOfRange.join(", ")} is beyond this ${pageCount}-page document.`
        : tool === "delete" && marked.length === 0
          ? "Click thumbnails below to mark the pages you want to delete."
          : tool === "delete" && marked.length >= pageCount
            ? "A PDF has to keep at least one page."
            : tool === "extract" && marked.length === 0
              ? "Click thumbnails below to choose the pages to keep."
              : tool === "reorder" && !orderChanged
                ? "Move some pages with ◀ ▶ below to change the order first."
                : null;

  const pagesHelp: Record<EditorTool, string> = {
    rotate: "Leave blank to rotate every page. You can also type a list, e.g. 1,3,5-7.",
    delete: "You can also type the pages, e.g. 1,3,5-7.",
    extract: "The result keeps only these pages — everything else is discarded.",
    reorder: "",
  };

  const summary =
    pageCount === 0
      ? ""
      : tool === "rotate"
        ? marked.length === 0
          ? `No pages selected — all ${pageCount} pages will be rotated by ${degrees}°.`
          : `${marked.length} of ${pageCount} pages will be rotated by ${degrees}°.`
        : tool === "delete"
          ? `${marked.length} of ${pageCount} pages marked for removal.`
          : tool === "extract"
            ? `${marked.length} of ${pageCount} pages will be kept.`
            : orderChanged
              ? "The order below is what will be saved."
              : "Pages are still in their original order.";

  const applyLabel =
    tool === "rotate"
      ? spec
        ? `Rotate ${marked.length} page${marked.length === 1 ? "" : "s"}`
        : "Rotate all pages"
      : tool === "delete"
        ? `Delete ${marked.length} page${marked.length === 1 ? "" : "s"}`
        : tool === "extract"
          ? `Keep ${marked.length} page${marked.length === 1 ? "" : "s"}`
          : "Apply new order";

  const downloadName =
    applied.length === 0
      ? (sourceFile?.name ?? "document.pdf")
      : `${(sourceFile?.name ?? "document").replace(/\.pdf$/i, "")}-edited.pdf`;

  return (
    <ToolLayout tool={TOOL} info={INFO}>
      {!working && (
        <>
          <DropZone
            accept="application/pdf,.pdf"
            multiple={false}
            isDragging={selection.isDragging}
            hasError={Boolean(selection.error)}
            label="Drag & drop a PDF to open it in the editor"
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
        </>
      )}

      {working && (
        <>
          <div className="pdf-editor__bar">
            <div className="pdf-editor__file">
              <span className="pdf-editor__name" title={sourceFile?.name}>
                📄 {sourceFile?.name}
              </span>
              <span className="pdf-editor__meta">
                {pageCount > 0 ? `${pageCount} page${pageCount === 1 ? "" : "s"} · ` : ""}
                {formatBytes(working.size)}
                {applied.length > 0
                  ? ` · ${applied.length} change${applied.length === 1 ? "" : "s"} applied`
                  : ""}
              </span>
            </div>
            <div className="pdf-editor__actions">
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={undo}
                disabled={busy || applied.length === 0}
              >
                ↶ Undo
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={redo}
                disabled={busy || undone.length === 0}
              >
                ↷ Redo
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={resetDocument}
                disabled={busy || applied.length === 0}
              >
                Reset
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={selection.clearFiles}
                disabled={busy}
              >
                Change file
              </button>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={() => downloadBlob(working, downloadName)}
                disabled={busy}
              >
                ⬇ Download
              </button>
            </div>
          </div>

          <div className="pdf-live-editor">
            <div className="pdf-live-editor__preview">
              <PdfPreview
                file={working}
                page={viewPage}
                rotation={tool === "rotate" ? degrees : 0}
                maxStageHeight={EDITOR_STAGE_HEIGHT}
              />
              <p className="field__help" style={{ marginTop: 8 }}>
                Click a thumbnail below to jump to that page. When rotating, the shown page
                previews the angle.
              </p>
            </div>

            <div className="pdf-live-editor__controls">
              <div className="pdf-editor__tools" role="group" aria-label="Choose an editing tool">
                {EDITOR_TOOLS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={cx(
                      "pdf-editor__tool",
                      tool === item.id && "pdf-editor__tool--active",
                    )}
                    aria-pressed={tool === item.id}
                    onClick={() => setTool(item.id)}
                    disabled={busy}
                  >
                    <span aria-hidden="true">{item.icon}</span> {item.label}
                  </button>
                ))}
              </div>
              <p className="field__help">{activeTool.hint}</p>

              <div className="field-grid field-grid--2">
                {tool === "rotate" && (
                  <div className="field">
                    <label htmlFor="pe-angle">Angle</label>
                    <select
                      id="pe-angle"
                      value={degrees}
                      onChange={(event) => setDegrees(Number(event.target.value))}
                      disabled={busy}
                    >
                      <option value={90}>90° clockwise</option>
                      <option value={180}>180°</option>
                      <option value={270}>270° clockwise</option>
                    </select>
                  </div>
                )}

                {tool !== "reorder" && (
                  <div className="field">
                    <label htmlFor="pe-pages">
                      {tool === "delete"
                        ? "Pages to delete"
                        : tool === "extract"
                          ? "Pages to keep"
                          : "Pages to rotate"}
                    </label>
                    <input
                      id="pe-pages"
                      type="text"
                      inputMode="numeric"
                      placeholder="e.g. 1,3,5-7"
                      value={pages}
                      onChange={(event) => setPages(event.target.value)}
                      disabled={busy}
                    />
                    <span className="field__help">{pagesHelp[tool]}</span>
                    <div className="pdf-editor__quick">
                      <button
                        type="button"
                        className="pdf-editor__quick-btn"
                        onClick={() =>
                          setPages(
                            formatPageSpec(
                              Array.from({ length: pageCount }, (_, index) => index + 1),
                            ),
                          )
                        }
                        disabled={busy || pageCount === 0}
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        className="pdf-editor__quick-btn"
                        onClick={() => setPages("")}
                        disabled={busy || pages === ""}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {tool === "reorder" && orderChanged && (
                <div className="pdf-editor__quick">
                  <button
                    type="button"
                    className="pdf-editor__quick-btn"
                    onClick={() =>
                      setOrder(Array.from({ length: pageCount }, (_, index) => index + 1))
                    }
                    disabled={busy}
                  >
                    Undo order changes
                  </button>
                  <button
                    type="button"
                    className="pdf-editor__quick-btn"
                    onClick={() => setOrder([...order].reverse())}
                    disabled={busy}
                  >
                    Reverse order
                  </button>
                </div>
              )}

              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleApply}
                  disabled={busy || blocked !== null}
                >
                  {busy ? "Applying…" : applyLabel}
                </button>
              </div>
            </div>
          </div>

          <div className="pdf-editor__grid">
            <div className="pdf-editor__grid-head">
              <h2 className="pdf-editor__grid-title">
                {tool === "reorder" ? "New page order" : "Pages"}
              </h2>
            </div>
            <PdfPageGrid
              pages={gridPages}
              loading={thumbs.loading}
              error={thumbs.error}
              marked={tool === "reorder" ? [] : marked}
              action={tool === "delete" ? "delete" : "select"}
              onToggle={tool === "reorder" ? undefined : togglePage}
              onMove={tool === "reorder" ? movePage : undefined}
              previewRotation={tool === "rotate" ? degrees : 0}
              label={tool === "reorder" ? "Pages in their new order" : "Pages"}
            />
            {!thumbs.error && (
              <p className="page-grid__summary" role="status">
                {blocked ?? summary}
              </p>
            )}
          </div>

          {applied.length > 0 && (
            <ol className="pdf-editor__log" aria-label="Changes applied">
              {applied.map((step, index) => (
                <li key={`${step.label}-${index}`}>{step.label}</li>
              ))}
            </ol>
          )}

          {busy && <ProgressBar value={progress} label="Applying change" />}

          {error && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{error}</span>
            </div>
          )}
        </>
      )}
    </ToolLayout>
  );
}
