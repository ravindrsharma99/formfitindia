/**
 * Types and geometry helpers for the hand-placed PDF markup editor.
 *
 * Marks are stored in *fractional* page coordinates (0..1 of the visible page
 * box) so they survive zoom, resize and device pixel-ratio changes. When the
 * batch is applied, each mark is converted back to PDF points using the size of
 * the page it lives on — which is exactly what `POST /pdf/markup` expects.
 */

export type MarkupKind =
  | "text"
  | "image"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "freehand"
  | "highlight"
  | "underline"
  | "strikeout"
  | "whiteout"
  | "link";

/** Tools offered in the palette (includes the non-marking `select` tool). */
export type MarkupTool =
  | "select"
  | "text"
  | "image"
  | "signature"
  | "whiteout"
  | "highlight"
  | "underline"
  | "strikeout"
  | "rect"
  | "ellipse"
  | "line"
  | "arrow"
  | "draw"
  | "link";

export type FontFamily = "helvetica" | "times" | "courier";
export type TextAlign = "left" | "center" | "right";

/** A rectangle in fractional page coordinates. */
export interface FracRect {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface FracPoint {
  x: number;
  y: number;
}

/** Size of a page in PDF points, as the reader sees it. */
export interface PageBox {
  width: number;
  height: number;
}

/** One mark, held in the browser until the user applies their changes. */
export interface MarkupMark {
  id: string;
  kind: MarkupKind;
  /** 1-based page the mark belongs to. */
  page: number;
  /** Fractional bounding box (unused for `freehand`). */
  rect: FracRect;
  /** Fractional path points, for `freehand`. */
  points?: FracPoint[];
  text?: string;
  /** Data URL of an image/signature mark. */
  imageDataUrl?: string;
  url?: string;
  linkPage?: number;
  font?: FontFamily;
  /** Font size in PDF points. */
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  align?: TextAlign;
  color?: string;
  fill?: string | null;
  /** 0..1 — used for highlight/whiteout fill and stroke opacity. */
  opacity?: number;
  /** Stroke width in PDF points. */
  strokeWidth?: number;
}

/** The JSON shape the backend expects for one mark (geometry in points). */
export interface MarkupPayloadItem {
  kind: MarkupKind;
  page: number;
  rect?: [number, number, number, number];
  points?: [number, number][];
  text?: string;
  image?: string;
  url?: string;
  link_page?: number;
  font?: FontFamily;
  font_size?: number;
  bold?: boolean;
  italic?: boolean;
  align?: TextAlign;
  color?: string | null;
  fill?: string | null;
  fill_opacity?: number;
  stroke_opacity?: number;
  stroke_width?: number;
}

export interface MarkupPayload {
  items: MarkupPayloadItem[];
}

/** Kinds that are positioned by dragging a box. */
export const BOX_KINDS: ReadonlySet<MarkupKind> = new Set([
  "text",
  "image",
  "rect",
  "ellipse",
  "highlight",
  "underline",
  "strikeout",
  "whiteout",
  "link",
]);

/** Kinds drawn from one corner of the box to the other (any direction). */
export const DIRECTIONAL_KINDS: ReadonlySet<MarkupKind> = new Set(["line", "arrow"]);

/** Map a palette tool to the mark kind it produces (or null for `select`). */
export function toolToKind(tool: MarkupTool): MarkupKind | null {
  switch (tool) {
    case "select":
      return null;
    case "image":
    case "signature":
      return "image";
    case "draw":
      return "freehand";
    default:
      return tool;
  }
}

let counter = 0;

/** A stable-enough unique id for a mark. */
export function newMarkId(): string {
  counter += 1;
  return `m${Date.now().toString(36)}${counter.toString(36)}`;
}

/** Clamp a number into 0..1. */
export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Order two fractional points into a normalised box. */
export function boxFromPoints(a: FracPoint, b: FracPoint): FracRect {
  return {
    l: Math.min(a.x, b.x),
    t: Math.min(a.y, b.y),
    r: Math.max(a.x, b.x),
    b: Math.max(a.y, b.y),
  };
}

/** The user's raw drag, kept un-normalised so line/arrow direction survives. */
export function directionalBox(a: FracPoint, b: FracPoint): FracRect {
  return { l: a.x, t: a.y, r: b.x, b: b.y };
}

/** Does a fractional point fall inside a fractional box? */
export function pointInRect(p: FracPoint, r: FracRect): boolean {
  return p.x >= r.l && p.x <= r.r && p.y >= r.t && p.y <= r.b;
}

/** Shrink/grow a box by a fractional padding amount. */
export function padRect(r: FracRect, pad: number): FracRect {
  return { l: r.l - pad, t: r.t - pad, r: r.r + pad, b: r.b + pad };
}

/** The default starting size (fractional) for a mark dropped with a single click. */
export const DEFAULT_CLICK_BOX: FracRect = { l: 0, t: 0, r: 0, b: 0 };

/** Build a default box of the given fractional size, centred on a point. */
export function centeredBox(at: FracPoint, width: number, height: number): FracRect {
  return {
    l: clamp01(at.x - width / 2),
    t: clamp01(at.y - height / 2),
    r: clamp01(at.x + width / 2),
    b: clamp01(at.y + height / 2),
  };
}

/** The style a fresh mark of `kind` should start with. */
export interface MarkupStyle {
  color: string;
  fill: string | null;
  strokeWidth: number;
  opacity: number;
  font: FontFamily;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
}

export const DEFAULT_STYLE: MarkupStyle = {
  color: "#c0392b",
  fill: null,
  strokeWidth: 2,
  opacity: 1,
  font: "helvetica",
  fontSize: 14,
  bold: false,
  italic: false,
  align: "left",
};

/** Sensible per-tool defaults so the first mark already looks right. */
export function styleForTool(tool: MarkupTool): Partial<MarkupStyle> {
  switch (tool) {
    case "highlight":
      return { color: "#f4d03f", fill: "#f4d03f", opacity: 0.4, strokeWidth: 0 };
    case "whiteout":
      return { color: "#ffffff", fill: "#ffffff", opacity: 1, strokeWidth: 0 };
    case "underline":
    case "strikeout":
    case "line":
    case "arrow":
    case "draw":
      return { color: "#c0392b", strokeWidth: tool === "draw" ? 3 : 2, opacity: 1 };
    case "text":
      return { color: "#1b1f26", fontSize: 14, font: "helvetica" };
    case "rect":
    case "ellipse":
      return { color: "#0b6e4f", fill: null, strokeWidth: 2, opacity: 1 };
    case "signature":
      return { color: "#1b3a6b" };
    default:
      return {};
  }
}

/** Normalise a hex colour to `#rrggbb` (or return the input untouched). */
export function normaliseHex(value: string): string {
  const v = (value || "").trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  if (/^#[0-9a-f]{3}$/i.test(v)) {
    return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  }
  return v;
}

/**
 * Convert one mark into the point-based payload the backend consumes.
 * Returns null when the page's size is unknown (nothing sensible to send).
 */
export function toPayloadItem(
  mark: MarkupMark,
  box: PageBox | undefined,
): MarkupPayloadItem | null {
  if (!box || box.width <= 0 || box.height <= 0) return null;

  const item: MarkupPayloadItem = { kind: mark.kind, page: mark.page };

  if (mark.kind === "freehand") {
    const pts = mark.points ?? [];
    if (pts.length === 0) return null;
    item.points = pts.map(
      (p) => [round2(p.x * box.width), round2(p.y * box.height)] as [number, number],
    );
  } else {
    const r = mark.rect;
    item.rect = [
      round2(r.l * box.width),
      round2(r.t * box.height),
      round2(r.r * box.width),
      round2(r.b * box.height),
    ];
  }

  switch (mark.kind) {
    case "text":
      item.text = mark.text ?? "";
      item.font = mark.font ?? "helvetica";
      item.font_size = mark.fontSize ?? 14;
      item.bold = mark.bold ?? false;
      item.italic = mark.italic ?? false;
      item.align = mark.align ?? "left";
      item.color = normaliseHex(mark.color ?? "#000000");
      break;
    case "image":
      if (!mark.imageDataUrl) return null;
      item.image = mark.imageDataUrl;
      break;
    case "link":
      item.url = mark.url;
      item.link_page = mark.linkPage;
      break;
    case "highlight":
      item.fill = normaliseHex(mark.fill ?? mark.color ?? "#f4d03f");
      item.color = null;
      item.fill_opacity = mark.opacity ?? 0.4;
      break;
    case "whiteout":
      item.fill = "#ffffff";
      item.color = null;
      break;
    case "freehand":
      item.color = normaliseHex(mark.color ?? "#000000");
      item.stroke_width = mark.strokeWidth ?? 3;
      item.stroke_opacity = mark.opacity ?? 1;
      break;
    case "rect":
    case "ellipse":
      item.color = normaliseHex(mark.color ?? "#000000");
      item.fill = mark.fill ? normaliseHex(mark.fill) : null;
      item.fill_opacity = mark.opacity ?? 1;
      item.stroke_opacity = mark.opacity ?? 1;
      item.stroke_width = mark.strokeWidth ?? 2;
      break;
    default:
      // line, arrow, underline, strikeout
      item.color = normaliseHex(mark.color ?? "#000000");
      item.stroke_opacity = mark.opacity ?? 1;
      item.stroke_width = mark.strokeWidth ?? 2;
      break;
  }

  return item;
}

/** Build the full payload for the batch, skipping marks with no known page size. */
export function buildPayload(
  marks: MarkupMark[],
  boxes: Record<number, PageBox>,
): MarkupPayload {
  const items: MarkupPayloadItem[] = [];
  for (const mark of marks) {
    const item = toPayloadItem(mark, boxes[mark.page]);
    if (item) items.push(item);
  }
  return { items };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** How many marks exist on a given page. */
export function countOnPage(marks: MarkupMark[], page: number): number {
  return marks.reduce((total, mark) => (mark.page === page ? total + 1 : total), 0);
}
