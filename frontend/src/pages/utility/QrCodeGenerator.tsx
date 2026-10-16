import { useEffect, useMemo, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { FieldError } from "../../components/ui/FieldError";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById } from "../../constants/tools";
import { ApiError, downloadBlob, postJsonForBlob } from "../../utils/api";
import { cx } from "../../utils/cx";
import { hexColor, numberField, required } from "../../utils/validation";

const TOOL = getToolById("qr-code")!;

const validateData = required("Text or link");
const validateSize = numberField({ label: "Size", min: 64, max: 2000, integer: true });
const validateMargin = numberField({ label: "Margin", min: 0, max: 20, integer: true });
const validateFill = hexColor({ label: "Foreground colour" });
const validateBack = hexColor({ label: "Background colour" });

interface QrResult {
  blob: Blob;
  filename: string;
}

export function QrCodeGenerator() {
  const [data, setData] = useState("");
  const [size, setSize] = useState("300");
  const [margin, setMargin] = useState("2");
  const [fillColor, setFillColor] = useState("#0b6e4f");
  const [backColor, setBackColor] = useState("#ffffff");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QrResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);

  const errors = useMemo(
    () => ({
      data: validateData(data),
      size: validateSize(size),
      margin: validateMargin(margin),
      fillColor: validateFill(fillColor),
      backColor: validateBack(backColor),
    }),
    [data, size, margin, fillColor, backColor],
  );
  const invalid = Object.values(errors).some(Boolean);
  const shown = (field: keyof typeof errors) => (submitted ? errors[field] : null);

  useEffect(() => {
    if (!result) {
      setPreviewUrl(undefined);
      return;
    }
    const url = URL.createObjectURL(result.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  async function handleGenerate() {
    setSubmitted(true);
    setError(null);
    if (invalid) return;
    setBusy(true);
    try {
      const { blob, filename } = await postJsonForBlob(
        "/api/v1/utility/qr",
        {
          data: data.trim(),
          size: Number(size),
          margin: Number(margin),
          fill_color: fillColor,
          back_color: backColor,
        },
        { fallbackFilename: "qr-code.png" },
      );
      setResult({ blob, filename });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not generate that QR code.");
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    setData("");
    setSize("300");
    setMargin("2");
    setFillColor("#0b6e4f");
    setBackColor("#ffffff");
    setSubmitted(false);
    setError(null);
    setResult(null);
  }

  return (
    <ToolLayout tool={TOOL}>
      <div className={cx("field", shown("data") && "field--invalid")}>
        <label htmlFor="qr-data">Text, link or Wi-Fi details</label>
        <textarea
          id="qr-data"
          rows={3}
          placeholder="https://example.com"
          value={data}
          aria-invalid={Boolean(shown("data"))}
          aria-describedby={shown("data") ? "qr-data-error" : undefined}
          onChange={(event) => {
            setData(event.target.value);
            setResult(null);
          }}
        />
        <FieldError id="qr-data-error" message={shown("data")} />
      </div>

      <div className="field-grid field-grid--2" style={{ marginTop: 16 }}>
        <div className={cx("field", shown("size") && "field--invalid")}>
          <label htmlFor="qr-size">Size (pixels)</label>
          <input
            id="qr-size"
            type="number"
            min={64}
            max={2000}
            value={size}
            aria-invalid={Boolean(shown("size"))}
            aria-describedby={shown("size") ? "qr-size-error" : undefined}
            onChange={(event) => {
              setSize(event.target.value);
              setResult(null);
            }}
          />
          <FieldError id="qr-size-error" message={shown("size")} />
        </div>
        <div className={cx("field", shown("margin") && "field--invalid")}>
          <label htmlFor="qr-margin">Quiet-zone margin</label>
          <input
            id="qr-margin"
            type="number"
            min={0}
            max={20}
            value={margin}
            aria-invalid={Boolean(shown("margin"))}
            aria-describedby={shown("margin") ? "qr-margin-error" : undefined}
            onChange={(event) => {
              setMargin(event.target.value);
              setResult(null);
            }}
          />
          <FieldError id="qr-margin-error" message={shown("margin")} />
        </div>
        <div className={cx("field", shown("fillColor") && "field--invalid")}>
          <label htmlFor="qr-fill">Foreground colour</label>
          <input
            id="qr-fill"
            type="color"
            value={fillColor}
            aria-invalid={Boolean(shown("fillColor"))}
            aria-describedby={shown("fillColor") ? "qr-fill-error" : undefined}
            onChange={(event) => {
              setFillColor(event.target.value);
              setResult(null);
            }}
          />
          <FieldError id="qr-fill-error" message={shown("fillColor")} />
        </div>
        <div className={cx("field", shown("backColor") && "field--invalid")}>
          <label htmlFor="qr-back">Background colour</label>
          <input
            id="qr-back"
            type="color"
            value={backColor}
            aria-invalid={Boolean(shown("backColor"))}
            aria-describedby={shown("backColor") ? "qr-back-error" : undefined}
            onChange={(event) => {
              setBackColor(event.target.value);
              setResult(null);
            }}
          />
          <FieldError id="qr-back-error" message={shown("backColor")} />
        </div>
      </div>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn--primary"
          onClick={handleGenerate}
          disabled={busy || (submitted && invalid)}
        >
          {busy ? "Generating…" : "🔳 Generate QR code"}
        </button>
        <button type="button" className="btn btn--ghost" onClick={handleClear} disabled={busy}>
          Clear
        </button>
      </div>

      {error && <StatusMessage tone="error">{error}</StatusMessage>}

      {result && (
        <ResultPanel
          title="QR code ready"
          previewUrl={previewUrl}
          previewAlt="Generated QR code"
          stats={[
            { label: "Size", value: `${size}px` },
            { label: "Margin", value: margin },
            { label: "File", value: `${Math.max(1, Math.round(result.blob.size / 1024))} KB` },
          ]}
          onDownload={() => downloadBlob(result.blob, result.filename || "qr-code.png")}
          onReset={handleClear}
          downloadLabel="Download PNG"
        />
      )}
    </ToolLayout>
  );
}
