import { useCallback, useEffect, useRef, useState } from "react";

import { cx } from "../../utils/cx";

interface RichTextEditorProps {
  /** Initial HTML. Only applied when `documentKey` changes. */
  value: string;
  /** Reports the editor's current innerHTML on every change. */
  onChange: (html: string) => void;
  /** Change this whenever a new document is loaded to reset the surface. */
  documentKey: string | number;
}

interface Marks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeThrough: boolean;
}

const BLOCKS = [
  { label: "Paragraph", value: "p" },
  { label: "Heading 1", value: "h1" },
  { label: "Heading 2", value: "h2" },
  { label: "Heading 3", value: "h3" },
];

const EMPTY_MARKS: Marks = {
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
};

/**
 * A dependency-free rich text editor built on a contentEditable surface and the
 * browser's `execCommand` API. The surface is intentionally uncontrolled after
 * it is populated from `value`, which keeps the caret stable while typing.
 */
export function RichTextEditor({ value, onChange, documentKey }: RichTextEditorProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<Marks>(EMPTY_MARKS);
  const [block, setBlock] = useState("p");

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    surface.innerHTML = value;
    setMarks(EMPTY_MARKS);
    setBlock("p");
    // Only (re)initialise when a new document is loaded — never on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentKey]);

  const sync = useCallback(() => {
    onChange(surfaceRef.current?.innerHTML ?? "");
    try {
      setMarks({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
        strikeThrough: document.queryCommandState("strikeThrough"),
      });
      const currentBlock = String(document.queryCommandValue("formatBlock") || "")
        .toLowerCase()
        .replace(/[<>]/g, "");
      if (currentBlock) setBlock(currentBlock);
    } catch {
      // queryCommand* can throw when there is no live selection; ignore.
    }
  }, [onChange]);

  const exec = useCallback(
    (command: string, argument?: string) => {
      surfaceRef.current?.focus();
      document.execCommand(command, false, argument);
      sync();
    },
    [sync],
  );

  return (
    <div className="rt-editor">
      <div className="rt-toolbar" role="toolbar" aria-label="Text formatting">
        <button
          type="button"
          className={cx(marks.bold && "is-active")}
          aria-label="Bold"
          title="Bold (Ctrl+B)"
          aria-pressed={marks.bold}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("bold")}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className={cx(marks.italic && "is-active")}
          aria-label="Italic"
          title="Italic (Ctrl+I)"
          aria-pressed={marks.italic}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("italic")}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          className={cx(marks.underline && "is-active")}
          aria-label="Underline"
          title="Underline (Ctrl+U)"
          aria-pressed={marks.underline}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("underline")}
        >
          <span style={{ textDecoration: "underline" }}>U</span>
        </button>
        <button
          type="button"
          className={cx(marks.strikeThrough && "is-active")}
          aria-label="Strikethrough"
          title="Strikethrough"
          aria-pressed={marks.strikeThrough}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("strikeThrough")}
        >
          <span style={{ textDecoration: "line-through" }}>S</span>
        </button>

        <span className="rt-toolbar__sep" aria-hidden="true" />

        <label className="rt-toolbar__select">
          <span className="sr-only">Paragraph style</span>
          <select
            aria-label="Paragraph style"
            value={BLOCKS.some((b) => b.value === block) ? block : "p"}
            onChange={(event) => exec("formatBlock", `<${event.target.value}>`)}
          >
            {BLOCKS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </label>

        <span className="rt-toolbar__sep" aria-hidden="true" />

        <button
          type="button"
          aria-label="Bulleted list"
          title="Bulleted list"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("insertUnorderedList")}
        >
          • List
        </button>
        <button
          type="button"
          aria-label="Numbered list"
          title="Numbered list"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("insertOrderedList")}
        >
          1. List
        </button>

        <span className="rt-toolbar__sep" aria-hidden="true" />

        <button
          type="button"
          aria-label="Clear formatting"
          title="Clear formatting"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("removeFormat")}
        >
          Clear format
        </button>
        <button
          type="button"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("undo")}
        >
          ↶ Undo
        </button>
        <button
          type="button"
          aria-label="Redo"
          title="Redo (Ctrl+Y)"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => exec("redo")}
        >
          ↷ Redo
        </button>
      </div>

      <div
        ref={surfaceRef}
        className="rt-surface"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Document content"
        onInput={sync}
        onKeyUp={sync}
        onMouseUp={sync}
        onBlur={sync}
      />
    </div>
  );
}
