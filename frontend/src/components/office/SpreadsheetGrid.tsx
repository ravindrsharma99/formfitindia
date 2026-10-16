import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import "../../styles/sheet-format.css";
import { cx } from "../../utils/cx";
import {
  columnLabel,
  type CellGrid,
  type CellStyle,
  type CellStyleMap,
  type CellValue,
} from "./shared";

interface SpreadsheetGridProps {
  rows: CellGrid;
  onChange: (rows: CellGrid) => void;
  /** Accessible label for the grid region. */
  ariaLabel?: string;
  /** Sparse cell formatting keyed by 0-based `"row,col"`. */
  styles?: CellStyleMap;
  /** When provided, the formatting toolbar is shown and edits are reported. */
  onStylesChange?: (styles: CellStyleMap) => void;
  /** Explicit column widths in pixels; `null` means "auto". */
  colWidths?: (number | null)[];
  onColWidthsChange?: (widths: (number | null)[]) => void;
  /** Number of leading rows/columns pinned while scrolling. */
  frozenRows?: number;
  frozenCols?: number;
}

const ROW_HEIGHT = 30;
const HEADER_HEIGHT = 28;
const ROW_HEADER_WIDTH = 44;
/** Fallback column width, matching the CSS `min-width` on a cell. */
const DEFAULT_COL_WIDTH = 96;
/** Extra rows rendered above and below the visible window. */
const WINDOW_BUFFER = 8;
/** Above this many cells we only render a window of rows. */
const VIRTUAL_THRESHOLD = 4000;
const ESTIMATED_VIEWPORT_PX = 560;
const MIN_COL_WIDTH = 48;
const MAX_COL_WIDTH = 800;
const MIN_FONT_SIZE = 6;
const MAX_FONT_SIZE = 96;

const NUMBER_FORMATS: Array<{ label: string; value: string }> = [
  { label: "General", value: "" },
  { label: "Number 0.00", value: "0.00" },
  { label: "Currency ₹#,##0.00", value: "₹#,##0.00" },
  { label: "Percent 0.00%", value: "0.00%" },
  { label: "Date dd/mm/yyyy", value: "dd/mm/yyyy" },
  { label: "Text @", value: "@" },
];

function toText(value: CellValue): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

function parseCellKey(key: string): { row: number; col: number } | null {
  const [rawRow, rawCol] = key.split(",");
  const row = Number(rawRow);
  const col = Number(rawCol);
  if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0) return null;
  return { row, col };
}

/** Drop empty fields so the persisted map stays sparse. */
function cleanStyle(style: CellStyle): CellStyle | null {
  const out: CellStyle = {};
  if (style.bold) out.bold = true;
  if (style.italic) out.italic = true;
  if (style.underline) out.underline = true;
  if (style.font_size) out.font_size = style.font_size;
  if (style.color) out.color = style.color;
  if (style.fill) out.fill = style.fill;
  if (style.align) out.align = style.align;
  if (style.valign) out.valign = style.valign;
  if (style.number_format) out.number_format = style.number_format;
  return Object.keys(out).length ? out : null;
}

/** Translate a stored cell style into inline CSS for the cell input. */
function styleToCss(style?: CellStyle): React.CSSProperties {
  if (!style) return {};
  const css: React.CSSProperties = {};
  if (style.bold) css.fontWeight = 700;
  if (style.italic) css.fontStyle = "italic";
  if (style.underline) css.textDecoration = "underline";
  if (style.font_size) css.fontSize = `${style.font_size}pt`;
  if (style.color) css.color = style.color;
  if (style.fill) css.background = style.fill;
  if (style.align) css.textAlign = style.align;
  if (style.valign) css.verticalAlign = style.valign;
  return css;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Convert an Excel serial date (1899-12-30 epoch) to a JS Date. */
function excelSerialToDate(serial: number): Date | null {
  if (!Number.isFinite(serial)) return null;
  const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Render a cell's value according to its number format. Only the formats the
 * toolbar offers (plus `@`) are handled; anything else falls back to the raw
 * value so imported custom formats are never mangled.
 */
function formatCellText(raw: string, style?: CellStyle): string {
  const format = style?.number_format;
  if (!format || format === "@" || raw === "") return raw;

  const numeric = Number(raw);
  const isNumeric = Number.isFinite(numeric);

  switch (format) {
    case "0.00":
      return isNumeric ? numeric.toFixed(2) : raw;
    case "₹#,##0.00":
      return isNumeric
        ? `₹${numeric.toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}`
        : raw;
    case "0.00%":
      return isNumeric ? `${(numeric * 100).toFixed(2)}%` : raw;
    case "dd/mm/yyyy": {
      const date = isNumeric ? excelSerialToDate(numeric) : new Date(raw);
      if (!date || Number.isNaN(date.getTime())) return raw;
      return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`;
    }
    default:
      return raw;
  }
}

/** Move every style key through `move`, dropping entries moved to null. */
function shiftStyles(
  styles: CellStyleMap,
  move: (row: number, col: number) => { row: number; col: number } | null,
): CellStyleMap {
  const next: CellStyleMap = {};
  for (const [key, value] of Object.entries(styles)) {
    const parsed = parseCellKey(key);
    if (!parsed) continue;
    const moved = move(parsed.row, parsed.col);
    if (!moved) continue;
    const cleaned = cleanStyle(value);
    if (cleaned) next[cellKey(moved.row, moved.col)] = cleaned;
  }
  return next;
}

function clampFontSize(value: string): number | null {
  const parsed = Number(value);
  if (value.trim() === "" || !Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(parsed)));
}

function clampColWidth(value: string): number | null {
  const parsed = Number(value);
  if (value.trim() === "" || !Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, Math.round(parsed)));
}

/**
 * A lightweight, dependency-free spreadsheet grid. It renders an editable table
 * with a sticky header/row-number column, a formula bar for the active cell and
 * a small toolbar for structural edits. Large sheets are windowed by row so the
 * DOM stays small, while the full data model is always handed back on change.
 *
 * When `onStylesChange` is supplied a formatting toolbar appears and the grid
 * supports a rectangular selection (shift-click or drag) that formatting is
 * applied to. Styles are reflected live in every cell.
 */
export function SpreadsheetGrid({
  rows,
  onChange,
  ariaLabel = "Spreadsheet grid",
  styles,
  onStylesChange,
  colWidths,
  onColWidthsChange,
  frozenRows = 0,
  frozenCols = 0,
}: SpreadsheetGridProps) {
  const [active, setActive] = useState({ row: 0, col: 0 });
  const [anchor, setAnchor] = useState({ row: 0, col: 0 });
  const [editing, setEditing] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(false);
  const dragging = useRef(false);
  const editSnapshot = useRef<CellValue>("");
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const totalRows = rows.length;
  const cols = useMemo(
    () => rows.reduce((max, row) => Math.max(max, row.length), 0) || 1,
    [rows],
  );

  // Keep the selection inside the bounds when rows/columns are removed.
  useEffect(() => {
    const clamp = (pos: { row: number; col: number }) => {
      const row = Math.min(pos.row, Math.max(0, totalRows - 1));
      const col = Math.min(pos.col, Math.max(0, cols - 1));
      return row === pos.row && col === pos.col ? pos : { row, col };
    };
    setActive(clamp);
    setAnchor(clamp);
  }, [totalRows, cols]);

  const columnIndexes = useMemo(() => Array.from({ length: cols }, (_, i) => i), [cols]);
  const activeRefLabel = `${columnLabel(active.col)}${active.row + 1}`;

  const range = useMemo(
    () => ({
      minRow: Math.min(anchor.row, active.row),
      maxRow: Math.max(anchor.row, active.row),
      minCol: Math.min(anchor.col, active.col),
      maxCol: Math.max(anchor.col, active.col),
    }),
    [anchor, active],
  );
  const isRange = range.minRow !== range.maxRow || range.minCol !== range.maxCol;
  const selectionLabel = isRange
    ? `${columnLabel(range.minCol)}${range.minRow + 1}:${columnLabel(range.maxCol)}${range.maxRow + 1}`
    : activeRefLabel;

  const frozenRowCount = Math.max(0, Math.min(frozenRows, totalRows));
  const frozenColCount = Math.max(0, Math.min(frozenCols, cols));
  const frozenIndexes = useMemo(
    () => Array.from({ length: frozenRowCount }, (_, i) => i),
    [frozenRowCount],
  );

  const virtual = totalRows * cols > VIRTUAL_THRESHOLD;
  let startRow = 0;
  let endRow = totalRows;
  if (virtual) {
    const visible = Math.ceil(ESTIMATED_VIEWPORT_PX / ROW_HEIGHT);
    startRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - WINDOW_BUFFER);
    endRow = Math.min(totalRows, startRow + visible + WINDOW_BUFFER * 2);
    // Always keep the active row in the window so keyboard navigation works.
    if (active.row < startRow) startRow = active.row;
    if (active.row >= endRow) endRow = Math.min(totalRows, active.row + 1);
  }
  // Frozen rows are always mounted (and never duplicated in the window) so they
  // can stay pinned at the top while the rest of the sheet scrolls.
  const windowRows: number[] = [];
  for (let r = Math.max(startRow, frozenRowCount); r < endRow; r += 1) windowRows.push(r);
  const padTop = virtual ? Math.max(0, startRow - frozenRowCount) * ROW_HEIGHT : 0;
  const padBottom = virtual ? Math.max(0, (totalRows - endRow) * ROW_HEIGHT) : 0;

  function frozenRowTop(row: number): number | undefined {
    return row < frozenRowCount ? HEADER_HEIGHT + row * ROW_HEIGHT : undefined;
  }

  function frozenColLeft(col: number): number | undefined {
    if (col >= frozenColCount) return undefined;
    let left = ROW_HEADER_WIDTH;
    for (let i = 0; i < col; i += 1) left += colWidths?.[i] ?? DEFAULT_COL_WIDTH;
    return left;
  }

  function inRange(row: number, col: number): boolean {
    return (
      onStylesChange !== undefined &&
      row >= range.minRow &&
      row <= range.maxRow &&
      col >= range.minCol &&
      col <= range.maxCol
    );
  }

  // Focus the active cell after keyboard navigation moves the selection.
  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    const input = containerRef.current?.querySelector<HTMLInputElement>(
      `input[data-cell="${active.row}-${active.col}"]`,
    );
    if (input) {
      input.focus();
      input.select();
    }
  }, [active, startRow, endRow]);

  // Finish a drag-select when the mouse is released anywhere on the page.
  useEffect(() => {
    function handleUp() {
      if (!dragging.current) return;
      dragging.current = false;
      const input = containerRef.current?.querySelector<HTMLInputElement>(
        `input[data-cell="${activeRef.current.row}-${activeRef.current.col}"]`,
      );
      input?.focus();
    }
    window.addEventListener("mouseup", handleUp);
    return () => window.removeEventListener("mouseup", handleUp);
  }, []);

  const moveTo = useCallback(
    (row: number, col: number) => {
      const nextRow = Math.max(0, Math.min(totalRows - 1, row));
      const nextCol = Math.max(0, Math.min(cols - 1, col));
      setAnchor({ row: nextRow, col: nextCol });
      if (activeRef.current.row === nextRow && activeRef.current.col === nextCol) return;
      pendingFocus.current = true;
      setActive({ row: nextRow, col: nextCol });
    },
    [totalRows, cols],
  );

  const updateCell = useCallback(
    (row: number, col: number, value: string) => {
      if (row < 0 || row >= rows.length) return;
      const next = rows.slice();
      const source = rows[row] ?? [];
      const nextRow = source.slice();
      while (nextRow.length <= col) nextRow.push("");
      nextRow[col] = value;
      next[row] = nextRow;
      onChange(next);
    },
    [rows, onChange],
  );

  const applyStyle = useCallback(
    (patch: Partial<CellStyle>) => {
      if (!onStylesChange) return;
      const next: CellStyleMap = { ...(styles ?? {}) };
      for (let r = range.minRow; r <= range.maxRow; r += 1) {
        for (let c = range.minCol; c <= range.maxCol; c += 1) {
          const key = cellKey(r, c);
          const merged = cleanStyle({ ...(next[key] ?? {}), ...patch });
          if (merged) next[key] = merged;
          else delete next[key];
        }
      }
      onStylesChange(next);
    },
    [onStylesChange, styles, range],
  );

  const clearFormatting = useCallback(() => {
    if (!onStylesChange) return;
    const next: CellStyleMap = { ...(styles ?? {}) };
    for (let r = range.minRow; r <= range.maxRow; r += 1) {
      for (let c = range.minCol; c <= range.maxCol; c += 1) {
        delete next[cellKey(r, c)];
      }
    }
    onStylesChange(next);
  }, [onStylesChange, styles, range]);

  const setActiveColumnWidth = useCallback(
    (width: number | null) => {
      if (!onColWidthsChange) return;
      const next = [...(colWidths ?? [])];
      while (next.length <= activeRef.current.col) next.push(null);
      next[activeRef.current.col] = width;
      onColWidthsChange(next);
    },
    [onColWidthsChange, colWidths],
  );

  const addRow = useCallback(() => {
    const at = activeRef.current.row;
    const next = rows.slice();
    next.splice(at, 0, new Array(cols).fill(""));
    onChange(next);
    if (onStylesChange) {
      onStylesChange(shiftStyles(styles ?? {}, (row, col) => ({ row: row >= at ? row + 1 : row, col })));
    }
  }, [rows, cols, onChange, onStylesChange, styles]);

  const deleteRow = useCallback(() => {
    if (rows.length <= 1) return;
    const at = activeRef.current.row;
    const next = rows.slice();
    next.splice(at, 1);
    onChange(next);
    if (onStylesChange) {
      onStylesChange(
        shiftStyles(styles ?? {}, (row, col) => (row === at ? null : { row: row > at ? row - 1 : row, col })),
      );
    }
    moveTo(Math.min(at, next.length - 1), activeRef.current.col);
  }, [rows, moveTo, onChange, onStylesChange, styles]);

  const addColumn = useCallback(() => {
    const at = activeRef.current.col;
    if (rows.length === 0) {
      onChange([new Array(cols).fill("")]);
    } else {
      onChange(
        rows.map((row) => {
          const next = row.slice();
          next.splice(at, 0, "");
          return next;
        }),
      );
    }
    if (onStylesChange) {
      onStylesChange(shiftStyles(styles ?? {}, (row, col) => ({ row, col: col >= at ? col + 1 : col })));
    }
    if (onColWidthsChange && colWidths) {
      const next = colWidths.slice();
      next.splice(at, 0, null);
      onColWidthsChange(next);
    }
  }, [rows, cols, onChange, onStylesChange, onColWidthsChange, styles, colWidths]);

  const deleteColumn = useCallback(() => {
    if (cols <= 1) return;
    const at = activeRef.current.col;
    onChange(
      rows.map((row) => {
        const next = row.slice();
        next.splice(at, 1);
        return next;
      }),
    );
    if (onStylesChange) {
      onStylesChange(
        shiftStyles(styles ?? {}, (row, col) => (col === at ? null : { row, col: col > at ? col - 1 : col })),
      );
    }
    if (onColWidthsChange && colWidths) {
      const next = colWidths.slice();
      next.splice(at, 1);
      onColWidthsChange(next);
    }
    moveTo(activeRef.current.row, Math.min(at, cols - 2));
  }, [rows, cols, moveTo, onChange, onStylesChange, onColWidthsChange, styles, colWidths]);

  function handleCellMouseDown(event: React.MouseEvent<HTMLInputElement>, row: number, col: number) {
    dragging.current = true;
    if (event.shiftKey) {
      // Extend the range from wherever the active cell was.
      setAnchor(activeRef.current);
      pendingFocus.current = true;
    } else {
      setAnchor({ row, col });
      setEditing(cellKey(row, col));
    }
    setActive({ row, col });
  }

  function handleCellMouseEnter(row: number, col: number) {
    if (!dragging.current) return;
    setActive({ row, col });
  }

  function handleCellKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
    row: number,
    col: number,
  ) {
    switch (event.key) {
      case "Enter":
        event.preventDefault();
        moveTo(row + 1, col);
        break;
      case "Tab":
        event.preventDefault();
        moveTo(row, col + (event.shiftKey ? -1 : 1));
        break;
      case "Escape":
        event.preventDefault();
        updateCell(row, col, toText(editSnapshot.current));
        break;
      case "ArrowUp":
        event.preventDefault();
        moveTo(row - 1, col);
        break;
      case "ArrowDown":
        event.preventDefault();
        moveTo(row + 1, col);
        break;
      case "ArrowLeft": {
        const el = event.currentTarget;
        if (el.selectionStart === 0 && el.selectionEnd === 0) {
          event.preventDefault();
          moveTo(row, col - 1);
        }
        break;
      }
      case "ArrowRight": {
        const el = event.currentTarget;
        if (el.selectionStart === el.value.length && el.selectionEnd === el.value.length) {
          event.preventDefault();
          moveTo(row, col + 1);
        }
        break;
      }
      default:
        break;
    }
  }

  const activeStyle = styles?.[cellKey(active.row, active.col)] ?? {};
  const numberFormatValue = NUMBER_FORMATS.some(
    (option) => option.value === (activeStyle.number_format ?? ""),
  )
    ? activeStyle.number_format ?? ""
    : "";

  function renderRow(r: number) {
    const rowTop = frozenRowTop(r);
    const rowFrozen = rowTop !== undefined;
    return (
      <tr key={r} className={cx(rowFrozen && "sheet-grid__row--frozen")}>
        <th
          scope="row"
          className={cx("sheet-grid__rownum", r === active.row && "sheet-grid__head--active")}
          style={rowFrozen ? { top: rowTop, zIndex: 2 } : undefined}
        >
          {r + 1}
        </th>
        {columnIndexes.map((c) => {
          const key = cellKey(r, c);
          const style = styles?.[key];
          const selected = inRange(r, c);
          const isActive = r === active.row && c === active.col;
          const raw = toText(rows[r]?.[c]);
          const width = colWidths?.[c];
          const left = frozenColLeft(c);
          const cellStyle = styleToCss(style);
          const tdStyle: React.CSSProperties = {};
          if (rowFrozen) {
            tdStyle.position = "sticky";
            tdStyle.top = `${rowTop}px`;
            tdStyle.zIndex = 1;
          }
          if (width) {
            tdStyle.width = `${width}px`;
            tdStyle.minWidth = `${width}px`;
          }
          if (left !== undefined) {
            tdStyle.position = "sticky";
            tdStyle.left = `${left}px`;
            tdStyle.zIndex = 1;
          }
          return (
            <td
              key={c}
              className={cx(
                "sheet-grid__cell",
                selected && "sheet-grid__cell--selected",
                onStylesChange !== undefined && isActive && "sheet-grid__cell--active",
              )}
              style={Object.keys(tdStyle).length ? tdStyle : undefined}
            >
              <input
                type="text"
                className={cx(
                  "sheet-grid__cell-input",
                  typeof rows[r]?.[c] === "number" && "sheet-grid__cell-input--num",
                )}
                style={cellStyle}
                data-cell={key}
                aria-label={`Cell ${columnLabel(c)}${r + 1}`}
                value={editing === key ? raw : formatCellText(raw, style)}
                onFocus={() => {
                  editSnapshot.current = rows[r]?.[c] ?? "";
                  setEditing(key);
                }}
                onBlur={() => setEditing((prev) => (prev === key ? null : prev))}
                onChange={(event) => updateCell(r, c, event.target.value)}
                onKeyDown={(event) => handleCellKeyDown(event, r, c)}
                onMouseDown={(event) => handleCellMouseDown(event, r, c)}
                onMouseEnter={() => handleCellMouseEnter(r, c)}
              />
            </td>
          );
        })}
      </tr>
    );
  }

  return (
    <div className="sheet-editor">
      {onStylesChange && (
        <div className="sheet-format-bar" role="toolbar" aria-label="Cell formatting">
          <div className="sheet-format-group">
            <button
              type="button"
              className={cx("sheet-format-btn", activeStyle.bold && "is-active")}
              aria-label="Bold"
              title="Bold"
              aria-pressed={Boolean(activeStyle.bold)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applyStyle({ bold: !activeStyle.bold })}
            >
              <strong>B</strong>
            </button>
            <button
              type="button"
              className={cx("sheet-format-btn", activeStyle.italic && "is-active")}
              aria-label="Italic"
              title="Italic"
              aria-pressed={Boolean(activeStyle.italic)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applyStyle({ italic: !activeStyle.italic })}
            >
              <em>I</em>
            </button>
            <button
              type="button"
              className={cx("sheet-format-btn", activeStyle.underline && "is-active")}
              aria-label="Underline"
              title="Underline"
              aria-pressed={Boolean(activeStyle.underline)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applyStyle({ underline: !activeStyle.underline })}
            >
              <span style={{ textDecoration: "underline" }}>U</span>
            </button>
          </div>

          <div className="sheet-format-group">
            <label className="sheet-format-field">
              <span className="sr-only">Font size in points</span>
              <input
                key={`size-${active.row}-${active.col}`}
                type="number"
                className="sheet-format-size"
                min={MIN_FONT_SIZE}
                max={MAX_FONT_SIZE}
                step={1}
                placeholder="Size"
                aria-label="Font size in points"
                defaultValue={activeStyle.font_size ?? ""}
                onBlur={(event) => applyStyle({ font_size: clampFontSize(event.target.value) })}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyStyle({ font_size: clampFontSize(event.currentTarget.value) });
                  }
                }}
              />
            </label>
          </div>

          <div className="sheet-format-group">
            <label className="sheet-format-swatch" title="Text colour">
              <span
                aria-hidden="true"
                className="sheet-format-swatch__label"
                style={{ color: activeStyle.color ?? "inherit" }}
              >
                A
              </span>
              <input
                type="color"
                aria-label="Text colour"
                value={activeStyle.color ?? "#000000"}
                onChange={(event) => applyStyle({ color: event.target.value })}
              />
            </label>
            <button
              type="button"
              className="sheet-format-btn sheet-format-btn--icon"
              aria-label="Clear text colour"
              title="Clear text colour"
              onClick={() => applyStyle({ color: null })}
            >
              ⌫
            </button>
            <label className="sheet-format-swatch" title="Fill colour">
              <span
                aria-hidden="true"
                className="sheet-format-swatch__label sheet-format-swatch__label--fill"
                style={{ background: activeStyle.fill ?? "transparent" }}
              >
                ▩
              </span>
              <input
                type="color"
                aria-label="Fill colour"
                value={activeStyle.fill ?? "#ffffff"}
                onChange={(event) => applyStyle({ fill: event.target.value })}
              />
            </label>
            <button
              type="button"
              className="sheet-format-btn sheet-format-btn--icon"
              aria-label="Clear fill colour"
              title="Clear fill colour"
              onClick={() => applyStyle({ fill: null })}
            >
              ⌫
            </button>
          </div>

          <div className="sheet-format-group" aria-label="Horizontal alignment">
            {(["left", "center", "right"] as const).map((align) => (
              <button
                key={align}
                type="button"
                className={cx("sheet-format-btn", activeStyle.align === align && "is-active")}
                aria-label={`Align ${align}`}
                title={`Align ${align}`}
                aria-pressed={activeStyle.align === align}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyStyle({ align })}
              >
                {align === "left" ? "⯇" : align === "center" ? "≡" : "⯈"}
              </button>
            ))}
          </div>

          <div className="sheet-format-group" aria-label="Vertical alignment">
            {(["top", "middle", "bottom"] as const).map((valign) => (
              <button
                key={valign}
                type="button"
                className={cx("sheet-format-btn", activeStyle.valign === valign && "is-active")}
                aria-label={`Align ${valign}`}
                title={`Align ${valign}`}
                aria-pressed={activeStyle.valign === valign}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyStyle({ valign })}
              >
                {valign === "top" ? "⤒" : valign === "middle" ? "⇕" : "⤓"}
              </button>
            ))}
          </div>

          <div className="sheet-format-group">
            <label className="sheet-format-field">
              <span className="sr-only">Number format</span>
              <select
                className="sheet-format-number"
                aria-label="Number format"
                value={numberFormatValue}
                onChange={(event) => applyStyle({ number_format: event.target.value || null })}
              >
                {NUMBER_FORMATS.map((option) => (
                  <option key={option.label} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="sheet-format-group">
            <label className="sheet-format-field">
              <span className="sheet-format-field__label" title={`Width of column ${columnLabel(active.col)}`}>
                ⬌
              </span>
              <input
                key={`width-${active.col}`}
                type="number"
                className="sheet-format-width"
                min={MIN_COL_WIDTH}
                max={MAX_COL_WIDTH}
                step={8}
                placeholder="Width"
                aria-label={`Width of column ${columnLabel(active.col)}`}
                defaultValue={colWidths?.[active.col] ?? ""}
                onBlur={(event) => setActiveColumnWidth(clampColWidth(event.target.value))}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    setActiveColumnWidth(clampColWidth(event.currentTarget.value));
                  }
                }}
              />
            </label>
          </div>

          <button
            type="button"
            className="sheet-format-btn sheet-format-btn--wide"
            title="Clear formatting"
            onClick={clearFormatting}
          >
            Clear formatting
          </button>

          <span className="sheet-format-ref" aria-live="polite">
            {selectionLabel}
          </span>
        </div>
      )}

      <div className="sheet-toolbar" role="toolbar" aria-label="Grid actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={addRow}>
          + Row
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={deleteRow}
          disabled={totalRows <= 1}
        >
          − Row
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={addColumn}>
          + Column
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={deleteColumn}
          disabled={cols <= 1}
        >
          − Column
        </button>
        <span className="sheet-toolbar__ref" aria-live="polite">
          {selectionLabel}
        </span>
      </div>

      <div className="sheet-formula">
        <span className="sheet-formula__ref" aria-hidden="true">
          {activeRefLabel}
        </span>
        <input
          className="sheet-formula__input"
          type="text"
          aria-label={`Formula bar for cell ${activeRefLabel}`}
          value={toText(rows[active.row]?.[active.col])}
          onFocus={() => {
            editSnapshot.current = rows[active.row]?.[active.col] ?? "";
          }}
          onChange={(event) => updateCell(active.row, active.col, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              moveTo(active.row + 1, active.col);
            }
          }}
        />
      </div>

      <div
        className="sheet-grid"
        ref={containerRef}
        role="region"
        aria-label={ariaLabel}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <table>
          <thead>
            <tr>
              <th className="sheet-grid__corner" scope="col" />
              {columnIndexes.map((c) => {
                const left = frozenColLeft(c);
                return (
                  <th
                    key={c}
                    scope="col"
                    className={cx(
                      c === active.col && "sheet-grid__head--active",
                      left !== undefined && "sheet-grid__head--frozen",
                    )}
                    style={left !== undefined ? { left, zIndex: 4 } : undefined}
                  >
                    {columnLabel(c)}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {frozenIndexes.map((r) => renderRow(r))}
            {padTop > 0 && (
              <tr aria-hidden="true">
                <td className="sheet-grid__spacer" colSpan={cols + 1} style={{ height: padTop }} />
              </tr>
            )}
            {windowRows.map((r) => renderRow(r))}
            {padBottom > 0 && (
              <tr aria-hidden="true">
                <td className="sheet-grid__spacer" colSpan={cols + 1} style={{ height: padBottom }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
