import { useMemo, useState } from "react";

import { ToolLayout } from "../../components/tools/ToolLayout";
import { DropZone } from "../../components/ui/DropZone";
import { FieldError } from "../../components/ui/FieldError";
import { FileList } from "../../components/ui/FileList";
import { StatusMessage } from "../../components/ui/StatusMessage";
import { getToolById, MAX_UPLOAD_MB } from "../../constants/tools";
import { useFileSelection } from "../../hooks/useFileSelection";
import { useToast } from "../../hooks/useToast";
import { ApiError, postForJson } from "../../utils/api";
import { cx } from "../../utils/cx";
import { emailField, maxLength } from "../../utils/validation";

const TOOL = getToolById("email-document")!;

interface MessageResponse {
  message: string;
}

const validateSubject = maxLength(160, "Subject");
const validateMessage = maxLength(4000, "Message");

const INFO = [
  {
    title: "How it works",
    items: [
      "Enter who should receive the document.",
      "Attach a file and/or write a message.",
      "We deliver it straight to their inbox.",
    ],
  },
  {
    title: "Good to know",
    items: [
      "Sending requires the server to have email configured.",
      "Your file is only used to send this one email.",
      "Nothing is stored after the email is delivered.",
    ],
  },
];

export function EmailDocument() {
  const selection = useFileSelection({ accept: [], maxFiles: 1 });
  const { notify } = useToast();

  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const errors = useMemo(
    () => ({
      recipient: emailField("Recipient")(recipient),
      subject: validateSubject(subject),
      message: validateMessage(message),
    }),
    [recipient, subject, message],
  );

  const hasContent = selection.files.length > 0 || message.trim() !== "";
  const contentError = hasContent ? null : "Attach a file or write a message to send.";
  const shown = (field: keyof typeof errors) => (submitted ? errors[field] : null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    setResult(null);
    if (errors.recipient || errors.subject || errors.message || contentError) return;

    const form = new FormData();
    form.append("recipient", recipient.trim());
    form.append("subject", subject.trim() || "Your FormFit India document");
    form.append("message", message.trim());
    if (selection.files[0]) form.append("file", selection.files[0].file);

    setBusy(true);
    try {
      const response = await postForJson<MessageResponse>("/api/v1/email/document", form);
      const okMessage = response.message || "Document emailed.";
      setResult(okMessage);
      notify(okMessage, { tone: "success" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ToolLayout tool={TOOL} info={INFO}>
      <form onSubmit={handleSubmit} noValidate>
        <div className="field-grid field-grid--2">
          <div className={cx("field", shown("recipient") && "field--invalid")}>
            <label htmlFor="email-recipient">Recipient email</label>
            <input
              id="email-recipient"
              type="email"
              required
              placeholder="someone@example.com"
              value={recipient}
              autoComplete="email"
              aria-invalid={Boolean(shown("recipient"))}
              aria-describedby={shown("recipient") ? "email-recipient-error" : undefined}
              onChange={(event) => setRecipient(event.target.value)}
            />
            <FieldError id="email-recipient-error" message={shown("recipient")} />
          </div>

          <div className={cx("field", shown("subject") && "field--invalid")}>
            <label htmlFor="email-subject">Subject</label>
            <input
              id="email-subject"
              type="text"
              placeholder="Your FormFit India document"
              value={subject}
              maxLength={160}
              aria-invalid={Boolean(shown("subject"))}
              aria-describedby={shown("subject") ? "email-subject-error" : undefined}
              onChange={(event) => setSubject(event.target.value)}
            />
            <FieldError id="email-subject-error" message={shown("subject")} />
          </div>
        </div>

        <div className={cx("field", shown("message") && "field--invalid")}>
          <label htmlFor="email-message">Message (optional)</label>
          <textarea
            id="email-message"
            rows={4}
            placeholder="Add a short note to include in the email…"
            value={message}
            maxLength={4000}
            aria-invalid={Boolean(shown("message"))}
            aria-describedby={shown("message") ? "email-message-error" : undefined}
            onChange={(event) => setMessage(event.target.value)}
          />
          <FieldError id="email-message-error" message={shown("message")} />
        </div>

        <DropZone
          accept=""
          multiple={false}
          isDragging={selection.isDragging}
          hasError={Boolean(selection.error)}
          label="Drag & drop the file to email"
          hint={`Any file type • up to ${MAX_UPLOAD_MB} MB`}
          onFiles={selection.addFiles}
          onDragEnter={selection.onDragEnter}
          onDragOver={selection.onDragOver}
          onDragLeave={selection.onDragLeave}
          onDrop={selection.onDrop}
        />
        <FileList files={selection.files} onRemove={selection.removeFile} />

        {selection.error && (
          <StatusMessage tone="error">{selection.error}</StatusMessage>
        )}

        {submitted && contentError && (
          <StatusMessage tone="error">{contentError}</StatusMessage>
        )}

        {error && <StatusMessage tone="error">{error}</StatusMessage>}
        {result && <StatusMessage tone="success">{result}</StatusMessage>}

        <div className="btn-row">
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? "Sending…" : "Send email"}
          </button>
          {selection.files.length > 0 && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={selection.clearFiles}
              disabled={busy}
            >
              Remove file
            </button>
          )}
        </div>
      </form>
    </ToolLayout>
  );
}
