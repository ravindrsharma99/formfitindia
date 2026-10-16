import { useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { FieldError } from "../../components/ui/FieldError";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById } from "../../constants/tools";
import { cx } from "../../utils/cx";

const TOOL = getToolById("json-formatter")!;

type Mode = "pretty" | "minify" | "validate";

export function JsonFormatter() {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function handleRun(mode: Mode) {
    setMessage(null);
    setCopied(false);
    const raw = input.trim();
    if (!raw) {
      setError("Paste some JSON first.");
      setOutput("");
      return;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      setError(null);
      if (mode === "validate") {
        setOutput("");
        setMessage("Valid JSON — no problems found.");
      } else if (mode === "pretty") {
        setOutput(JSON.stringify(parsed, null, 2));
      } else {
        setOutput(JSON.stringify(parsed));
      }
    } catch (err) {
      setOutput("");
      setError(err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON.");
    }
  }

  async function handleCopy() {
    const text = output || input;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleClear() {
    setInput("");
    setOutput("");
    setError(null);
    setMessage(null);
    setCopied(false);
  }

  return (
    <ToolLayout tool={TOOL}>
      <div className={cx("field", error && "field--invalid")}>
        <label htmlFor="json-input">Your JSON</label>
        <textarea
          id="json-input"
          className="code-area"
          rows={10}
          spellCheck={false}
          placeholder='{ "name": "FormFit India", "tools": 40 }'
          value={input}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "json-input-error" : undefined}
          onChange={(event) => {
            setInput(event.target.value);
            setOutput("");
            setMessage(null);
          }}
        />
        <FieldError id="json-input-error" message={error} />
      </div>

      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={() => handleRun("pretty")}>
          ✨ Pretty print
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => handleRun("minify")}>
          🗜️ Minify
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => handleRun("validate")}>
          ✅ Validate
        </button>
        <button type="button" className="btn btn--ghost" onClick={handleClear}>
          Clear
        </button>
      </div>

      {message && <StatusMessage tone="success">{message}</StatusMessage>}

      {output && (
        <>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="json-output">Result</label>
            <pre className="code-output" id="json-output">
              {output}
            </pre>
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={handleCopy}>
              {copied ? "✅ Copied" : "Copy result"}
            </button>
          </div>
        </>
      )}
    </ToolLayout>
  );
}
