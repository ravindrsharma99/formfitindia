import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { FieldError } from "../../components/ui/FieldError";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById } from "../../constants/tools";
import { useAiStatus } from "../../hooks/useAiStatus";
import { ApiError, downloadBlob, postForJson } from "../../utils/api";
import { cx } from "../../utils/cx";
import { required } from "../../utils/validation";

const TOOL = getToolById("ai-translate")!;

const validateText = required("Text");

const LANGUAGES = [
  { value: "hi", label: "Hindi (हिन्दी)" },
  { value: "en", label: "English" },
  { value: "ta", label: "Tamil (தமிழ்)" },
  { value: "te", label: "Telugu (తెలుగు)" },
  { value: "bn", label: "Bengali (বাংলা)" },
  { value: "mr", label: "Marathi (मराठी)" },
  { value: "gu", label: "Gujarati (ગુજરાતી)" },
  { value: "kn", label: "Kannada (ಕನ್ನಡ)" },
  { value: "ml", label: "Malayalam (മലയാളം)" },
  { value: "pa", label: "Punjabi (ਪੰਜਾਬੀ)" },
  { value: "ur", label: "Urdu (اردو)" },
  { value: "es", label: "Spanish (Español)" },
  { value: "fr", label: "French (Français)" },
  { value: "de", label: "German (Deutsch)" },
  { value: "ar", label: "Arabic (العربية)" },
  { value: "zh", label: "Chinese (中文)" },
  { value: "ja", label: "Japanese (日本語)" },
];

interface TranslateResponse {
  translated_text: string;
  source_language: string;
  target_language: string;
  engine: string;
}

export function TranslateTool() {
  const status = useAiStatus();

  const [text, setText] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("hi");
  const [translated, setTranslated] = useState("");
  const [sourceLanguage, setSourceLanguage] = useState("");
  const [engine, setEngine] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const textError = validateText(text);

  useEffect(() => {
    setTranslated("");
    setSourceLanguage("");
    setEngine("");
    setError(null);
    setUnavailable(false);
  }, [targetLanguage]);

  async function handleRun() {
    if (textError) return;
    setBusy(true);
    setError(null);
    setUnavailable(false);
    setCopied(false);
    try {
      const form = new FormData();
      form.append("text", text);
      form.append("target_language", targetLanguage);
      const res = await postForJson<TranslateResponse>("/api/v1/ai/translate", form);
      setTranslated(res.translated_text);
      setSourceLanguage(res.source_language);
      setEngine(res.engine);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setUnavailable(err.status === 503);
      } else {
        setError("Could not translate this text.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(translated);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleClear() {
    setText("");
    setTranslated("");
    setSourceLanguage("");
    setEngine("");
    setError(null);
    setUnavailable(false);
  }

  return (
    <ToolLayout tool={TOOL}>
      {status && !status.configured && (
        <StatusMessage tone="info">
          Translation needs AI — there is no offline engine. Summarize, Ask, Caption and Classify
          still work with local fallbacks, but to translate text ask your administrator to set{" "}
          <code>AI_ENABLED</code> and <code>AI_API_KEY</code>.
        </StatusMessage>
      )}

      <div className={cx("field", textError && "field--invalid")} style={{ marginTop: 16 }}>
        <label htmlFor="translate-text">Text to translate</label>
        <textarea
          id="translate-text"
          rows={6}
          value={text}
          placeholder="Type or paste the text you want to translate…"
          aria-invalid={Boolean(textError)}
          aria-describedby={textError ? "translate-text-error" : undefined}
          onChange={(e) => setText(e.target.value)}
        />
        <FieldError id="translate-text-error" message={textError} />
      </div>

      <div className="field-grid field-grid--2" style={{ marginTop: 8 }}>
        <div className="field">
          <label htmlFor="translate-target">Translate into</label>
          <select
            id="translate-target"
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
          >
            {LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>
                {language.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleRun}
          disabled={busy || Boolean(textError)}
        >
          {busy ? "Translating…" : "🌐 Translate"}
        </button>
        <button type="button" className="btn btn--ghost" onClick={handleClear}>
          Clear
        </button>
      </div>

      {error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{error}</span>
        </div>
      )}
      {unavailable && (
        <StatusMessage tone="info">
          This tool has no offline fallback. Configure <code>AI_ENABLED</code> and{" "}
          <code>AI_API_KEY</code> to enable translation.
        </StatusMessage>
      )}

      {translated && (
        <>
          <StatusMessage tone="success">
            Translated {sourceLanguage ? `from ${sourceLanguage.toUpperCase()} ` : ""}with{" "}
            <strong>{engine}</strong>.
          </StatusMessage>
          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="translate-result">Translation</label>
            <textarea
              id="translate-result"
              value={translated}
              readOnly
              rows={8}
              style={{ width: "100%" }}
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={handleCopy}>
              {copied ? "✅ Copied" : "Copy translation"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() =>
                downloadBlob(new Blob([translated], { type: "text/plain" }), "translation.txt")
              }
            >
              Download .txt
            </button>
          </div>
        </>
      )}
    </ToolLayout>
  );
}
