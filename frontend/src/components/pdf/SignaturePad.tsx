import { useCallback, useEffect, useRef, useState } from "react";

export interface SignaturePadProps {
  open: boolean;
  onCancel: () => void;
  /** Receives a PNG data URL of the finished signature. */
  onDone: (dataUrl: string) => void;
}

type SignatureMode = "draw" | "type" | "upload";

const INK = "#12203a";
const PAD_W = 640;
const PAD_H = 220;

/** Load an image element from a data URL (resolves once it can be drawn). */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read that image."));
    image.src = src;
  });
}

/** Trim fully-transparent/white borders so a signature isn't mostly padding. */
function cropTransparent(image: HTMLImageElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas.toDataURL("image/png");
  ctx.drawImage(image, 0, 0);

  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0 || maxY < 0) return canvas.toDataURL("image/png");
  const pad = 6;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  const octx = out.getContext("2d");
  if (!octx) return canvas.toDataURL("image/png");
  octx.drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
  return out.toDataURL("image/png");
}

/**
 * Capture a signature as a transparent PNG data URL — by drawing it, typing it
 * in a script-like face, or uploading a photo/scan. The result is cropped to its
 * ink and returned ready to be placed as an image mark on the page.
 */
export function SignaturePad({ open, onCancel, onDone }: SignaturePadProps) {
  const [mode, setMode] = useState<SignatureMode>("draw");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const hasInkRef = useRef(false);

  const reset = useCallback(() => {
    setMode("draw");
    setTyped("");
    setError(null);
    hasInkRef.current = false;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  // Size the drawing canvas once it is on screen.
  useEffect(() => {
    if (!open) return;
    reset();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = PAD_W * dpr;
    canvas.height = PAD_H * dpr;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = INK;
    }
  }, [open, mode, reset]);

  if (!open) return null;

  function pointerPos(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * PAD_W,
      y: ((event.clientY - rect.top) / rect.height) * PAD_H,
    };
  }

  function startDraw(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const p = pointerPos(event);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function moveDraw(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = pointerPos(event);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    hasInkRef.current = true;
  }

  function endDraw() {
    drawingRef.current = false;
  }

  function renderTyped(): string {
    const canvas = document.createElement("canvas");
    const dpr = 2;
    canvas.width = PAD_W * dpr;
    canvas.height = PAD_H * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.scale(dpr, dpr);
    ctx.fillStyle = INK;
    ctx.font = "italic 64px 'Segoe Script', 'Bradley Hand', 'Snell Roundhand', cursive";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(typed.trim(), PAD_W / 2, PAD_H / 2, PAD_W - 40);
    return canvas.toDataURL("image/png");
  }

  async function handleUpload(file: File) {
    setError(null);
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Could not read that file."));
        reader.readAsDataURL(file);
      });
      const image = await loadImage(dataUrl);
      onDone(cropTransparent(image));
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That image could not be read.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setError(null);
    if (mode === "draw") {
      const canvas = canvasRef.current;
      if (!canvas || !hasInkRef.current) {
        setError("Draw your signature first.");
        return;
      }
      const image = await loadImage(canvas.toDataURL("image/png"));
      onDone(cropTransparent(image));
      onCancel();
    } else if (mode === "type") {
      if (!typed.trim()) {
        setError("Type your name first.");
        return;
      }
      const image = await loadImage(renderTyped());
      onDone(cropTransparent(image));
      onCancel();
    }
  }

  const tabs: { id: SignatureMode; label: string }[] = [
    { id: "draw", label: "✏️ Draw" },
    { id: "type", label: "⌨️ Type" },
    { id: "upload", label: "🖼️ Upload" },
  ];

  return (
    <div className="sigpad__scrim" role="presentation" onClick={onCancel}>
      <div
        className="sigpad"
        role="dialog"
        aria-modal="true"
        aria-label="Add your signature"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sigpad__head">
          <h2>Add your signature</h2>
          <button type="button" className="sigpad__close" onClick={onCancel} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="sigpad__tabs" role="group" aria-label="Signature method">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`sigpad__tab${mode === tab.id ? " sigpad__tab--active" : ""}`}
              aria-pressed={mode === tab.id}
              onClick={() => {
                setMode(tab.id);
                setError(null);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="sigpad__body">
          {mode === "draw" && (
            <canvas
              ref={canvasRef}
              className="sigpad__canvas"
              style={{ width: "100%", height: PAD_H }}
              onPointerDown={startDraw}
              onPointerMove={moveDraw}
              onPointerUp={endDraw}
              onPointerLeave={endDraw}
            />
          )}

          {mode === "type" && (
            <div className="sigpad__type">
              <input
                type="text"
                autoFocus
                placeholder="Your name"
                value={typed}
                maxLength={40}
                onChange={(event) => setTyped(event.target.value)}
                aria-label="Type your name"
              />
              <div className="sigpad__type-preview" aria-hidden="true">
                {typed || "Your name"}
              </div>
            </div>
          )}

          {mode === "upload" && (
            <label className="sigpad__upload">
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleUpload(file);
                  event.target.value = "";
                }}
              />
              <span aria-hidden="true">📤</span>
              <span>Choose an image of your signature</span>
              <small>PNG, JPG — transparent backgrounds keep their ink only.</small>
            </label>
          )}
        </div>

        {error && (
          <p className="sigpad__error" role="alert">
            {error}
          </p>
        )}

        <footer className="sigpad__foot">
          <button type="button" className="btn btn--ghost" onClick={reset}>
            Clear
          </button>
          <div className="sigpad__foot-actions">
            <button type="button" className="btn btn--ghost" onClick={onCancel}>
              Cancel
            </button>
            {mode !== "upload" && (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void confirm()}
                disabled={busy}
              >
                {busy ? "Working…" : "Use this signature"}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
