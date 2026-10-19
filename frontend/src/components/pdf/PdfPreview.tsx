import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, SyntheticEvent } from "react";

import { API_BASE_URL } from "../../utils/api";
import { cx } from "../../utils/cx";
import "../../styles/pdf-preview.css";

export interface PdfPageSize {
  width: number;
  height: number;
}

export interface PdfPreviewProps {
  file: File | null;
  /** 1-based page to render. Also seeds the internal page navigator. */
  page?: number;
  /** Called with the document's total page count once known. */
  onPageCount?: (count: number) => void;
  className?: string;
  /** Receives the rendered page's natural pixel size once loaded. */
  onPageSize?: (size: PdfPageSize) => void;
  /**
   * Receives the object URL of the rendered page image (or null when cleared).
   * Useful for wrapping the preview in an interactive overlay such as the
   * shared `ImageCropper`.
   */
  onImageUrl?: (url: string | null) => void;
  /**
   * Receives the rendered page's size in PDF points (as the reader sees it) plus
   * the 1-based page number — or null when the preview is cleared. This is what
   * lets an overlay convert screen pixels into exact PDF coordinates.
   */
  onPageInfo?: (info: { page: number; width: number; height: number } | null) => void;
  /** Rendered on top of the page image, inside the same box (for live overlays). */
  overlay?: ReactNode;
  /** CSS transform applied to the page image (e.g. rotate) — overlay is NOT transformed. */
  rotation?: number;
  /** Rendering resolution for the preview image. */
  dpi?: number;
  /**
   * Tallest the fitted page may be, in CSS pixels. The editor raises this so a
   * working document can be inspected at a larger size; the page is still
   * scaled down to fit the available width, so narrow screens are unaffected.
   */
  maxStageHeight?: number;
}

interface ApiErrorShape {
  error?: { code?: string; message?: string };
}

const PREVIEW_PATH = "/api/v1/pdf/preview";
const DEFAULT_DPI = 110;
const FALLBACK_WIDTH = 640;
const DEFAULT_MAX_STAGE_HEIGHT = 560;

/** Round any angle to the nearest quarter turn (0-3). */
function quarterTurns(degrees: number): number {
  return ((Math.round(degrees / 90) % 4) + 4) % 4;
}

async function readPreviewError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as ApiErrorShape;
    if (body?.error?.message) return body.error.message;
  } catch {
    /* Non-JSON error body; fall through to the generic message. */
  }
  return `Could not render this page (error ${response.status}).`;
}

/**
 * A live single-page PDF preview. Uploads the file to `/api/v1/pdf/preview`,
 * shows the rendered PNG and supports page navigation. The rendered image can
 * be rotated while a child overlay sits untransformed on top, which lets the
 * visual PDF tools draw live overlays (crop boxes, watermarks, stamps).
 */
export function PdfPreview({
  file,
  page = 1,
  onPageCount,
  className,
  onPageSize,
  onImageUrl,
  onPageInfo,
  overlay,
  rotation = 0,
  dpi = DEFAULT_DPI,
  maxStageHeight = DEFAULT_MAX_STAGE_HEIGHT,
}: PdfPreviewProps) {
  const [currentPage, setCurrentPage] = useState(page);
  const [totalPages, setTotalPages] = useState(0);
  const [src, setSrc] = useState<string | null>(null);
  const [natural, setNatural] = useState<PdfPageSize | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const onPageCountRef = useRef(onPageCount);
  const onPageSizeRef = useRef(onPageSize);
  const onImageUrlRef = useRef(onImageUrl);
  const onPageInfoRef = useRef(onPageInfo);

  // Keep the latest callbacks without re-triggering the render request.
  useEffect(() => {
    onPageCountRef.current = onPageCount;
    onPageSizeRef.current = onPageSize;
    onImageUrlRef.current = onImageUrl;
    onPageInfoRef.current = onPageInfo;
  });

  const releaseUrl = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  // Follow the parent-controlled page, and start from it for a new document.
  useEffect(() => {
    setCurrentPage(page);
  }, [page, file]);

  // Reset per-document state when a new file is chosen.
  useEffect(() => {
    setNatural(null);
    setTotalPages(0);
    setError(null);
  }, [file]);

  // Measure the available width so the page can be scaled to fit.
  useEffect(() => {
    const element = viewportRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setViewportWidth(rect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Fetch the rendered page whenever the file or page changes.
  useEffect(() => {
    if (!file) {
      releaseUrl();
      setSrc(null);
      setNatural(null);
      setError(null);
      setLoading(false);
      setTotalPages(0);
      onImageUrlRef.current?.(null);
      onPageInfoRef.current?.(null);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    setLoading(true);
    setError(null);

    const form = new FormData();
    form.append("file", file);
    form.append("page", String(currentPage));
    form.append("dpi", String(dpi));

    fetch(`${API_BASE_URL}${PREVIEW_PATH}`, {
      method: "POST",
      body: form,
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readPreviewError(response));
        }
        const count = Number(response.headers.get("X-Page-Count"));
        const boxW = Number(response.headers.get("X-Page-Width"));
        const boxH = Number(response.headers.get("X-Page-Height"));
        const blob = await response.blob();
        if (cancelled) return;

        if (Number.isFinite(count) && count > 0) {
          setTotalPages(count);
          onPageCountRef.current?.(count);
        }

        const objectUrl = URL.createObjectURL(blob);
        const previous = urlRef.current;
        urlRef.current = objectUrl;
        setSrc(objectUrl);
        onImageUrlRef.current?.(objectUrl);
        if (previous) URL.revokeObjectURL(previous);
        setLoading(false);

        if (Number.isFinite(boxW) && Number.isFinite(boxH) && boxW > 0 && boxH > 0) {
          onPageInfoRef.current?.({ page: currentPage, width: boxW, height: boxH });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        releaseUrl();
        setSrc(null);
        setError(err instanceof Error ? err.message : "Could not render this page.");
        setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [file, currentPage, dpi, releaseUrl]);

  // Revoke the last object URL when the component unmounts.
  useEffect(() => () => releaseUrl(), [releaseUrl]);

  function handleImageLoad(event: SyntheticEvent<HTMLImageElement>) {
    const image = event.currentTarget;
    const size = { width: image.naturalWidth, height: image.naturalHeight };
    setNatural(size);
    onPageSizeRef.current?.(size);
  }

  const turns = quarterTurns(rotation);
  const swapped = turns % 2 === 1;
  const boxWidth = natural ? (swapped ? natural.height : natural.width) : 0;
  const boxHeight = natural ? (swapped ? natural.width : natural.height) : 0;

  const available = viewportWidth > 0 ? viewportWidth : FALLBACK_WIDTH;
  const scale =
    boxWidth > 0 && boxHeight > 0
      ? Math.min(available / boxWidth, maxStageHeight / boxHeight)
      : 0;

  const sized = Boolean(natural);
  const imageWidth = natural ? Math.round(natural.width * scale) : undefined;
  const imageHeight = natural ? Math.round(natural.height * scale) : undefined;
  const stageStyle: CSSProperties | undefined = sized
    ? { width: Math.round(boxWidth * scale), height: Math.round(boxHeight * scale) }
    : undefined;
  const imageStyle: CSSProperties = {
    transform: `rotate(${rotation}deg)`,
    ...(imageWidth !== undefined && imageHeight !== undefined
      ? { width: imageWidth, height: imageHeight }
      : {}),
  };
  const overlayStyle = {
    "--pdf-px-per-pt": `${scale * (dpi / 72)}px`,
  } as CSSProperties;

  const goPrev = useCallback(() => setCurrentPage((value) => Math.max(1, value - 1)), []);
  const goNext = useCallback(
    () => setCurrentPage((value) => (totalPages > 0 ? Math.min(totalPages, value + 1) : value + 1)),
    [totalPages],
  );

  const canGoPrev = !loading && currentPage > 1;
  const canGoNext = !loading && (totalPages === 0 || currentPage < totalPages);

  return (
    <div className={cx("pdf-preview", loading && "pdf-preview--loading", className)}>
      <div
        className="pdf-preview__viewport"
        ref={viewportRef}
        aria-busy={loading || undefined}
      >
        {!file && (
          <div className="pdf-preview__empty">
            <span className="pdf-preview__empty-icon" aria-hidden="true">
              📄
            </span>
            <p>Add a PDF to see a live preview.</p>
          </div>
        )}

        {file && src && (
          <div className="pdf-preview__stage" style={stageStyle}>
            <img
              className={cx("pdf-preview__img", sized && "pdf-preview__img--sized")}
              src={src}
              alt={`Preview of page ${currentPage}`}
              onLoad={handleImageLoad}
              draggable={false}
              style={imageStyle}
            />
            {overlay ? (
              <div className="pdf-preview__overlay" style={overlayStyle}>
                {overlay}
              </div>
            ) : null}
          </div>
        )}

        {file && loading && (
          <div className="pdf-preview__status" role="status">
            <span className="pdf-preview__spinner" aria-hidden="true" />
            <span>Rendering page…</span>
          </div>
        )}

        {file && error && (
          <div className="pdf-preview__error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{error}</span>
          </div>
        )}
      </div>

      {file && (
        <div className="pdf-preview__nav">
          <button
            type="button"
            className="pdf-preview__nav-button"
            onClick={goPrev}
            disabled={!canGoPrev}
            aria-label="Previous page"
          >
            ◀
          </button>
          <span className="pdf-preview__page">
            Page {currentPage}
            {totalPages > 0 ? ` of ${totalPages}` : ""}
          </span>
          <button
            type="button"
            className="pdf-preview__nav-button"
            onClick={goNext}
            disabled={!canGoNext}
            aria-label="Next page"
          >
            ▶
          </button>
        </div>
      )}
    </div>
  );
}
