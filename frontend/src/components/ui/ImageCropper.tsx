import { useRef } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";

import { clamp } from "../../utils/crop";
import type { CropBox } from "../../utils/crop";

export type { CropBox };

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

interface DragState {
  mode: "move" | "resize" | "draw";
  handle?: Handle;
  pointerId: number;
  /** Pointer position (natural px) when the drag started. */
  startX: number;
  startY: number;
  /** The selection box (natural px) when the drag started. */
  box: CropBox;
  /** Pointer position (natural px) for draw mode. */
  originX: number;
  originY: number;
}

export interface ImageCropperProps {
  /** Object/data URL of the image to crop. */
  src: string;
  naturalWidth: number;
  naturalHeight: number;
  value: CropBox;
  onChange: (box: CropBox) => void;
  /** Locked width/height ratio in natural pixels. `null` = free selection. */
  aspect?: number | null;
  /** Minimum crop size in natural pixels. */
  minSize?: number;
  disabled?: boolean;
  /** Alt text for the image. */
  alt?: string;
}

/** Keep the box inside the image and above the minimum size, preserving size. */
function fitWithin(box: CropBox, width: number, height: number, minSize: number): CropBox {
  let w = Math.max(box.right - box.left, Math.min(minSize, width));
  let h = Math.max(box.bottom - box.top, Math.min(minSize, height));
  w = Math.min(w, width);
  h = Math.min(h, height);
  const left = clamp(box.left, 0, width - w);
  const top = clamp(box.top, 0, height - h);
  return { left, top, right: left + w, bottom: top + h };
}

/** Adjust a resized box so it matches the locked aspect ratio. */
function enforceAspect(
  box: CropBox,
  handle: Handle,
  aspect: number,
  width: number,
  height: number,
  minSize: number,
): CropBox {
  const corner =
    handle === "nw" || handle === "ne" || handle === "sw" || handle === "se";
  let { left, top, right, bottom } = box;
  let w = right - left;
  let h = bottom - top;

  if (corner) {
    // Grow the smaller axis so the pointer-driven axis is respected.
    if (w / aspect >= h) {
      h = w / aspect;
    } else {
      w = h * aspect;
    }
    const anchorX = handle.includes("w") ? right : left;
    const anchorY = handle.includes("n") ? bottom : top;
    left = handle.includes("w") ? anchorX - w : anchorX;
    right = left + w;
    top = handle.includes("n") ? anchorY - h : anchorY;
    bottom = top + h;
  } else if (handle === "e" || handle === "w") {
    h = w / aspect;
    const cy = (top + bottom) / 2;
    top = cy - h / 2;
    bottom = cy + h / 2;
  } else {
    w = h * aspect;
    const cx = (left + right) / 2;
    left = cx - w / 2;
    right = cx + w / 2;
  }

  return fitWithin({ left, top, right, bottom }, width, height, minSize);
}

function resizeBox(
  start: CropBox,
  handle: Handle,
  dx: number,
  dy: number,
  width: number,
  height: number,
  minSize: number,
  aspect: number | null,
): CropBox {
  let { left, top, right, bottom } = start;
  if (handle.includes("w")) left = clamp(start.left + dx, 0, start.right - minSize);
  if (handle.includes("e")) right = clamp(start.right + dx, start.left + minSize, width);
  if (handle.includes("n")) top = clamp(start.top + dy, 0, start.bottom - minSize);
  if (handle.includes("s")) bottom = clamp(start.bottom + dy, start.top + minSize, height);

  const box = { left, top, right, bottom };
  if (aspect && aspect > 0) {
    return enforceAspect(box, handle, aspect, width, height, minSize);
  }
  return fitWithin(box, width, height, minSize);
}

/**
 * A dependency-free interactive image cropper: drag the shaded region to move
 * it, drag any of the eight handles to resize, drag elsewhere to draw a new
 * selection, or use the arrow keys when the selection is focused.
 */
export function ImageCropper({
  src,
  naturalWidth,
  naturalHeight,
  value,
  onChange,
  aspect = null,
  minSize = 16,
  disabled = false,
  alt = "Image to crop",
}: ImageCropperProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const safeW = naturalWidth > 0 ? naturalWidth : 1;
  const safeH = naturalHeight > 0 ? naturalHeight : 1;

  function toNatural(event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } | null {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: (event.clientX - rect.left) * (safeW / rect.width),
      y: (event.clientY - rect.top) * (safeH / rect.height),
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled) return;
    const point = toNatural(event);
    if (!point || !containerRef.current) return;

    const target = event.target as HTMLElement;
    const handleEl = target.closest<HTMLElement>("[data-handle]");
    const moveEl = target.closest<HTMLElement>("[data-move]");

    let mode: DragState["mode"] = "draw";
    let handle: Handle | undefined;
    if (handleEl?.dataset.handle) {
      mode = "resize";
      handle = handleEl.dataset.handle as Handle;
    } else if (moveEl) {
      mode = "move";
    }

    dragRef.current = {
      mode,
      handle,
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      box: value,
      originX: point.x,
      originY: point.y,
    };
    containerRef.current.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = toNatural(event);
    if (!point) return;

    if (drag.mode === "move") {
      const w = drag.box.right - drag.box.left;
      const h = drag.box.bottom - drag.box.top;
      const left = clamp(drag.box.left + (point.x - drag.startX), 0, safeW - w);
      const top = clamp(drag.box.top + (point.y - drag.startY), 0, safeH - h);
      onChange({ left, top, right: left + w, bottom: top + h });
      return;
    }

    if (drag.mode === "resize" && drag.handle) {
      onChange(
        resizeBox(
          drag.box,
          drag.handle,
          point.x - drag.startX,
          point.y - drag.startY,
          safeW,
          safeH,
          minSize,
          aspect,
        ),
      );
      return;
    }

    // Draw a fresh selection from the origin to the pointer.
    const x1 = clamp(drag.originX, 0, safeW);
    const y1 = clamp(drag.originY, 0, safeH);
    const x2 = clamp(point.x, 0, safeW);
    const y2 = clamp(point.y, 0, safeH);
    const left = Math.min(x1, x2);
    const right = Math.max(x1, x2);
    const top = Math.min(y1, y2);
    const bottom = Math.max(y1, y2);
    if (right - left >= minSize && bottom - top >= minSize) {
      onChange({ left, top, right, bottom });
    }
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (containerRef.current?.hasPointerCapture(event.pointerId)) {
      containerRef.current.releasePointerCapture(event.pointerId);
    }
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const step = event.shiftKey ? 10 : 1;
    const w = value.right - value.left;
    const h = value.bottom - value.top;
    let { left, top } = value;
    switch (event.key) {
      case "ArrowLeft":
        left = clamp(left - step, 0, safeW - w);
        break;
      case "ArrowRight":
        left = clamp(left + step, 0, safeW - w);
        break;
      case "ArrowUp":
        top = clamp(top - step, 0, safeH - h);
        break;
      case "ArrowDown":
        top = clamp(top + step, 0, safeH - h);
        break;
      default:
        return;
    }
    event.preventDefault();
    onChange({ left, top, right: left + w, bottom: top + h });
  }

  const selectionStyle = {
    left: `${(value.left / safeW) * 100}%`,
    top: `${(value.top / safeH) * 100}%`,
    width: `${((value.right - value.left) / safeW) * 100}%`,
    height: `${((value.bottom - value.top) / safeH) * 100}%`,
  };

  return (
    <div
      ref={containerRef}
      className="cropper"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      style={disabled ? { cursor: "default" } : undefined}
    >
      <img className="cropper__image" src={src} alt={alt} draggable={false} />
      <div
        className="cropper__selection"
        style={selectionStyle}
        data-move="true"
        role="group"
        aria-label="Crop selection — drag to move, arrow keys to nudge"
        tabIndex={disabled ? -1 : 0}
        onKeyDown={handleKeyDown}
      >
        <span className="cropper__grid" aria-hidden="true" />
        {HANDLES.map((handle) => (
          <span
            key={handle}
            className={`cropper__handle cropper__handle--${handle}`}
            data-handle={handle}
            aria-hidden="true"
          />
        ))}
      </div>
    </div>
  );
}
