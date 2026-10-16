import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { FieldError } from "../../components/ui/FieldError";
import { useSeo } from "../../hooks/useSeo";
import { useToast } from "../../hooks/useToast";
import { ApiError, apiJson } from "../../utils/api";
import { cx } from "../../utils/cx";
import { matches, passwordField } from "../../utils/validation";

interface MessageResponse {
  message: string;
}

export function ResetPassword() {
  useSeo({
    title: "Choose a new password",
    description: "Set a new password for your FormFit India account.",
    canonicalPath: "/reset-password",
  });

  const { notify } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = useMemo(
    () => ({
      password: passwordField({ min: 8 })(password),
      confirm: matches(password, "Passwords", "the password")(confirm),
    }),
    [password, confirm],
  );
  const hasErrors = Boolean(errors.password || errors.confirm);
  const shown = (field: keyof typeof errors) => (submitted ? errors[field] : null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (hasErrors || !token) return;

    setBusy(true);
    try {
      const response = await apiJson<MessageResponse>("/api/v1/auth/reset-password", {
        method: "POST",
        body: { token, new_password: password },
      });
      notify(response.message || "Password updated. Please sign in.", { tone: "success" });
      navigate("/login", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="page container" style={{ maxWidth: 460 }}>
        <h1>Reset link missing</h1>
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>This page needs a valid reset link. Please request a new one.</span>
        </div>
        <p style={{ marginTop: 16 }}>
          <Link to="/forgot-password">Request a new reset link</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="page container" style={{ maxWidth: 460 }}>
      <h1>Choose a new password</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        Pick a password you haven&apos;t used before. It must be at least 8
        characters.
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <div className={cx("field", shown("password") && "field--invalid")}>
          <label htmlFor="reset-password">New password</label>
          <input
            id="reset-password"
            type="password"
            required
            minLength={8}
            value={password}
            autoComplete="new-password"
            aria-invalid={Boolean(shown("password"))}
            aria-describedby={shown("password") ? "reset-password-error" : undefined}
            onChange={(event) => setPassword(event.target.value)}
          />
          <FieldError id="reset-password-error" message={shown("password")} />
          <p className="field__help">At least 8 characters.</p>
        </div>

        <div className={cx("field", shown("confirm") && "field--invalid")}>
          <label htmlFor="reset-confirm">Confirm new password</label>
          <input
            id="reset-confirm"
            type="password"
            required
            value={confirm}
            autoComplete="new-password"
            aria-invalid={Boolean(shown("confirm"))}
            aria-describedby={shown("confirm") ? "reset-confirm-error" : undefined}
            onChange={(event) => setConfirm(event.target.value)}
          />
          <FieldError id="reset-confirm-error" message={shown("confirm")} />
        </div>

        {error && (
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{error}</span>
          </div>
        )}

        <div className="btn-row">
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? "Saving…" : "Set new password"}
          </button>
        </div>
      </form>

      <p style={{ marginTop: 16 }}>
        <Link to="/login">Back to sign in</Link>
      </p>
    </div>
  );
}
