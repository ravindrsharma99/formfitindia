import { useEffect, useMemo, useRef, useState } from "react";

import { MarkupLayer } from "../../components/pdf/MarkupLayer";
import { MarkupInspector, MarkupPalette } from "../../components/pdf/MarkupTools";
import { PdfPageGrid } from "../../components/pdf/PdfPageGrid";
import { PdfPreview } from "../../components/pdf/PdfPreview";
import { formatPageSpec, parsePageSpec } from "../../components/pdf/pageSpec";
import { SignaturePad } from "../../components/pdf/SignaturePad";
import { usePdfThumbnails, type PdfThumbnail } from "../../components/pdf/usePdfThumbnails";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import {
  DEFAULT_STYLE,
  buildPayload,
  styleForTool,
  toolToKind,
  type MarkupMark,
  type MarkupStyle,
  type MarkupTool,
  type PageBox,
} from "../../lib/pdfMarkup";
import { ApiError, downloadBlob, postForFile } from "../../utils/api";
import { cx } from "../../utils/cx";
import { formatBytes } from "../../utils/format";
import "../../styles/pdf-editor.css";
import "../../styles/pdf-markup.css";

const TOOL = getToolById("pdf-editor")!;

/** How tall the working page may be rendered in the editor preview. */
const EDITOR_STAGE_HEIGHT = 760;

type EditorTool = "rotate" | "delete" | "reorder" | "extract";
type EditorMode = "pages" | "markup";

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
      "Use Pages to reorder, rotate, delete or extract pages.",
      "Switch to Markup to add text, images, signatures, shapes, highlights and links by hand.",
      "Every applied change stacks up and can be undone or redone.",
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
 * A manual PDF editor. The **Pages** mode stacks structural edits (rotate,
 * delete, reorder, extract) by posting the browser-held working copy to a
 * stateless endpoint and swapping the result back in. The **Markup** mode keeps
 * a batch of hand-placed marks in the browser, drawn live over the preview, and
 * burns them all in with one `POST /pdf/markup` when the user applies.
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
  const [mode, setMode] = useState<EditorMode>("pages");
  const [degrees, setDegrees] = useState(90);
  const [pages, setPages] = useState("");
  const [order, setOrder] = useState<number[]>([]);
  const [viewPage, setViewPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // ---- markup state ----
  const [marks, setMarks] = useState<MarkupMark[]>([]);
  const [markupTool, setMarkupTool] = useState<MarkupTool>("select");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mkStyle, setMkStyle] = useState<MarkupStyle>(DEFAULT_STYLE);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [pageBoxes, setPageBoxes] = useState<Record<number, PageBox>>({});
  const [signatureOpen, setSignatureOpen] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);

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

  const marksForPage = useMemo(() => marks.filter((mark) => mark.page === viewPage), [marks, viewPage]);
  const selectedMark = useMemo(
    () => marks.find((mark) => mark.id === selectedId) ?? null,
    [marks, selectedId],
  );

  // Start a fresh editor session whenever a different source file is chosen.
  useEffect(() => {
    setApplied([]);
    setUndone([]);
    setPages("");
    setOrder([]);
    setViewPage(1);
    setError(null);
    setMode("pages");
    setMarks([]);
    setSelectedId(null);
    setPendingImage(null);
    setPageBoxes({});
    setMarkupTool("select");
  }, [sourceFile]);

  // A new working copy invalidates the pending order and can shrink the document.
  // Pending markup is dropped too — it belonged to the previous document.
  useEffect(() => {
    setOrder(pageCount > 0 ? Array.from({ length: pageCount }, (_, index) => index + 1) : []);
    setViewPage((current) => (pageCount > 0 ? Math.min(Math.max(1, current), pageCount) : 1));
  }, [pageCount, working]);

  // Undo/redo/reset (or any applied edit) swaps the working copy, so pending
  // marks drawn against the old copy no longer apply.
  useEffect(() => {
    setMarks([]);
    setSelectedId(null);
    setPendingImage(null);
  }, [working]);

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
      // Marks are now part of the document (or the structure changed under them).
      setMarks([]);
      setSelectedId(null);
      setPendingImage(null);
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

  function handleApplyPages() {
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

  // ---- markup handlers ----

  function handlePageInfo(info: { page: number; width: number; height: number } | null) {
    if (!info) return;
    setPageBoxes((prev) => ({ ...prev, [info.page]: { width: info.width, height: info.height } }));
  }

  function createMark(mark: MarkupMark) {
    setMarks((prev) => [...prev, mark]);
    // An attached image is consumed once placed — the next one is a fresh pick.
    if (mark.kind === "image") setPendingImage(null);
  }

  function updateMark(id: string, patch: Partial<MarkupMark>) {
    setMarks((prev) => prev.map((mark) => (mark.id === id ? { ...mark, ...patch } : mark)));
  }

  function deleteMark(id: string) {
    setMarks((prev) => prev.filter((mark) => mark.id !== id));
    setSelectedId((current) => (current === id ? null : current));
  }

  function handleMarkupToolChange(next: MarkupTool) {
    setMarkupTool(next);
    setSelectedId(null);
    setMkStyle((prev) => ({ ...prev, ...styleForTool(next) }));
    if (next === "image" && !pendingImage) imageInputRef.current?.click();
    else if (next === "signature" && !pendingImage) setSignatureOpen(true);
  }

  function requestImage() {
    if (markupTool === "signature") setSignatureOpen(true);
    else imageInputRef.current?.click();
  }

  function handleImageFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => setPendingImage(String(reader.result ?? "") || null);
    reader.onerror = () => setError("That image could not be read.");
    reader.readAsDataURL(file);
  }

  function handleApplyMarkup() {
    const payload = buildPayload(marks, pageBoxes);
    if (payload.items.length === 0) {
      setError("Add at least one mark to the page first.");
      return;
    }
    void applyEdit(
      "/api/v1/pdf/markup",
      { payload: JSON.stringify(payload) },
      `Added ${payload.items.length} mark${payload.items.length === 1 ? "" : "s"}`,
    );
  }

  const activeTool = EDITOR_TOOLS.find((item) => item.id === tool)!;

  /** Why "Apply" is unavailable right now, or null when it can run. */
  const pagesBlocked =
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

  const markupBlocked = marks.length === 0 ? "Add at least one mark to the page first." : null;

  const blocked = mode === "markup" ? markupBlocked : pagesBlocked;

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

  const markupApplyLabel = `Apply ${marks.length} mark${marks.length === 1 ? "" : "s"}`;

  const markupHint =
    markupTool === "select"
      ? "Click a mark to select it — drag to move it, use the corner handles to resize, press Delete to remove it."
      : toolToKind(markupTool) === "image" || markupTool === "signature"
        ? pendingImage
          ? "Click or drag on the page to place it."
          : "Pick an image, then click the page to place it."
        : "Drag on the page to draw. Adjust colour, weight and more on the right.";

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

      {/* Hidden picker for the Add-image tool. */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) handleImageFile(file);
          event.target.value = "";
        }}
      />

      <SignaturePad
        open={signatureOpen}
        onCancel={() => setSignatureOpen(false)}
        onDone={(dataUrl) => {
          setPendingImage(dataUrl);
          setSignatureOpen(false);
          setMarkupTool("signature");
        }}
      />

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
                rotation={mode === "pages" && tool === "rotate" ? degrees : 0}
                maxStageHeight={EDITOR_STAGE_HEIGHT}
                onPageInfo={handlePageInfo}
                overlay={
                  mode === "markup" ? (
                    <MarkupLayer
                      marks={marksForPage}
                      page={viewPage}
                      pageBox={pageBoxes[viewPage] ?? null}
                      tool={markupTool}
                      style={mkStyle}
                      selectedId={selectedId}
                      pendingImage={pendingImage}
                      interactive={!busy}
                      onSelect={setSelectedId}
                      onCreate={createMark}
                      onUpdate={updateMark}
                      onDelete={deleteMark}
                      onRequestImage={requestImage}
                    />
                  ) : undefined
                }
              />
              <p className="field__help" style={{ marginTop: 8 }}>
                {mode === "markup"
                  ? "Click a thumbnail below to switch pages. Your marks stay pending until you apply them."
                  : "Click a thumbnail below to jump to that page. When rotating, the shown page previews the angle."}
              </p>
            </div>

            <div className="pdf-live-editor__controls">
              <div className="mk-mode" role="group" aria-label="Editor mode">
                <button
                  type="button"
                  className={cx("mk-mode__btn", mode === "pages" && "mk-mode__btn--on")}
                  aria-pressed={mode === "pages"}
                  disabled={busy}
                  onClick={() => {
                    setMode("pages");
                    setSelectedId(null);
                  }}
                >
                  📄 Pages
                </button>
                <button
                  type="button"
                  className={cx("mk-mode__btn", mode === "markup" && "mk-mode__btn--on")}
                  aria-pressed={mode === "markup"}
                  disabled={busy}
                  onClick={() => setMode("markup")}
                >
                  ✏️ Markup
                </button>
              </div>

              {mode === "pages" && (
                <>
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
                      onClick={handleApplyPages}
                      disabled={busy || blocked !== null}
                    >
                      {busy ? "Applying…" : applyLabel}
                    </button>
                  </div>
                </>
              )}

              {mode === "markup" && (
                <>
                  <MarkupPalette
                    tool={markupTool}
                    onToolChange={handleMarkupToolChange}
                    disabled={busy}
                  />
                  <p className="field__help">{markupHint}</p>

                  <MarkupInspector
                    selected={selectedMark}
                    style={mkStyle}
                    onStyleChange={(patch) => setMkStyle((prev) => ({ ...prev, ...patch }))}
                    onUpdate={updateMark}
                    onDelete={deleteMark}
                    tool={markupTool}
                    total={marks.length}
                    disabled={busy}
                  />

                  <div className="btn-row" style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={handleApplyMarkup}
                      disabled={busy || blocked !== null}
                    >
                      {busy ? "Applying…" : markupApplyLabel}
                    </button>
                    {marks.length > 0 && (
                      <button
                        type="button"
                        className="btn btn--ghost"
                        onClick={() => {
                          setMarks([]);
                          setSelectedId(null);
                        }}
                        disabled={busy}
                      >
                        Clear marks
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="pdf-editor__grid">
            <div className="pdf-editor__grid-head">
              <h2 className="pdf-editor__grid-title">
                {mode === "markup" ? "Pages" : tool === "reorder" ? "New page order" : "Pages"}
              </h2>
            </div>
            <PdfPageGrid
              pages={gridPages}
              loading={thumbs.loading}
              error={thumbs.error}
              marked={mode === "markup" ? [viewPage] : tool === "reorder" ? [] : marked}
              action={mode !== "markup" && tool === "delete" ? "delete" : "select"}
              onToggle={mode === "markup" ? setViewPage : tool === "reorder" ? undefined : togglePage}
              onMove={mode === "pages" && tool === "reorder" ? movePage : undefined}
              previewRotation={mode === "pages" && tool === "rotate" ? degrees : 0}
              label={mode === "markup" ? "Open a page" : tool === "reorder" ? "Pages in their new order" : "Pages"}
            />
            {!thumbs.error && (
              <p className="page-grid__summary" role="status">
                {mode === "markup"
                  ? marks.length > 0
                    ? `${marks.length} mark${marks.length === 1 ? "" : "s"} pending — ${blocked ?? "ready to apply."}`
                    : "Click a tool and drag on the page to add your first mark."
                  : (blocked ?? summary)}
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
