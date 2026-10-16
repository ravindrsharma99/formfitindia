import { useEffect, useState } from "react";

import { postForJson } from "../../utils/api";

/** A single rendered page thumbnail (data URL), 1-based page number. */
export interface PdfThumbnail {
  page: number;
  width: number;
  height: number;
  dataUrl: string;
}

export interface PdfThumbnailsState {
  pages: PdfThumbnail[];
  pageCount: number;
  loading: boolean;
  error: string | null;
}

/** Raw response shape from `POST /api/v1/pdf/thumbnails`. */
interface ThumbnailsResponse {
  ok: boolean;
  page_count: number;
  shown: number;
  pages: Array<{
    page: number;
    width: number;
    height: number;
    data_url: string;
  }>;
}

const EMPTY: PdfThumbnailsState = {
  pages: [],
  pageCount: 0,
  loading: false,
  error: null,
};

/**
 * Render a PDF into a list of page thumbnails via the backend. Re-runs whenever
 * the file (or width) changes, guards against out-of-order responses with a
 * cancellation flag, and resets to an empty state when `file` is null.
 */
export function usePdfThumbnails(file: File | null, maxWidth = 220): PdfThumbnailsState {
  const [state, setState] = useState<PdfThumbnailsState>(EMPTY);

  useEffect(() => {
    if (!file) {
      setState(EMPTY);
      return;
    }

    let cancelled = false;
    setState({ pages: [], pageCount: 0, loading: true, error: null });

    const form = new FormData();
    form.append("file", file);
    form.append("max_width", String(maxWidth));

    postForJson<ThumbnailsResponse>("/api/v1/pdf/thumbnails", form)
      .then((res) => {
        if (cancelled) return;
        const rawPages = Array.isArray(res.pages) ? res.pages : [];
        setState({
          pages: rawPages.map((page) => ({
            page: page.page,
            width: page.width,
            height: page.height,
            dataUrl: page.data_url,
          })),
          pageCount:
            typeof res.page_count === "number" && res.page_count > 0
              ? res.page_count
              : rawPages.length,
          loading: false,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          pages: [],
          pageCount: 0,
          loading: false,
          error: err instanceof Error ? err.message : "Could not load page thumbnails.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [file, maxWidth]);

  return state;
}
