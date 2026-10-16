import { useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { FieldError } from "../../components/ui/FieldError";
import { getToolById } from "../../constants/tools";
import { cx } from "../../utils/cx";

const TOOL = getToolById("base64")!;

/** Encode a string to Base64, correctly handling UTF-8 (unlike a raw btoa). */
function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** Decode Base64 back to a UTF-8 string. */
function decodeBase64(value: string): string {
  const binary = atob(value.replace(/\s+/g, ""));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function Base64Tool() {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function handleEncode() {
    setCopied(false);
    setError(null);
    setOutput(encodeBase64(input));
  }

  function handleDecode() {
    setCopied(false);
    setError(null);
    if (!input.trim()) {
      setError("Paste some Base64 text to decode.");
      setOutput("");
      return;
    }
    try {
      setOutput(decodeBase64(input));
    } catch {
      setOutput("");
      setError("That does not look like valid Base64.");
    }
  }

  function handleSwap() {
    setCopied(false);
    setError(null);
    const previousInput = input;
    setInput(output);
    setOutput(previousInput);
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
    setCopied(false);
  }

  return (
    <ToolLayout tool={TOOL}>
      <div className={cx("field", error && "field--invalid")}>
        <label htmlFor="b64-input">Text or Base64</label>
        <textarea
          id="b64-input"
          className="code-area"
          rows={8}
          spellCheck={false}
          placeholder="Type text to encode, or paste Base64 to decode…"
          value={input}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "b64-input-error" : undefined}
          onChange={(event) => {
            setInput(event.target.value);
            setError(null);
          }}
        />
        <FieldError id="b64-input-error" message={error} />
      </div>

      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={handleEncode}>
          🔐 Encode
        </button>
        <button type="button" className="btn btn--primary" onClick={handleDecode}>
          🔓 Decode
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={handleSwap}
          disabled={!output}
        >
          ⇅ Swap
        </button>
        <button type="button" className="btn btn--ghost" onClick={handleClear}>
          Clear
        </button>
      </div>

      {output && (
        <>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="b64-output">Result</label>
            <textarea
              id="b64-output"
              className="code-area"
              rows={8}
              readOnly
              spellCheck={false}
              value={output}
            />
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
