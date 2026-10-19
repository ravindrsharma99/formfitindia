import type { FontFamily, MarkupMark, MarkupStyle, MarkupTool, TextAlign } from "../../lib/pdfMarkup";
import { toolToKind } from "../../lib/pdfMarkup";
import { cx } from "../../utils/cx";

export interface MarkupPaletteProps {
  tool: MarkupTool;
  onToolChange: (tool: MarkupTool) => void;
  disabled?: boolean;
}

interface ToolDef {
  id: MarkupTool;
  label: string;
  icon: string;
}

const TOOLS: ToolDef[] = [
  { id: "select", label: "Select", icon: "🖱️" },
  { id: "text", label: "Text", icon: "🅣" },
  { id: "image", label: "Image", icon: "🖼️" },
  { id: "signature", label: "Sign", icon: "✍️" },
  { id: "whiteout", label: "Whiteout", icon: "⬜" },
  { id: "highlight", label: "Highlight", icon: "🖍️" },
  { id: "underline", label: "Underline", icon: "U" },
  { id: "strikeout", label: "Strikeout", icon: "S" },
  { id: "rect", label: "Rectangle", icon: "▭" },
  { id: "ellipse", label: "Ellipse", icon: "◯" },
  { id: "line", label: "Line", icon: "╱" },
  { id: "arrow", label: "Arrow", icon: "➔" },
  { id: "draw", label: "Draw", icon: "🖊️" },
  { id: "link", label: "Link", icon: "🔗" },
];

export function MarkupPalette({ tool, onToolChange, disabled }: MarkupPaletteProps) {
  return (
    <div className="mk-palette" role="group" aria-label="Markup tools">
      {TOOLS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={cx("mk-palette__btn", tool === item.id && "mk-palette__btn--active")}
          aria-pressed={tool === item.id}
          disabled={disabled}
          onClick={() => onToolChange(item.id)}
          title={item.label}
        >
          <span className="mk-palette__icon" aria-hidden="true">
            {item.icon}
          </span>
          <span className="mk-palette__label">{item.label}</span>
        </button>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- //
// Inspector
// --------------------------------------------------------------------------- //

export interface MarkupInspectorProps {
  /** The selected mark, when the select tool is active and something is chosen. */
  selected: MarkupMark | null;
  /** Style used for new marks (shown when nothing is selected). */
  style: MarkupStyle;
  onStyleChange: (patch: Partial<MarkupStyle>) => void;
  onUpdate: (id: string, patch: Partial<MarkupMark>) => void;
  onDelete: (id: string) => void;
  /** The active tool, so the defaults panel can explain what it will draw. */
  tool: MarkupTool;
  /** Total marks across the document. */
  total: number;
  disabled?: boolean;
}

const FONT_OPTIONS: { id: FontFamily; label: string }[] = [
  { id: "helvetica", label: "Sans" },
  { id: "times", label: "Serif" },
  { id: "courier", label: "Mono" },
];

const ALIGN_OPTIONS: { id: TextAlign; label: string }[] = [
  { id: "left", label: "⇤" },
  { id: "center", label: "↔" },
  { id: "right", label: "⇥" },
];

function kindUsesFill(kind: string): boolean {
  return kind === "rect" || kind === "ellipse";
}

function kindUsesStroke(kind: string): boolean {
  return (
    kind === "rect" ||
    kind === "ellipse" ||
    kind === "line" ||
    kind === "arrow" ||
    kind === "underline" ||
    kind === "strikeout" ||
    kind === "freehand"
  );
}

function kindUsesText(kind: string): boolean {
  return kind === "text";
}

export function MarkupInspector({
  selected,
  style,
  onStyleChange,
  onUpdate,
  onDelete,
  tool,
  total,
  disabled,
}: MarkupInspectorProps) {
  const kind = selected ? selected.kind : null;

  // Which colour slot are we editing? The mark's own colour when selected,
  // otherwise the default that the next mark will inherit.
  const color = selected ? (selected.color ?? style.color) : style.color;
  const fill = selected ? (selected.fill ?? null) : style.fill;
  const strokeWidth = selected ? (selected.strokeWidth ?? style.strokeWidth) : style.strokeWidth;
  const opacity = selected ? (selected.opacity ?? style.opacity) : style.opacity;

  function setColor(value: string) {
    if (selected) onUpdate(selected.id, { color: value });
    else onStyleChange({ color: value });
  }
  function setFill(value: string | null) {
    if (selected) onUpdate(selected.id, { fill: value });
    else onStyleChange({ fill: value });
  }
  function setStrokeWidth(value: number) {
    if (selected) onUpdate(selected.id, { strokeWidth: value });
    else onStyleChange({ strokeWidth: value });
  }
  function setOpacity(value: number) {
    if (selected) onUpdate(selected.id, { opacity: value });
    else onStyleChange({ opacity: value });
  }

  const showColor =
    selected === null
      ? tool !== "select" && tool !== "whiteout" && tool !== "image" && tool !== "signature"
      : kind !== "whiteout" && kind !== "image" && kind !== "link";

  const showFill = kind ? kindUsesFill(kind) : tool === "rect" || tool === "ellipse";
  const showStroke = kind ? kindUsesStroke(kind) : ["rect", "ellipse", "line", "arrow", "underline", "strikeout", "draw"].includes(tool);
  const showText = kind ? kindUsesText(kind) : tool === "text";
  const showOpacity = kind
    ? kind === "highlight" || kind === "whiteout" || kind === "rect" || kind === "ellipse"
    : ["highlight", "rect", "ellipse"].includes(tool);

  return (
    <div className="mk-inspector">
      <div className="mk-inspector__head">
        <strong>{selected ? "Selected mark" : "Defaults"}</strong>
        <span className="mk-inspector__count">{total} mark{total === 1 ? "" : "s"}</span>
      </div>

      {!selected && (
        <p className="mk-inspector__hint">
          {tool === "select"
            ? "Click a mark on the page to edit it, or pick a tool to add something new."
            : toolToKind(tool) === "image" || tool === "signature"
              ? "Click the page to place it."
              : "Drag on the page to draw. These settings apply to the next mark you add."}
        </p>
      )}

      {selected && kind === "text" && (
        <div className="mk-inspector__row">
          <label htmlFor="mk-text">Text</label>
          <textarea
            id="mk-text"
            rows={3}
            value={selected.text ?? ""}
            disabled={disabled}
            onChange={(event) => onUpdate(selected.id, { text: event.target.value })}
          />
        </div>
      )}

      {showText && (
        <div className="mk-inspector__grid">
          <div className="mk-inspector__row">
            <label htmlFor="mk-font">Font</label>
            <select
              id="mk-font"
              value={selected ? (selected.font ?? style.font) : style.font}
              disabled={disabled}
              onChange={(event) => {
                const value = event.target.value as FontFamily;
                if (selected) onUpdate(selected.id, { font: value });
                else onStyleChange({ font: value });
              }}
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div className="mk-inspector__row">
            <label htmlFor="mk-size">Size</label>
            <input
              id="mk-size"
              type="number"
              min={4}
              max={288}
              value={selected ? (selected.fontSize ?? style.fontSize) : style.fontSize}
              disabled={disabled}
              onChange={(event) => {
                const value = Number(event.target.value) || 14;
                if (selected) onUpdate(selected.id, { fontSize: value });
                else onStyleChange({ fontSize: value });
              }}
            />
          </div>
          <div className="mk-inspector__row mk-inspector__row--inline">
            <button
              type="button"
              className={cx("mk-toggle", (selected ? selected.bold : style.bold) && "mk-toggle--on")}
              aria-pressed={selected ? selected.bold : style.bold}
              disabled={disabled}
              onClick={() => {
                if (selected) onUpdate(selected.id, { bold: !selected.bold });
                else onStyleChange({ bold: !style.bold });
              }}
            >
              B
            </button>
            <button
              type="button"
              className={cx("mk-toggle", (selected ? selected.italic : style.italic) && "mk-toggle--on")}
              aria-pressed={selected ? selected.italic : style.italic}
              disabled={disabled}
              onClick={() => {
                if (selected) onUpdate(selected.id, { italic: !selected.italic });
                else onStyleChange({ italic: !style.italic });
              }}
            >
              I
            </button>
            <div className="mk-segment" role="group" aria-label="Alignment">
              {ALIGN_OPTIONS.map((option) => {
                const active = (selected ? selected.align : style.align) === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={cx("mk-segment__btn", active && "mk-segment__btn--on")}
                    aria-pressed={active}
                    disabled={disabled}
                    onClick={() => {
                      if (selected) onUpdate(selected.id, { align: option.id });
                      else onStyleChange({ align: option.id });
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {(showColor || showFill || showStroke || showOpacity) && (
        <div className="mk-inspector__grid">
          {showColor && (
            <div className="mk-inspector__row">
              <label htmlFor="mk-color">Colour</label>
              <input
                id="mk-color"
                type="color"
                value={color}
                disabled={disabled}
                onChange={(event) => setColor(event.target.value)}
              />
            </div>
          )}

          {showFill && (
            <div className="mk-inspector__row">
              <label htmlFor="mk-fill">Fill</label>
              <div className="mk-fill">
                <input
                  id="mk-fill"
                  type="color"
                  value={fill ?? "#0b6e4f"}
                  disabled={disabled || fill === null}
                  onChange={(event) => setFill(event.target.value)}
                />
                <button
                  type="button"
                  className={cx("mk-toggle", fill === null && "mk-toggle--on")}
                  aria-pressed={fill === null}
                  disabled={disabled}
                  onClick={() => setFill(fill === null ? "#0b6e4f" : null)}
                >
                  {fill === null ? "None" : "Off"}
                </button>
              </div>
            </div>
          )}

          {showStroke && (
            <div className="mk-inspector__row">
              <label htmlFor="mk-stroke">
                Weight <span className="mk-inspector__val">{strokeWidth.toFixed(1)}pt</span>
              </label>
              <input
                id="mk-stroke"
                type="range"
                min={0}
                max={24}
                step={0.5}
                value={strokeWidth}
                disabled={disabled}
                onChange={(event) => setStrokeWidth(Number(event.target.value))}
              />
            </div>
          )}

          {showOpacity && (
            <div className="mk-inspector__row">
              <label htmlFor="mk-opacity">
                Opacity <span className="mk-inspector__val">{Math.round(opacity * 100)}%</span>
              </label>
              <input
                id="mk-opacity"
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={opacity}
                disabled={disabled}
                onChange={(event) => setOpacity(Number(event.target.value))}
              />
            </div>
          )}
        </div>
      )}

      {selected && selected.kind === "link" && (
        <div className="mk-inspector__grid">
          <div className="mk-inspector__row">
            <label htmlFor="mk-url">Link to</label>
            <input
              id="mk-url"
              type="text"
              placeholder="https://example.com"
              value={selected.url ?? ""}
              disabled={disabled}
              onChange={(event) => onUpdate(selected.id, { url: event.target.value, linkPage: undefined })}
            />
          </div>
          <div className="mk-inspector__row">
            <label htmlFor="mk-page">…or page</label>
            <input
              id="mk-page"
              type="number"
              min={1}
              placeholder="e.g. 2"
              value={selected.linkPage ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const value = event.target.value;
                onUpdate(selected.id, {
                  linkPage: value ? Number(value) : undefined,
                  url: "",
                });
              }}
            />
          </div>
        </div>
      )}

      <div className="mk-inspector__actions">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={!selected || disabled}
          onClick={() => selected && onDelete(selected.id)}
        >
          🗑 Delete mark
        </button>
      </div>
    </div>
  );
}
