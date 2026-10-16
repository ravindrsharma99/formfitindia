import { useCallback, useEffect, useMemo, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { RichTextEditor } from "../../components/office/RichTextEditor";
import {
  htmlToPlainText,
  swapExtension,
  type DocFormat,
  type DocumentReadResult,
} from "../../components/office/shared";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById, MAX_UPLOAD_MB } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { ApiError, downloadBlob, postForJson, postJsonForBlob } from "../../utils/api";

const TOOL = getToolById("doc-editor")!;

const NO_ACCEPT: string[] = [];
const DOC_ACCEPT_ATTR =
  ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function validateDocx(file: File): string | null {
  if (!/\.docx$/i.test(file.name)) {
    return `"${file.name}" is not a Word .docx file.`;
  }
  return null;
}

const INFO = [
  {
    title: "How it works",
    items: [
      "Drop a Word .docx file to open it in the editor.",
      "Format text with headings, bold, italic, lists and more.",
      "Download it again as DOCX, HTML, text, PDF or Markdown.",
    ],
  },
  {
    title: "Good to know",
    items: [
      "Formatting is applied live as you type.",
      "Complex layouts may simplify when converted.",
      "Nothing is stored on the server after your download.",
    ],
  },
];

export function DocumentEditor() {
  const selection = useFileSelection({
    accept: NO_ACCEPT,
    maxFiles: 1,
    validate: validateDocx,
  });
  const selectedFile = selection.files[0];

  const [html, setHtml] = useState("");
  const [documentKey, setDocumentKey] = useState(0);
  const [sourceName, setSourceName] = useState("");
  const [format, setFormat] = useState<DocFormat | "pdf" | "markdown">("docx");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setHtml("");
      setDocumentKey(0);
      setSourceName("");
      setError(null);
      setSaved(null);
      return;
    }
    let cancelled = false;
    const form = new FormData();
    form.append("file", selectedFile.file);
    setLoading(true);
    setError(null);
    setSaved(null);

    postForJson<DocumentReadResult>("/api/v1/office/document/read", form)
      .then((result) => {
        if (cancelled) return;
        setHtml(result.html ?? "");
        setDocumentKey((key) => key + 1);
        setSourceName(result.filename || selectedFile.file.name);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : "Could not open that document.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile]);

  const counts = useMemo(() => {
    const text = htmlToPlainText(html);
    const words = text ? text.split(/\s+/).length : 0;
    return { words, characters: text.length };
  }, [html]);

  const handleChange = useCallback((next: string) => {
    setHtml(next);
    setSaved(null);
  }, []);

  async function handleDownload() {
    if (!htmlToPlainText(html)) {
      setError("There is nothing to save yet.");
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const outName = swapExtension(sourceName || "document.docx", format, "document");
      const { blob, filename } = await postJsonForBlob(
        "/api/v1/office/document/write",
        { format, html, filename: outName },
        { fallbackFilename: outName },
      );
      downloadBlob(blob, filename);
      setSaved(`Downloaded ${filename}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the document.");
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    selection.clearFiles();
    setHtml("");
    setDocumentKey(0);
    setSourceName("");
    setError(null);
    setSaved(null);
  }

  return (
    <ToolLayout tool={TOOL} info={INFO}>
      <DropZone
        accept={DOC_ACCEPT_ATTR}
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a Word document here"
        hint={`DOCX • up to ${MAX_UPLOAD_MB} MB`}
        onFiles={selection.addFiles}
        onDragEnter={selection.onDragEnter}
        onDragOver={selection.onDragOver}
        onDragLeave={selection.onDragLeave}
        onDrop={selection.onDrop}
      />
      {selection.error && <StatusMessage tone="error">{selection.error}</StatusMessage>}
      <FileList files={selection.files} onRemove={selection.removeFile} />

      {loading && <StatusMessage tone="info">Opening document…</StatusMessage>}
      {error && <StatusMessage tone="error">{error}</StatusMessage>}

      {documentKey > 0 && !loading && (
        <>
          <RichTextEditor value={html} onChange={handleChange} documentKey={documentKey} />

          <div className="rt-counts" role="status">
            <span>
              <strong>{counts.words}</strong> words
            </span>
            <span>
              <strong>{counts.characters}</strong> characters
            </span>
          </div>

          <div className="field-grid field-grid--2">
            <div className="field">
              <label htmlFor="doc-format">Download as</label>
              <select
                id="doc-format"
                value={format}
                onChange={(event) => setFormat(event.target.value as DocFormat | "pdf" | "markdown")}
              >
                <option value="docx">Word document (.docx)</option>
                <option value="html">Web page (.html)</option>
                <option value="txt">Plain text (.txt)</option>
                <option value="pdf">PDF document (.pdf)</option>
                <option value="markdown">Markdown (.md)</option>
              </select>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleDownload}
              disabled={busy}
            >
              {busy ? "Saving…" : "⬇ Download document"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear} disabled={busy}>
              Clear
            </button>
          </div>

          {saved && <StatusMessage tone="success">{saved}</StatusMessage>}
        </>
      )}
    </ToolLayout>
  );
}
