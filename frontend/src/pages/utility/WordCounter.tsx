import { useMemo, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";

const TOOL = getToolById("word-counter")!;

const WORDS_PER_MINUTE = 200;

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function countSentences(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const parts = trimmed.split(/[.!?]+/).filter((part) => part.trim().length > 0);
  return parts.length || 1;
}

function countParagraphs(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const blocks = trimmed.split(/\n\s*\n/).filter((block) => block.trim().length > 0);
  return blocks.length || 1;
}

function readingTime(words: number): string {
  if (words === 0) return "0 min";
  const minutes = words / WORDS_PER_MINUTE;
  if (minutes < 1) return "Less than a minute";
  return `${Math.ceil(minutes)} min`;
}

export function WordCounter() {
  const [text, setText] = useState("");

  const stats = useMemo(() => {
    const words = countWords(text);
    return {
      words,
      characters: text.length,
      charactersNoSpaces: text.replace(/\s/g, "").length,
      sentences: countSentences(text),
      paragraphs: countParagraphs(text),
      readingTime: readingTime(words),
    };
  }, [text]);

  return (
    <ToolLayout tool={TOOL}>
      <div className="field">
        <label htmlFor="wc-input">Your text</label>
        <textarea
          id="wc-input"
          rows={10}
          placeholder="Start typing or paste your text to see live counts…"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>

      <div className="stat-row" role="status" aria-live="polite">
        <div className="stat">
          <div className="stat__value">{stats.words}</div>
          <div className="stat__label">Words</div>
        </div>
        <div className="stat">
          <div className="stat__value">{stats.characters}</div>
          <div className="stat__label">Characters</div>
        </div>
        <div className="stat">
          <div className="stat__value">{stats.charactersNoSpaces}</div>
          <div className="stat__label">No spaces</div>
        </div>
        <div className="stat">
          <div className="stat__value">{stats.sentences}</div>
          <div className="stat__label">Sentences</div>
        </div>
        <div className="stat">
          <div className="stat__value">{stats.paragraphs}</div>
          <div className="stat__label">Paragraphs</div>
        </div>
        <div className="stat">
          <div className="stat__value">{stats.readingTime}</div>
          <div className="stat__label">Reading time</div>
        </div>
      </div>

      {text && (
        <div className="btn-row">
          <button type="button" className="btn btn--ghost" onClick={() => setText("")}>
            Clear text
          </button>
        </div>
      )}
    </ToolLayout>
  );
}
