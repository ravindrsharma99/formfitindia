import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { FieldError } from "../../components/ui/FieldError";
import { useSeo } from "../../hooks/useSeo";
import { useToast } from "../../hooks/useToast";
import { ApiError, apiJson } from "../../utils/api";
import { cx } from "../../utils/cx";
import { emailField } from "../../utils/validation";

interface ForgotPasswordResponse {
  message: string;
  delivered: boolean;
  /** Present only in local development when email is not configured. */
  dev_token?: string | null;
}

export function ForgotPassword() {
  useSeo({
    title: "Forgot password",
    description: "Reset your FormFit India account password.",
    canonicalPath: "/forgot-password",
  });

  const { notify } = useToast();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emailError = useMemo(() => emailField()(email), [email]);
  const shownError = submitted ? emailError : null;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    setDevToken(null);
    if (emailError) return;

    setBusy(true);
    try {
      const response = await apiJson<ForgotPasswordResponse>(
        "/api/v1/auth/forgot-password",
        { method: "POST", body: { email } },
      );
      setMessage(response.message);
      notify("If that account exists, reset instructions are on the way.", { tone: "info" });
      if (response.dev_token) setDevToken(response.dev_token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page container" style={{ maxWidth: 460 }}>
      <h1>Forgot your password?</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        Enter the email you signed up with and we&apos;ll send you a link to choose a
        new password.
      </p>

      {message ? (
        <div className="status status--success" role="status">
          <span aria-hidden="true">✅</span>
          <span>{message}</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate>
          <div className={cx("field", shownError && "field--invalid")}>
            <label htmlFor="forgot-email">Email</label>
            <input
              id="forgot-email"
              type="email"
              required
              value={email}
              autoComplete="email"
              aria-invalid={Boolean(shownError)}
              aria-describedby={shownError ? "forgot-email-error" : undefined}
              onChange={(event) => setEmail(event.target.value)}
            />
            <FieldError id="forgot-email-error" message={shownError} />
          </div>

          {error && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <div className="btn-row">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Sending…" : "Send reset link"}
            </button>
          </div>
        </form>
      )}

      {devToken && (
        <div className="status status--info" role="status" style={{ marginTop: 16 }}>
          <span aria-hidden="true">🧪</span>
          <span>
            Email isn&apos;t configured in this environment, so here&apos;s your
            reset link:{" "}
            <Link to={`/reset-password?token=${encodeURIComponent(devToken)}`}>
              choose a new password
            </Link>
            .
          </span>
        </div>
      )}

      <p style={{ marginTop: 16 }}>
        Remembered it? <Link to="/login">Back to sign in</Link>
      </p>
    </div>
  );
}
