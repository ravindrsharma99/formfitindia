import { useEffect, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { ResultPanel } from "../../components/tools/ResultPanel";
import { DropZone } from "../../components/ui/DropZone";
import { FileList } from "../../components/ui/FileList";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { ACCEPTED_PDF_TYPES, getToolById } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToolRun } from "../../hooks/useToolRun";
import { ApiError, postForJson } from "../../utils/api";

const TOOL = getToolById("pdf-metadata")!;

interface PdfMetadata {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
  creator?: string;
  producer?: string;
  format?: string;
  page_count?: number;
}

interface MetadataResponse {
  ok: boolean;
  message: string;
  meta: PdfMetadata;
}

export function PdfMetadata() {
  const selection = useFileSelection({ accept: ACCEPTED_PDF_TYPES, maxFiles: 1 });
  const run = useToolRun();

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [subject, setSubject] = useState("");
  const [keywords, setKeywords] = useState("");
  const [creator, setCreator] = useState("");
  const [producer, setProducer] = useState("");
  const [format, setFormat] = useState("");
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [fetched, setFetched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const selectedFile = selection.files[0];

  useEffect(() => {
    setTitle("");
    setAuthor("");
    setSubject("");
    setKeywords("");
    setCreator("");
    setProducer("");
    setFormat("");
    setPageCount(null);
    setFetched(false);
    setFetchError(null);
    run.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFile?.id]);

  const hasField = [title, author, subject, keywords, creator].some((value) => value.trim());

  async function handleFetch() {
    if (!selectedFile) return;
    setLoading(true);
    setFetchError(null);
    setFetched(false);
    try {
      const form = new FormData();
      form.append("file", selectedFile.file);
      form.append("mode", "get");
      const res = await postForJson<MetadataResponse>("/api/v1/pdf/metadata", form);
      const meta = res.meta ?? {};
      setTitle(String(meta.title ?? ""));
      setAuthor(String(meta.author ?? ""));
      setSubject(String(meta.subject ?? ""));
      setKeywords(String(meta.keywords ?? ""));
      setCreator(String(meta.creator ?? ""));
      setProducer(String(meta.producer ?? ""));
      setFormat(String(meta.format ?? ""));
      setPageCount(typeof meta.page_count === "number" ? meta.page_count : null);
      setFetched(true);
    } catch (err) {
      setFetchError(err instanceof ApiError ? err.message : "Could not read this PDF's metadata.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!selectedFile || !hasField) return;
    const form = new FormData();
    form.append("file", selectedFile.file);
    form.append("mode", "set");
    if (title.trim()) form.append("title", title.trim());
    if (author.trim()) form.append("author", author.trim());
    if (subject.trim()) form.append("subject", subject.trim());
    if (keywords.trim()) form.append("keywords", keywords.trim());
    if (creator.trim()) form.append("creator", creator.trim());
    await run.run("/api/v1/pdf/metadata", form, { fallbackFilename: "metadata.pdf" });
  }

  function handleClear() {
    selection.clearFiles();
    setTitle("");
    setAuthor("");
    setSubject("");
    setKeywords("");
    setCreator("");
    setProducer("");
    setFormat("");
    setPageCount(null);
    setFetched(false);
    setFetchError(null);
    run.reset();
  }

  return (
    <ToolLayout tool={TOOL}>
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        isDragging={selection.isDragging}
        hasError={Boolean(selection.error)}
        label="Drag & drop a PDF here"
        hint="PDF only • up to 25 MB"
        onFiles={selection.addFiles}
        onDragEnter={selection.onDragEnter}
        onDragOver={selection.onDragOver}
        onDragLeave={selection.onDragLeave}
        onDrop={selection.onDrop}
      />
      {selection.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{selection.error}</span>
        </div>
      )}
      <FileList files={selection.files} onRemove={(id) => selection.removeFile(id)} />

      {selectedFile && (
        <>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleFetch}
              disabled={loading}
            >
              {loading ? "Fetching…" : "📇 Fetch details"}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleSave}
              disabled={run.isProcessing || !hasField}
            >
              {run.isProcessing ? "Saving…" : "💾 Save changes"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleClear}>
              Clear
            </button>
          </div>

          {fetchError && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{fetchError}</span>
            </div>
          )}

          {fetched && (
            <StatusMessage tone="success">
              Loaded metadata for{" "}
              <strong>{pageCount != null ? `${pageCount} page${pageCount === 1 ? "" : "s"}` : "this PDF"}</strong>.
            </StatusMessage>
          )}

          <div className="field-grid" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="meta-title">Title</label>
              <input
                id="meta-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="meta-author">Author</label>
              <input
                id="meta-author"
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="meta-subject">Subject</label>
              <input
                id="meta-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="meta-keywords">Keywords</label>
              <input
                id="meta-keywords"
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="meta-creator">Creator</label>
              <input
                id="meta-creator"
                type="text"
                value={creator}
                onChange={(e) => setCreator(e.target.value)}
              />
            </div>
          </div>

          {(producer || format) && (
            <p className="field__help" style={{ marginTop: 8 }}>
              {producer ? (
                <>
                  Producer: <strong>{producer}</strong>{" "}
                </>
              ) : null}
              {format ? (
                <>
                  • Format: <strong>{format}</strong>
                </>
              ) : null}
            </p>
          )}

          {!hasField && (
            <p className="field__help" style={{ marginTop: 8 }}>
              Fetch the current details, edit one or more fields, then save to download the updated PDF.
            </p>
          )}
        </>
      )}

      {run.isProcessing && <ProgressBar value={run.progress} label="Saving metadata" />}
      {run.error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{run.error}</span>
        </div>
      )}
      {run.result && (
        <ResultPanel
          title="Metadata updated"
          stats={[
            { label: "Title", value: title.trim() || "—" },
            { label: "Author", value: author.trim() || "—" },
            { label: "Size", value: `${Math.round(run.result.size / 1024)} KB` },
            { label: "Format", value: "PDF" },
          ]}
          onDownload={() => run.download("metadata.pdf")}
          onReset={handleClear}
          downloadLabel="Download updated PDF"
        />
      )}
    </ToolLayout>
  );
}
