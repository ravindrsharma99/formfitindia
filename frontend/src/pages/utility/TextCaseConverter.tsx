import { useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";

const TOOL = getToolById("text-case")!;

/** Split text into word tokens, ignoring punctuation and whitespace. */
function words(text: string): string[] {
  return text.trim().split(/[^A-Za-z0-9]+/).filter(Boolean);
}

function titleCase(text: string): string {
  return text.replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function sentenceCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (match) => match.toUpperCase());
}

function camelCase(text: string): string {
  return words(text)
    .map((word, index) => {
      const lower = word.toLowerCase();
      return index === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join("");
}

function snakeCase(text: string): string {
  return words(text)
    .map((word) => word.toLowerCase())
    .join("_");
}

function kebabCase(text: string): string {
  return words(text)
    .map((word) => word.toLowerCase())
    .join("-");
}

const TRANSFORMS: { label: string; apply: (text: string) => string }[] = [
  { label: "UPPERCASE", apply: (text) => text.toUpperCase() },
  { label: "lowercase", apply: (text) => text.toLowerCase() },
  { label: "Title Case", apply: titleCase },
  { label: "Sentence case", apply: sentenceCase },
  { label: "camelCase", apply: camelCase },
  { label: "snake_case", apply: snakeCase },
  { label: "kebab-case", apply: kebabCase },
];

export function TextCaseConverter() {
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [copied, setCopied] = useState(false);

  function handleApply(apply: (text: string) => string) {
    setCopied(false);
    setOutput(apply(input));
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
    setCopied(false);
  }

  return (
    <ToolLayout tool={TOOL}>
      <div className="field">
        <label htmlFor="case-input">Your text</label>
        <textarea
          id="case-input"
          rows={8}
          placeholder="Type or paste text here…"
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setOutput("");
            setCopied(false);
          }}
        />
      </div>

      <div className="btn-row">
        {TRANSFORMS.map((transform) => (
          <button
            key={transform.label}
            type="button"
            className="btn btn--ghost"
            onClick={() => handleApply(transform.apply)}
          >
            {transform.label}
          </button>
        ))}
        <button type="button" className="btn btn--ghost" onClick={handleClear}>
          Clear
        </button>
      </div>

      {output && (
        <>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="case-output">Result</label>
            <textarea
              id="case-output"
              className="code-area"
              rows={8}
              readOnly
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
