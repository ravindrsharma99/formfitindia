/**
 * Pure helpers for the textual PDF page selection format used across the PDF
 * tools (for example `"1,4,7-9"`). The format is a comma-separated list of
 * 1-based page numbers and inclusive `start-end` ranges.
 *
 * These functions are intentionally free of React and DOM so the parsing and
 * formatting rules can be unit tested in isolation.
 */

/**
 * Safety cap on how many pages a single range may expand to. Guards against a
 * pathological input such as `"1-999999999"` locking up the browser. Only hit
 * when no `total` bound is supplied.
 */
const MAX_RANGE_PAGES = 10_000;

/**
 * Parse a page spec into a sorted, de-duplicated list of 1-based page numbers.
 *
 * - Blank entries and malformed tokens are ignored.
 * - Pages below 1 are ignored.
 * - Ranges may be written in either direction (`"9-7"` -> `7,8,9`).
 * - When `total` is provided, pages greater than `total` are dropped.
 */
export function parsePageSpec(spec: string, total?: number): number[] {
  if (!spec) return [];

  const bound = typeof total === "number" && total >= 1 ? Math.floor(total) : undefined;
  const seen = new Set<number>();

  for (const rawToken of spec.split(",")) {
    const token = rawToken.trim();
    if (!token) continue;

    const range = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(token);
    if (range) {
      let start = Number(range[1]);
      let end = Number(range[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      if (start > end) [start, end] = [end, start];
      if (start < 1) start = 1;
      if (end - start + 1 > MAX_RANGE_PAGES) end = start + MAX_RANGE_PAGES - 1;
      if (bound !== undefined && start > bound) continue;
      if (bound !== undefined && end > bound) end = bound;
      for (let page = start; page <= end; page += 1) seen.add(page);
      continue;
    }

    const single = /^\d+$/.exec(token);
    if (single) {
      const page = Number(single[0]);
      if (page >= 1 && (bound === undefined || page <= bound)) seen.add(page);
    }
  }

  return Array.from(seen).sort((a, b) => a - b);
}

/**
 * Format a list of page numbers as a compact spec, compressing consecutive
 * runs into ranges. The inverse of {@link parsePageSpec}.
 *
 * `[1, 2, 3, 7]` -> `"1-3,7"`.
 */
export function formatPageSpec(pages: number[]): string {
  const sorted = Array.from(
    new Set(pages.filter((page) => Number.isInteger(page) && page >= 1)),
  ).sort((a, b) => a - b);

  if (sorted.length === 0) return "";

  const parts: string[] = [];
  let runStart = sorted[0];
  let runEnd = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const page = sorted[i];
    if (page === runEnd + 1) {
      runEnd = page;
      continue;
    }
    parts.push(runStart === runEnd ? String(runStart) : `${runStart}-${runEnd}`);
    runStart = page;
    runEnd = page;
  }
  parts.push(runStart === runEnd ? String(runStart) : `${runStart}-${runEnd}`);

  return parts.join(",");
}
