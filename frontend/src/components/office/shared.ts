/**
 * Shared types and small helpers for the docs & sheets tools. Kept separate from
 * the components so pages and the grid editor can share one source of truth.
 */

/** A single spreadsheet cell as the backend represents it. */
export type CellValue = string | number | boolean | null;

/** A rectangular (possibly ragged) grid of cells. */
export type CellGrid = CellValue[][];

/** Horizontal/vertical text alignment options supported by the writer. */
export type CellAlign = "left" | "center" | "right";
export type CellVAlign = "top" | "middle" | "bottom";

/**
 * Formatting for a single cell. Every field is optional and `null` means "not
 * set". The keys intentionally match the backend contract so a style map can be
 * round-tripped through the read/write endpoints without translation.
 */
export interface CellStyle {
  bold?: boolean | null;
  italic?: boolean | null;
  underline?: boolean | null;
  /** Font size in points. */
  font_size?: number | null;
  /** Text colour as `#rrggbb`. */
  color?: string | null;
  /** Cell background as `#rrggbb`. */
  fill?: string | null;
  align?: CellAlign | null;
  valign?: CellVAlign | null;
  /** Spreadsheet number-format code, e.g. `"0.00"` or `"dd/mm/yyyy"`. */
  number_format?: string | null;
}

/** Style map for one sheet: sparse, keyed by 0-based `"row,col"`. */
export type CellStyleMap = Record<string, CellStyle>;

/** Editor-side view of a sheet, using camelCase for our own conveniences. */
export interface SheetData {
  name: string;
  rows: CellGrid;
  /** Sparse formatting keyed by 0-based `"row,col"`. */
  styles?: CellStyleMap;
  /** Explicit column widths in pixels; `null` entries mean "auto". */
  colWidths?: (number | null)[];
  /** Number of leading rows/columns pinned while scrolling. */
  frozenRows?: number;
  frozenCols?: number;
}

export type SheetFormat = "xlsx" | "xls" | "csv";
export type DocFormat = "docx" | "html" | "txt";

/** Sheet shape exactly as POST /api/v1/office/spreadsheet/read returns it. */
export interface SpreadsheetSheet {
  name: string;
  rows: CellGrid;
  styles?: CellStyleMap | null;
  col_widths?: (number | null)[] | null;
  frozen_rows?: number | null;
  frozen_cols?: number | null;
}

/** Response shape of POST /api/v1/office/spreadsheet/read. */
export interface SpreadsheetReadResult {
  ok: boolean;
  filename: string;
  format: SheetFormat;
  sheets: SpreadsheetSheet[];
  active_sheet: number;
  truncated: boolean;
}

/** Response shape of POST /api/v1/office/document/read. */
export interface DocumentReadResult {
  ok: boolean;
  filename: string;
  format: "docx";
  html: string;
  text: string;
  words: number;
}

/** Lowercased extension (without the dot) of a filename, or "". */
export function fileExtension(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(name);
  return match ? match[1].toLowerCase() : "";
}

/** Replace a filename's extension, e.g. "budget.xlsx" + "csv" -> "budget.csv". */
export function swapExtension(name: string, extension: string, fallback = "document"): string {
  const base = name.replace(/\.[^./\\]+$/, "") || fallback;
  return `${base}.${extension.replace(/^\./, "")}`;
}

/** Convert a spreadsheet column index to its label (0 -> A, 26 -> AA). */
export function columnLabel(index: number): string {
  let n = index;
  let label = "";
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

/** Strip HTML down to readable plain text (used for word/character counts). */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
}

/** Escape plain text and wrap it in paragraphs so it survives a DOCX round-trip. */
export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped
    .split(/\r?\n/)
    .map((line) => `<p>${line === "" ? "<br>" : line}</p>`)
    .join("");
}
