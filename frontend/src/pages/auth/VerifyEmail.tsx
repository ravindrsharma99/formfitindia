import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useAuth } from "../../hooks/useAuth";
import { useSeo } from "../../hooks/useSeo";
import type { VerifyEmailResponse } from "../../types/auth";
import { ApiError, apiJson } from "../../utils/api";

type State =
  | { status: "missing" }
  | { status: "pending" }
  | { status: "done"; email: string; message: string }
  | { status: "failed"; message: string };

export function VerifyEmail() {
  useSeo({
    title: "Confirm your email",
    description: "Confirm the email address on your FormFit India account.",
    canonicalPath: "/verify-email",
    noindex: true,
  });

  const { refresh } = useAuth();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";

  const [state, setState] = useState<State>(
    token ? { status: "pending" } : { status: "missing" },
  );

  // The token is redeemed once per mount; the endpoint is idempotent, so a
  // second call (React StrictMode, a mail client pre-fetch) is harmless.
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;

    void (async () => {
      try {
        const res = await apiJson<VerifyEmailResponse>(
          "/api/v1/auth/verify-email",
          { method: "POST", body: { token } },
        );
        setState({ status: "done", email: res.email, message: res.message });
        // Keep the header/profile in sync when the visitor is signed in.
        void refresh();
      } catch (err) {
        setState({
          status: "failed",
          message:
            err instanceof ApiError
              ? err.message
              : "We couldn't confirm this link. Please try again.",
        });
      }
    })();
  }, [token, refresh]);

  return (
    <div className="page container" style={{ maxWidth: 460 }}>
      <h1>Confirm your email</h1>

      {state.status === "missing" && (
        <>
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>This page needs a confirmation link. Open the link from your email.</span>
          </div>
          <p style={{ marginTop: 16 }}>
            <Link to="/login">Back to sign in</Link>
          </p>
        </>
      )}

      {state.status === "pending" && (
        <div className="status" role="status" aria-live="polite">
          <span aria-hidden="true">⏳</span>
          <span>Confirming your email address…</span>
        </div>
      )}

      {state.status === "done" && (
        <>
          <div className="status status--success" role="status">
            <span aria-hidden="true">✅</span>
            <span>
              {state.message} <strong>{state.email}</strong> is now confirmed.
            </span>
          </div>
          <p style={{ marginTop: 16 }}>
            <Link to="/history">Go to your saved history</Link>
          </p>
        </>
      )}

      {state.status === "failed" && (
        <>
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{state.message}</span>
          </div>
          <p style={{ marginTop: 16 }}>
            Sign in and resend the link from <Link to="/profile">your profile</Link>.
          </p>
        </>
      )}
    </div>
  );
}
