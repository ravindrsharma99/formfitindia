import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { FieldError } from "../../components/ui/FieldError";
import { useAuth } from "../../hooks/useAuth";
import { useSeo } from "../../hooks/useSeo";
import { useToast } from "../../hooks/useToast";
import type { RegisterResponse } from "../../types/auth";
import { ApiError } from "../../utils/api";
import { cx } from "../../utils/cx";
import { emailField, matches, maxLength, passwordField, required } from "../../utils/validation";

interface AuthPageProps {
  mode: "login" | "register";
}

const validateName = maxLength(120, "Name");

export function AuthPage({ mode }: AuthPageProps) {
  const isRegister = mode === "register";
  const { login, register, resendVerification } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from ?? "/history";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [registered, setRegistered] = useState<RegisterResponse | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useSeo({
    title: isRegister ? "Create an account" : "Sign in",
    description: isRegister
      ? "Create a free FormFit India account to save your processing history."
      : "Sign in to your FormFit India account to view your saved history.",
    canonicalPath: isRegister ? "/register" : "/login",
  });

  const errors = useMemo(() => {
    const validateEmail = emailField();
    const validatePassword = isRegister ? passwordField({ min: 8 }) : required("Password");
    return {
      name: isRegister ? validateName(displayName) : null,
      email: validateEmail(email),
      password: validatePassword(password),
      confirm: isRegister ? matches(password, "Passwords", "the password")(confirm) : null,
    };
  }, [email, password, confirm, displayName, isRegister]);

  const hasErrors = Object.values(errors).some(Boolean);
  const shown = (field: keyof typeof errors) => (submitted ? errors[field] : null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    setResendNotice(null);
    setNeedsConfirmation(false);
    if (hasErrors) return;

    setBusy(true);
    try {
      if (isRegister) {
        const res = await register(email, password, displayName);
        notify("Account created. Welcome to FormFit India!", { tone: "success" });
        // Stay on the page so the confirmation step is not missed; the user is
        // already signed in and continues with one click.
        setRegistered(res);
      } else {
        await login(email, password);
        notify("Signed in successfully.", { tone: "success" });
        navigate(redirectTo, { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === "email_not_verified") {
        setNeedsConfirmation(true);
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResend(target?: string) {
    setResendBusy(true);
    setResendNotice(null);
    try {
      const res = await resendVerification(target?.trim() || undefined);
      setResendNotice(res.message);
    } catch (err) {
      setResendNotice(
        err instanceof ApiError
          ? err.message
          : "Could not send the confirmation email. Please try again.",
      );
    } finally {
      setResendBusy(false);
    }
  }

  if (isRegister && registered) {
    return (
      <div className="page container" style={{ maxWidth: 460 }}>
        <h1>Confirm your email</h1>
        <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
          Your account is ready. We sent a confirmation link to{" "}
          <strong>{registered.user.email}</strong>.
        </p>

        {registered.email_verification_sent ? (
          <div className="status status--success" role="status">
            <span aria-hidden="true">📧</span>
            <span>
              Open the email and follow the link to confirm your address. Check
              your spam folder if it has not arrived within a few minutes.
            </span>
          </div>
        ) : (
          <div className="status status--info" role="status">
            <span aria-hidden="true">ℹ️</span>
            <span>
              {registered.email_verification_required
                ? "We couldn't send the confirmation email right now. Ask for a new one below — you'll need to confirm this address before you can sign in again."
                : "We couldn't send the confirmation email right now. Your account works regardless — you can ask for a new link below."}
            </span>
          </div>
        )}

        {registered.dev_token && (
          <p>
            Email is disabled in this environment.{" "}
            <Link to={`/verify-email?token=${registered.dev_token}`}>
              Confirm this account now
            </Link>
            .
          </p>
        )}

        {registered.email_verification_required ? (
          <p style={{ color: "var(--color-text-muted, #555)" }}>
            You&apos;ll need to confirm this address before you can sign in again, so
            it&apos;s worth doing now.
          </p>
        ) : (
          <p style={{ color: "var(--color-text-muted, #555)" }}>
            Confirming is optional. It just lets us email you about password resets
            later.
          </p>
        )}

        {resendNotice && (
          <div className="status status--info" role="status">
            <span aria-hidden="true">ℹ️</span>
            <span>{resendNotice}</span>
          </div>
        )}

        <div className="btn-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => navigate(redirectTo, { replace: true })}
          >
            Continue to your account
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => handleResend()}
            disabled={resendBusy}
          >
            {resendBusy ? "Sending…" : "Resend confirmation email"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page container" style={{ maxWidth: 460 }}>
      <h1>{isRegister ? "Create your account" : "Welcome back"}</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        {isRegister
          ? "Accounts are optional. They let you save a short-lived history of your results."
          : "Sign in to view your saved history and preferences."}
      </p>

      <form onSubmit={handleSubmit} noValidate>
        {isRegister && (
          <div className={cx("field", shown("name") && "field--invalid")}>
            <label htmlFor="auth-name">Name (optional)</label>
            <input
              id="auth-name"
              type="text"
              value={displayName}
              autoComplete="name"
              maxLength={120}
              aria-invalid={Boolean(shown("name"))}
              aria-describedby={shown("name") ? "auth-name-error" : undefined}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <FieldError id="auth-name-error" message={shown("name")} />
          </div>
        )}

        <div className={cx("field", shown("email") && "field--invalid")}>
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            autoComplete="email"
            aria-invalid={Boolean(shown("email"))}
            aria-describedby={shown("email") ? "auth-email-error" : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FieldError id="auth-email-error" message={shown("email")} />
        </div>

        <div className={cx("field", shown("password") && "field--invalid")}>
          <div className="field__label-row">
            <label htmlFor="auth-password">Password</label>
            {!isRegister && (
              <Link className="field__label-action" to="/forgot-password">
                Forgot password?
              </Link>
            )}
          </div>
          <input
            id="auth-password"
            type="password"
            required
            minLength={isRegister ? 8 : 1}
            value={password}
            autoComplete={isRegister ? "new-password" : "current-password"}
            aria-invalid={Boolean(shown("password"))}
            aria-describedby={shown("password") ? "auth-password-error" : undefined}
            onChange={(e) => setPassword(e.target.value)}
          />
          <FieldError id="auth-password-error" message={shown("password")} />
          {isRegister && <p className="field__help">At least 8 characters.</p>}
        </div>

        {isRegister && (
          <div className={cx("field", shown("confirm") && "field--invalid")}>
            <label htmlFor="auth-confirm">Confirm password</label>
            <input
              id="auth-confirm"
              type="password"
              required
              value={confirm}
              autoComplete="new-password"
              aria-invalid={Boolean(shown("confirm"))}
              aria-describedby={shown("confirm") ? "auth-confirm-error" : undefined}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <FieldError id="auth-confirm-error" message={shown("confirm")} />
          </div>
        )}

        {error && (
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{error}</span>
          </div>
        )}

        {needsConfirmation && (
          <>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => handleResend(email)}
                disabled={resendBusy}
              >
                {resendBusy ? "Sending…" : "Resend confirmation email"}
              </button>
            </div>
            {resendNotice && (
              <div className="status status--info" role="status">
                <span aria-hidden="true">ℹ️</span>
                <span>{resendNotice}</span>
              </div>
            )}
          </>
        )}

        <div className="btn-row">
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
          </button>
        </div>
      </form>

      <p style={{ marginTop: 16 }}>
        {isRegister ? (
          <>
            Already have an account? <Link to="/login">Sign in</Link>
          </>
        ) : (
          <>
            New here? <Link to="/register">Create an account</Link>
          </>
        )}
      </p>
    </div>
  );
}
