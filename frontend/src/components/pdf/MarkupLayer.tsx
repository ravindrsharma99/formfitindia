import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  BOX_KINDS,
  DIRECTIONAL_KINDS,
  boxFromPoints,
  centeredBox,
  clamp01,
  newMarkId,
  pointInRect,
  toolToKind,
  type FracPoint,
  type FracRect,
  type MarkupMark,
  type MarkupStyle,
  type MarkupTool,
  type PageBox,
} from "../../lib/pdfMarkup";
import { cx } from "../../utils/cx";

export interface MarkupLayerProps {
  /** Marks belonging to the page currently on screen. */
  marks: MarkupMark[];
  /** 1-based page currently shown. */
  page: number;
  /** Size of that page in PDF points (for scaling font/stroke to the screen). */
  pageBox: PageBox | null;
  tool: MarkupTool;
  /** Style applied to newly created marks. */
  style: MarkupStyle;
  selectedId: string | null;
  /** Data URL ready to place for the image/signature tools. */
  pendingImage: string | null;
  /** False while a request is in flight — the canvas becomes read-only. */
  interactive: boolean;
  onSelect: (id: string | null) => void;
  onCreate: (mark: MarkupMark) => void;
  onUpdate: (id: string, patch: Partial<MarkupMark>) => void;
  onDelete: (id: string) => void;
  /** The image tool was used with nothing attached — ask the parent to open the picker. */
  onRequestImage: () => void;
}

type ResizeCorner = "nw" | "ne" | "sw" | "se";

type Drag =
  | { kind: "create"; start: FracPoint; current: FracPoint }
  | { kind: "move"; id: string; start: FracPoint; orig: MarkupMark }
  | { kind: "resize"; id: string; corner: ResizeCorner; orig: MarkupMark }
  | { kind: "endpoint"; id: string; which: 0 | 1; orig: MarkupMark }
  | { kind: "draw"; points: FracPoint[] };

/** Minimum fractional size a created box may have before it is nudged up. */
const MIN_FRAC = 0.004;
/** Hit slop, in CSS pixels, for grabbing a mark or a handle. */
const SLOP = 6;

function normalize(r: FracRect): FracRect {
  return {
    l: Math.min(r.l, r.r),
    t: Math.min(r.t, r.b),
    r: Math.max(r.l, r.r),
    b: Math.max(r.t, r.b),
  };
}

function distToSegment(p: FracPoint, a: FracPoint, b: FracPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Does a fractional point sit on a mark? Distances are measured in CSS pixels
 *  (the layer's own scale) so the hit slop feels the same on both axes. */
function hitTest(
  mark: MarkupMark,
  p: FracPoint,
  pxPerFracX: number,
  pxPerFracY: number,
): boolean {
  const toPx = (pt: FracPoint) => ({ x: pt.x * pxPerFracX, y: pt.y * pxPerFracY });
  const pp = toPx(p);

  if (mark.kind === "freehand" && mark.points) {
    if (mark.points.length === 1) {
      const one = toPx(mark.points[0]);
      return Math.hypot(pp.x - one.x, pp.y - one.y) <= SLOP;
    }
    for (let i = 1; i < mark.points.length; i += 1) {
      const a = toPx(mark.points[i - 1]);
      const b = toPx(mark.points[i]);
      if (distToSegment(pp, a, b) <= SLOP) return true;
    }
    return false;
  }

  if (mark.kind === "line" || mark.kind === "arrow") {
    const a = toPx({ x: mark.rect.l, y: mark.rect.t });
    const b = toPx({ x: mark.rect.r, y: mark.rect.b });
    return distToSegment(pp, a, b) <= SLOP;
  }

  return pointInRect(p, normalize(mark.rect));
}

/** Move a whole mark by a fractional delta, keeping it inside the page. */
function translate(mark: MarkupMark, dx: number, dy: number): MarkupMark {
  if (mark.kind === "freehand" && mark.points) {
    const xs = mark.points.map((p) => p.x);
    const ys = mark.points.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const cdx = Math.max(-minX, Math.min(1 - maxX, dx));
    const cdy = Math.max(-minY, Math.min(1 - maxY, dy));
    return { ...mark, points: mark.points.map((p) => ({ x: p.x + cdx, y: p.y + cdy })) };
  }
  const r = normalize(mark.rect);
  const cdx = Math.max(-r.l, Math.min(1 - r.r, dx));
  const cdy = Math.max(-r.t, Math.min(1 - r.b, dy));
  return {
    ...mark,
    rect: {
      l: mark.rect.l + cdx,
      t: mark.rect.t + cdy,
      r: mark.rect.r + cdx,
      b: mark.rect.b + cdy,
    },
  };
}

/**
 * The on-page markup canvas: draws the pending marks over the rendered page and
 * handles the whole pointer dance — creating with the active tool, then moving,
 * resizing and editing marks with the select tool. All geometry lives in
 * fractional page coordinates; pixel maths only happens for drawing and hit
 * testing, so marks stay put through zoom and resize.
 */
export function MarkupLayer({
  marks,
  page,
  pageBox,
  tool,
  style,
  selectedId,
  pendingImage,
  interactive,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
  onRequestImage,
}: MarkupLayerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Track the pixel size of the layer so fractional geometry can be drawn.
  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSize({ w: rect.width, h: rect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Leaving markup mode or changing page clears any half-finished interaction.
  useEffect(() => {
    setDrag(null);
    setEditingId(null);
  }, [page, tool]);

  const toFrac = useCallback((event: { clientX: number; clientY: number }): FracPoint => {
    const element = rootRef.current;
    if (!element) return { x: 0, y: 0 };
    const rect = element.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    return { x: clamp01((event.clientX - rect.left) / w), y: clamp01((event.clientY - rect.top) / h) };
  }, []);

  const selected = marks.find((mark) => mark.id === selectedId) ?? null;

  /** Which resize handle (if any) the pointer is over for the selected mark. */
  const handleAt = useCallback(
    (p: FracPoint): ResizeCorner | null => {
      if (!selected || selected.kind === "freehand" || DIRECTIONAL_KINDS.has(selected.kind)) return null;
      if (size.w === 0 || size.h === 0) return null;
      const r = normalize(selected.rect);
      const corners: { c: ResizeCorner; x: number; y: number }[] = [
        { c: "nw", x: r.l, y: r.t },
        { c: "ne", x: r.r, y: r.t },
        { c: "sw", x: r.l, y: r.b },
        { c: "se", x: r.r, y: r.b },
      ];
      const tolX = (SLOP * 1.5) / size.w;
      const tolY = (SLOP * 1.5) / size.h;
      for (const corner of corners) {
        if (Math.abs(p.x - corner.x) <= tolX && Math.abs(p.y - corner.y) <= tolY) return corner.c;
      }
      return null;
    },
    [selected, size],
  );

  function beginCreate(p: FracPoint, event: React.PointerEvent) {
    const kind = toolToKind(tool);
    if (!kind) return;

    // The image/signature tools place an already-chosen image.
    if (kind === "image" && !pendingImage) {
      onRequestImage();
      return;
    }

    if (kind === "freehand") {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ kind: "draw", points: [p] });
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ kind: "create", start: p, current: p });
  }

  function commitCreate(start: FracPoint, end: FracPoint) {
    const kind = toolToKind(tool);
    if (!kind) return;

    const dx = Math.abs(end.x - start.x);
    const dy = Math.abs(end.y - start.y);
    const dragged = dx > 0.01 || dy > 0.01;

    let rect: FracRect;
    if (DIRECTIONAL_KINDS.has(kind)) {
      if (!dragged) return; // A line/arrow needs two distinct points.
      rect = { l: start.x, t: start.y, r: end.x, b: end.y };
    } else if (BOX_KINDS.has(kind)) {
      rect = dragged ? boxFromPoints(start, end) : centeredBox(start, 0.32, kind === "text" ? 0.06 : 0.18);
      // Keep a usable minimum so a stray click still makes an editable mark.
      const n = normalize(rect);
      if (n.r - n.l < MIN_FRAC) n.r = Math.min(1, n.l + MIN_FRAC * 4);
      if (n.b - n.t < MIN_FRAC) n.b = Math.min(1, n.t + MIN_FRAC * 4);
      rect = n;
    } else {
      return;
    }

    const mark: MarkupMark = {
      id: newMarkId(),
      kind,
      page,
      rect,
      color: style.color,
      fill: style.fill,
      strokeWidth: style.strokeWidth,
      opacity: style.opacity,
      font: style.font,
      fontSize: style.fontSize,
      bold: style.bold,
      italic: style.italic,
      align: style.align,
    };

    if (kind === "text") mark.text = "";
    if (kind === "image") mark.imageDataUrl = pendingImage ?? undefined;
    if (kind === "link") {
      mark.url = "";
      mark.linkPage = undefined;
    }

    onCreate(mark);
    onSelect(mark.id);
    if (kind === "text") setEditingId(mark.id);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!interactive || event.button === 1) return;
    if (event.button === 2) return;
    const p = toFrac(event);

    // 1) Select tool: handles first, then marks, then empty space.
    if (tool === "select") {
      if (selected && !DIRECTIONAL_KINDS.has(selected.kind) && selected.kind !== "freehand") {
        const corner = handleAt(p);
        if (corner) {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ kind: "resize", id: selected.id, corner, orig: selected });
          return;
        }
      }
      if (selected && DIRECTIONAL_KINDS.has(selected.kind)) {
        const tolX = (SLOP * 1.5) / (size.w || 1);
        const tolY = (SLOP * 1.5) / (size.h || 1);
        const e0 = { x: selected.rect.l, y: selected.rect.t };
        const e1 = { x: selected.rect.r, y: selected.rect.b };
        if (Math.abs(p.x - e0.x) <= tolX && Math.abs(p.y - e0.y) <= tolY) {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ kind: "endpoint", id: selected.id, which: 0, orig: selected });
          return;
        }
        if (Math.abs(p.x - e1.x) <= tolX && Math.abs(p.y - e1.y) <= tolY) {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ kind: "endpoint", id: selected.id, which: 1, orig: selected });
          return;
        }
      }

      // Topmost first.
      const pxPerFracX = size.w || 1;
      const pxPerFracY = size.h || 1;
      for (let i = marks.length - 1; i >= 0; i -= 1) {
        const mark = marks[i];
        if (hitTest(mark, p, pxPerFracX, pxPerFracY)) {
          onSelect(mark.id);
          if (mark.id !== editingId) setEditingId(null);
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ kind: "move", id: mark.id, start: p, orig: mark });
          return;
        }
      }
      onSelect(null);
      setEditingId(null);
      return;
    }

    // 2) Creation tools.
    beginCreate(p, event);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!drag) return;
    const p = toFrac(event);

    if (drag.kind === "create") {
      setDrag({ ...drag, current: p });
      return;
    }

    if (drag.kind === "draw") {
      const last = drag.points[drag.points.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.002) {
        setDrag({ ...drag, points: [...drag.points, p] });
      }
      return;
    }

    if (drag.kind === "move") {
      const moved = translate(drag.orig, p.x - drag.start.x, p.y - drag.start.y);
      onUpdate(drag.id, moved.points ? { rect: moved.rect, points: moved.points } : { rect: moved.rect });
      return;
    }

    if (drag.kind === "resize") {
      const r = normalize(drag.orig.rect);
      const next = { ...r };
      if (drag.corner === "nw" || drag.corner === "sw") next.l = clamp01(p.x);
      else next.r = clamp01(p.x);
      if (drag.corner === "nw" || drag.corner === "ne") next.t = clamp01(p.y);
      else next.b = clamp01(p.y);
      if (next.r - next.l < MIN_FRAC || next.b - next.t < MIN_FRAC) return;
      onUpdate(drag.id, { rect: next });
      return;
    }

    if (drag.kind === "endpoint") {
      const next = { ...drag.orig.rect };
      if (drag.which === 0) {
        next.l = clamp01(p.x);
        next.t = clamp01(p.y);
      } else {
        next.r = clamp01(p.x);
        next.b = clamp01(p.y);
      }
      onUpdate(drag.id, { rect: next });
    }
  }

  function handlePointerUp() {
    if (!drag) return;
    if (drag.kind === "create") {
      commitCreate(drag.start, drag.current);
    } else if (drag.kind === "draw") {
      if (drag.points.length > 1) {
        const mark: MarkupMark = {
          id: newMarkId(),
          kind: "freehand",
          page,
          rect: { l: 0, t: 0, r: 1, b: 1 },
          points: drag.points,
          color: style.color,
          strokeWidth: style.strokeWidth,
          opacity: style.opacity,
        };
        onCreate(mark);
        onSelect(mark.id);
      }
    }
    setDrag(null);
  }

  // Keyboard: delete the selection, or leave text editing on Escape.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!interactive) return;
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
      if (event.key === "Escape") {
        setEditingId(null);
        onSelect(null);
        return;
      }
      if (typing) return;
      if ((event.key === "Delete" || event.key === "Backspace") && selectedId) {
        event.preventDefault();
        onDelete(selectedId);
        setEditingId(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [interactive, selectedId, onDelete, onSelect]);

  // ---- drawing ----------------------------------------------------------

  const pxPerPt = size.w > 0 && pageBox && pageBox.width > 0 ? size.w / pageBox.width : 1;
  const W = size.w;
  const H = size.h;

  const cursor =
    tool === "select" ? (selected ? "move" : "default") : tool === "draw" ? "crosshair" : "crosshair";

  function renderBoxMark(mark: MarkupMark) {
    const r = normalize(mark.rect);
    const x = r.l * W;
    const y = r.t * H;
    const w = Math.max(1, (r.r - r.l) * W);
    const h = Math.max(1, (r.b - r.t) * H);
    const isSelected = mark.id === selectedId;

    let node: React.ReactNode = null;
    if (mark.kind === "image" && mark.imageDataUrl) {
      node = <img className="pdf-markup__img" src={mark.imageDataUrl} alt="" draggable={false} />;
    } else if (mark.kind === "text") {
      const fontSize = Math.max(6, (mark.fontSize ?? 14) * pxPerPt);
      const editing = mark.id === editingId;
      node = editing ? null : (
        <span
          className={cx("pdf-markup__text", !mark.text && "pdf-markup__text--placeholder")}
          style={{
            color: mark.text ? mark.color : "#9aa4b2",
            fontSize,
            fontWeight: mark.bold ? 700 : 400,
            fontStyle: mark.italic ? "italic" : "normal",
            textAlign: mark.align,
            fontFamily:
              mark.font === "times"
                ? "'Times New Roman', Times, serif"
                : mark.font === "courier"
                  ? "'Courier New', Courier, monospace"
                  : "Helvetica, Arial, sans-serif",
          }}
        >
          {mark.text || "Type here"}
        </span>
      );
    } else if (mark.kind === "highlight") {
      node = <div className="pdf-markup__fill" style={{ background: mark.fill ?? mark.color, opacity: mark.opacity ?? 0.4 }} />;
    } else if (mark.kind === "whiteout") {
      node = <div className="pdf-markup__fill" style={{ background: "#ffffff" }} />;
    } else if (mark.kind === "rect" || mark.kind === "ellipse") {
      node = (
        <div
          className="pdf-markup__stroke"
          style={{
            borderColor: mark.color,
            background: mark.fill ?? "transparent",
            borderWidth: Math.max(1, (mark.strokeWidth ?? 2) * pxPerPt),
            borderRadius: mark.kind === "ellipse" ? "50%" : 2,
            opacity: mark.opacity ?? 1,
          }}
        />
      );
    } else if (mark.kind === "underline" || mark.kind === "strikeout") {
      const sw = Math.max(1, (mark.strokeWidth ?? 2) * pxPerPt);
      const offset = mark.kind === "underline" ? h - sw : h / 2 - sw / 2;
      node = (
        <div
          className="pdf-markup__rule"
          style={{ top: offset, height: sw, background: mark.color, opacity: mark.opacity ?? 1 }}
        />
      );
    } else if (mark.kind === "link") {
      node = <div className="pdf-markup__link" />;
    }

    const editing = mark.kind === "text" && mark.id === editingId;

    return (
      <div
        key={mark.id}
        className={`pdf-markup__mark${isSelected ? " pdf-markup__mark--selected" : ""}`}
        style={{ left: x, top: y, width: w, height: h }}
        data-kind={mark.kind}
      >
        {node}
        {editing && (
          <textarea
            className="pdf-markup__editor"
            autoFocus
            value={mark.text ?? ""}
            style={{
              color: mark.color,
              fontSize: Math.max(8, (mark.fontSize ?? 14) * pxPerPt),
              fontWeight: mark.bold ? 700 : 400,
              fontStyle: mark.italic ? "italic" : "normal",
              textAlign: mark.align,
            }}
            onChange={(event) => onUpdate(mark.id, { text: event.target.value })}
            onBlur={() => setEditingId(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setEditingId(null);
              }
            }}
            onPointerDown={(event) => event.stopPropagation()}
          />
        )}
      </div>
    );
  }

  // Vector marks (line, arrow, freehand) drawn in one SVG overlay.
  const vectorNodes: React.ReactNode[] = [];
  for (const mark of marks) {
    if (mark.kind === "line" || mark.kind === "arrow") {
      const x1 = mark.rect.l * W;
      const y1 = mark.rect.t * H;
      const x2 = mark.rect.r * W;
      const y2 = mark.rect.b * H;
      const sw = Math.max(1, (mark.strokeWidth ?? 2) * pxPerPt);
      const sel = mark.id === selectedId;
      vectorNodes.push(
        <g key={mark.id} opacity={mark.opacity ?? 1}>
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={sel ? "#0b6e4f" : (mark.color ?? "#c0392b")}
            strokeWidth={sw}
            strokeLinecap="round"
          />
          {mark.kind === "arrow" && <ArrowHead x1={x1} y1={y1} x2={x2} y2={y2} color={sel ? "#0b6e4f" : (mark.color ?? "#c0392b")} width={sw} />}
        </g>,
      );
    } else if (mark.kind === "freehand" && mark.points && mark.points.length > 0) {
      const d = mark.points.map((pt, i) => `${i === 0 ? "M" : "L"}${(pt.x * W).toFixed(2)},${(pt.y * H).toFixed(2)}`).join(" ");
      const sw = Math.max(1, (mark.strokeWidth ?? 3) * pxPerPt);
      vectorNodes.push(
        <path
          key={mark.id}
          d={d}
          stroke={mark.id === selectedId ? "#0b6e4f" : mark.color}
          strokeWidth={sw}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={mark.opacity ?? 1}
        />,
      );
    }
  }

  // Live freehand preview while drawing.
  if (drag && drag.kind === "draw") {
    const d = drag.points.map((pt, i) => `${i === 0 ? "M" : "L"}${(pt.x * W).toFixed(2)},${(pt.y * H).toFixed(2)}`).join(" ");
    vectorNodes.push(
      <path key="__draft" d={d} stroke={style.color} strokeWidth={Math.max(1, style.strokeWidth * pxPerPt)} fill="none" strokeLinecap="round" strokeLinejoin="round" />,
    );
  }

  // Live box/line preview while creating.
  let draftNode: React.ReactNode = null;
  if (drag && drag.kind === "create") {
    const kind = toolToKind(tool);
    if (kind && DIRECTIONAL_KINDS.has(kind)) {
      draftNode = (
        <svg className="pdf-markup__svg" width={W} height={H}>
          <line
            x1={drag.start.x * W}
            y1={drag.start.y * H}
            x2={drag.current.x * W}
            y2={drag.current.y * H}
            stroke={style.color}
            strokeWidth={Math.max(1, style.strokeWidth * pxPerPt)}
            strokeLinecap="round"
            strokeDasharray="6 4"
          />
        </svg>
      );
    } else if (kind) {
      const n = boxFromPoints(drag.start, drag.current);
      draftNode = (
        <div
          className="pdf-markup__draft"
          style={{
            left: n.l * W,
            top: n.t * H,
            width: Math.max(0, (n.r - n.l) * W),
            height: Math.max(0, (n.b - n.t) * H),
            borderColor: style.color,
          }}
        />
      );
    }
  }

  const selectedForHandles =
    selected && tool === "select" && interactive
      ? selected
      : null;

  return (
    <div
      ref={rootRef}
      className="pdf-markup"
      style={{ pointerEvents: interactive ? "auto" : "none", cursor }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={(event) => {
        // Double-click a text mark to re-open its editor.
        if (tool !== "select") return;
        const p = toFrac(event);
        for (let i = marks.length - 1; i >= 0; i -= 1) {
          const mark = marks[i];
          if (mark.kind === "text" && pointInRect(p, normalize(mark.rect))) {
            setEditingId(mark.id);
            onSelect(mark.id);
            return;
          }
        }
      }}
    >
      <svg className="pdf-markup__svg" width={W} height={H} aria-hidden="true">
        {vectorNodes}
      </svg>

      {marks.map((mark) => {
        if (mark.kind === "line" || mark.kind === "arrow" || mark.kind === "freehand") return null;
        return renderBoxMark(mark);
      })}

      {draftNode}

      {selectedForHandles && <Handles mark={selectedForHandles} W={W} H={H} pxPerPt={pxPerPt} />}
    </div>
  );
}

/** Corner handles for a box mark, or endpoint handles for a line/arrow. */
function Handles({ mark, W, H, pxPerPt }: { mark: MarkupMark; W: number; H: number; pxPerPt: number }) {
  if (mark.kind === "freehand") return null;

  if (DIRECTIONAL_KINDS.has(mark.kind)) {
    const points = [
      { x: mark.rect.l * W, y: mark.rect.t * H },
      { x: mark.rect.r * W, y: mark.rect.b * H },
    ];
    return (
      <>
        {points.map((p, i) => (
          <span
            key={i}
            className="pdf-markup__handle pdf-markup__handle--end"
            style={{ left: p.x, top: p.y }}
          />
        ))}
      </>
    );
  }

  const r = normalize(mark.rect);
  const corners = [
    { c: "nw", x: r.l, y: r.t },
    { c: "ne", x: r.r, y: r.t },
    { c: "sw", x: r.l, y: r.b },
    { c: "se", x: r.r, y: r.b },
  ];
  void pxPerPt;
  return (
    <>
      {corners.map((corner) => (
        <span
          key={corner.c}
          className={`pdf-markup__handle pdf-markup__handle--${corner.c}`}
          style={{ left: corner.x * W, top: corner.y * H }}
        />
      ))}
    </>
  );
}

/** A triangular arrow head at the (x2, y2) end of a line. */
function ArrowHead({ x1, y1, x2, y2, color, width }: { x1: number; y1: number; x2: number; y2: number; color: string; width: number }) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.min(Math.max(8, width * 3.6), Math.hypot(x2 - x1, y2 - y1));
  const spread = (24 * Math.PI) / 180;
  const ax = x2 - len * Math.cos(angle - spread);
  const ay = y2 - len * Math.sin(angle - spread);
  const bx = x2 - len * Math.cos(angle + spread);
  const by = y2 - len * Math.sin(angle + spread);
  return <polygon points={`${x2},${y2} ${ax},${ay} ${bx},${by}`} fill={color} />;
}
