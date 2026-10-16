import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { FieldError } from "../../components/ui/FieldError";
import { useAuth } from "../../hooks/useAuth";
import { useSeo } from "../../hooks/useSeo";
import { useToast } from "../../hooks/useToast";
import { ApiError } from "../../utils/api";
import { cx } from "../../utils/cx";
import { compose, matches, maxLength, minLength, required } from "../../utils/validation";
import "../../styles/profile.css";

const NAME_MAX = 120;

const validateName = maxLength(NAME_MAX, "Display name");

/** One- or two-letter monogram for the avatar. */
function initialsFor(displayName: string | null, email: string): string {
  const source = (displayName?.trim() || email.split("@")[0] || "").trim();
  const letters = source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
  return (letters || "?").toUpperCase();
}

function formatMemberSince(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function Profile() {
  const { user, loading, updateProfile, changePassword, setSaveHistory, resendVerification } =
    useAuth();
  const { notify } = useToast();

  useSeo({
    title: "Your profile",
    description: "View and update your FormFit India account details, preferences and password.",
    canonicalPath: "/profile",
    noindex: true,
  });

  // Display name.
  const [name, setName] = useState("");
  const [nameSubmitted, setNameSubmitted] = useState(false);
  const [nameServerError, setNameServerError] = useState<string | null>(null);
  const [nameSaving, setNameSaving] = useState(false);

  // History preference.
  const [historySaving, setHistorySaving] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Change password.
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSubmitted, setPasswordSubmitted] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  // Email confirmation (optional — see docs/DEPLOYMENT.md).
  const [resendBusy, setResendBusy] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [resendDevToken, setResendDevToken] = useState<string | null>(null);

  // Keep the editable name in sync when the signed-in user changes or reloads.
  useEffect(() => {
    setName(user?.display_name ?? "");
  }, [user?.id, user?.display_name]);

  const storedName = user?.display_name ?? "";
  const nameDirty = name.trim() !== storedName.trim();
  const nameValidationError = nameSubmitted ? validateName(name) : null;
  const nameInvalid = Boolean(nameValidationError);
  const nameDescribedBy = [
    nameInvalid ? "profile-name-error" : null,
    "profile-name-help",
  ]
    .filter(Boolean)
    .join(" ");

  const passwordErrors = useMemo(
    () => ({
      current: required("Current password")(currentPassword),
      next: compose(
        required("New password"),
        minLength(8, "New password"),
        (value: string) =>
          value !== "" && value === currentPassword
            ? "Choose a password different from your current one."
            : null,
      )(newPassword),
      confirm: compose(
        required("Confirm your new password"),
        matches(newPassword, "Passwords", "the new password"),
      )(confirmPassword),
    }),
    [currentPassword, newPassword, confirmPassword],
  );

  const shownPasswordError = (field: keyof typeof passwordErrors) =>
    passwordSubmitted ? passwordErrors[field] : null;

  function handleNameCancel() {
    setName(storedName);
    setNameSubmitted(false);
    setNameServerError(null);
  }

  async function handleNameSubmit(event: FormEvent) {
    event.preventDefault();
    setNameSubmitted(true);
    setNameServerError(null);
    if (validateName(name)) return;

    const trimmed = name.trim();
    setNameSaving(true);
    try {
      await updateProfile({ display_name: trimmed === "" ? null : trimmed });
      setNameSubmitted(false);
      notify("Display name updated.", { tone: "success" });
    } catch (err) {
      setNameServerError(err instanceof ApiError ? err.message : "Could not save your name.");
    } finally {
      setNameSaving(false);
    }
  }

  async function handleHistoryToggle(enabled: boolean) {
    setHistorySaving(true);
    setHistoryError(null);
    try {
      await setSaveHistory(enabled);
      notify(enabled ? "History saving turned on." : "History saving turned off.", {
        tone: "success",
      });
    } catch (err) {
      setHistoryError(err instanceof ApiError ? err.message : "Could not update your preference.");
    } finally {
      setHistorySaving(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    setPasswordSubmitted(true);
    setPasswordError(null);
    if (Object.values(passwordErrors).some(Boolean)) return;

    setPasswordBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSubmitted(false);
      notify("Password changed successfully.", { tone: "success" });
    } catch (err) {
      setPasswordError(
        err instanceof ApiError ? err.message : "Could not change your password.",
      );
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleResendVerification() {
    setResendBusy(true);
    setResendNotice(null);
    setResendError(null);
    setResendDevToken(null);
    try {
      const res = await resendVerification();
      setResendNotice(res.message);
      setResendDevToken(res.dev_token ?? null);
      if (res.delivered) {
        notify("Confirmation email sent.", { tone: "success" });
      }
    } catch (err) {
      setResendError(
        err instanceof ApiError ? err.message : "Could not send the confirmation email.",
      );
    } finally {
      setResendBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page container profile-page">
        <h1>Your profile</h1>
        <p>Loading…</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="page container" style={{ maxWidth: 520 }}>
        <h1>Your profile</h1>
        <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
          Please sign in to view and update your account details.
        </p>
        <div className="btn-row">
          <Link className="btn btn--primary" to="/login" state={{ from: "/profile" }}>
            Sign in
          </Link>
          <Link className="btn btn--ghost" to="/register" state={{ from: "/profile" }}>
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page container profile-page">
      <h1>Your profile</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        Manage your account details, preferences and password.
      </p>

      <section className="info-card profile-details" aria-labelledby="profile-details-heading">
        <div className="profile-avatar" aria-hidden="true">
          {initialsFor(user.display_name, user.email)}
        </div>
        <div className="profile-details__body">
          <h2 id="profile-details-heading" className="profile-details__name">
            {user.display_name || user.email.split("@")[0]}
          </h2>
          <p className="profile-details__row">
            <span className="profile-details__label">Email</span>
            <span>{user.email}</span>
          </p>
          <p className="profile-details__row">
            <span className="profile-details__label">Member since</span>
            <span>{formatMemberSince(user.created_at)}</span>
          </p>
          <p className="profile-details__row">
            <span className="profile-details__label">Account ID</span>
            <span>#{user.id}</span>
          </p>
        </div>
      </section>

      <section className="info-card profile-section" aria-labelledby="profile-email-heading">
        <h2 id="profile-email-heading" style={{ fontSize: "1.1rem" }}>
          Email address
        </h2>
        {user.email_verified ? (
          <div className="status status--success" role="status">
            <span aria-hidden="true">✅</span>
            <span>{user.email} is confirmed.</span>
          </div>
        ) : (
          <>
            <div className="status status--info" role="status">
              <span aria-hidden="true">ℹ️</span>
              <span>
                {user.email} isn&apos;t confirmed yet. Confirm it to finish setting
                up your account, and so we can email you about password resets.
              </span>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={handleResendVerification}
                disabled={resendBusy}
              >
                {resendBusy ? "Sending…" : "Resend confirmation email"}
              </button>
            </div>
            {resendNotice && <p className="field__help">{resendNotice}</p>}
            {resendDevToken && (
              <p className="field__help">
                Email is disabled in this environment.{" "}
                <Link to={`/verify-email?token=${resendDevToken}`}>Confirm now</Link>.
              </p>
            )}
            {resendError && (
              <div className="status status--error" role="alert">
                <span aria-hidden="true">⚠️</span>
                <span>{resendError}</span>
              </div>
            )}
          </>
        )}
      </section>

      <section className="info-card profile-section" aria-labelledby="profile-name-heading">
        <h2 id="profile-name-heading">Display name</h2>
        <p className="field__help profile-section__intro">
          Shown in the site header. Leave it blank to use the start of your email address.
        </p>
        <form onSubmit={handleNameSubmit} noValidate>
          <div className={cx("field", nameInvalid && "field--invalid")}>
            <label htmlFor="profile-name">Display name</label>
            <input
              id="profile-name"
              type="text"
              value={name}
              maxLength={NAME_MAX}
              autoComplete="nickname"
              aria-invalid={nameInvalid}
              aria-describedby={nameDescribedBy}
              onChange={(event) => setName(event.target.value)}
            />
            <FieldError id="profile-name-error" message={nameValidationError} />
            <p className="field__help" id="profile-name-help">
              Up to {NAME_MAX} characters. Blank uses your email prefix.
            </p>
          </div>

          {nameServerError && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{nameServerError}</span>
            </div>
          )}

          <div className="btn-row">
            <button
              type="submit"
              className="btn btn--primary"
              disabled={nameSaving || !nameDirty}
            >
              {nameSaving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handleNameCancel}
              disabled={nameSaving || !nameDirty}
            >
              Cancel
            </button>
          </div>
        </form>
      </section>

      <section className="info-card profile-section" aria-labelledby="profile-history-heading">
        <h2 id="profile-history-heading" style={{ fontSize: "1.1rem" }}>
          History
        </h2>
        <label className="checkbox-row" htmlFor="profile-save-history">
          <input
            id="profile-save-history"
            type="checkbox"
            checked={user.save_history}
            disabled={historySaving}
            onChange={(event) => handleHistoryToggle(event.target.checked)}
          />
          <span>Save my results for a short time</span>
        </label>
        <p className="field__help" style={{ marginTop: 8 }}>
          When on, your recent results appear in <Link to="/history">Your history</Link> so you
          can re-download them. Saved files are deleted automatically.
        </p>
        {historyError && (
          <div className="status status--error" role="alert">
            <span aria-hidden="true">⚠️</span>
            <span>{historyError}</span>
          </div>
        )}
      </section>

      <section className="info-card profile-section" aria-labelledby="profile-password-heading">
        <h2 id="profile-password-heading" style={{ fontSize: "1.1rem" }}>
          Change password
        </h2>
        <p className="field__help" style={{ marginTop: 0 }}>
          Choose a new password of at least 8 characters.
        </p>
        <form onSubmit={handlePasswordSubmit} noValidate>
          <div className={cx("field", shownPasswordError("current") && "field--invalid")}>
            <label htmlFor="profile-current-password">Current password</label>
            <input
              id="profile-current-password"
              type="password"
              required
              value={currentPassword}
              autoComplete="current-password"
              aria-invalid={Boolean(shownPasswordError("current"))}
              aria-describedby={
                shownPasswordError("current") ? "profile-current-password-error" : undefined
              }
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
            <FieldError
              id="profile-current-password-error"
              message={shownPasswordError("current")}
            />
          </div>

          <div className={cx("field", shownPasswordError("next") && "field--invalid")}>
            <label htmlFor="profile-new-password">New password</label>
            <input
              id="profile-new-password"
              type="password"
              required
              minLength={8}
              value={newPassword}
              autoComplete="new-password"
              aria-invalid={Boolean(shownPasswordError("next"))}
              aria-describedby={
                shownPasswordError("next") ? "profile-new-password-error" : "profile-new-password-help"
              }
              onChange={(event) => setNewPassword(event.target.value)}
            />
            <FieldError id="profile-new-password-error" message={shownPasswordError("next")} />
            <p className="field__help" id="profile-new-password-help">
              At least 8 characters.
            </p>
          </div>

          <div className={cx("field", shownPasswordError("confirm") && "field--invalid")}>
            <label htmlFor="profile-confirm-password">Confirm new password</label>
            <input
              id="profile-confirm-password"
              type="password"
              required
              value={confirmPassword}
              autoComplete="new-password"
              aria-invalid={Boolean(shownPasswordError("confirm"))}
              aria-describedby={
                shownPasswordError("confirm") ? "profile-confirm-password-error" : undefined
              }
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
            <FieldError
              id="profile-confirm-password-error"
              message={shownPasswordError("confirm")}
            />
          </div>

          {passwordError && (
            <div className="status status--error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{passwordError}</span>
            </div>
          )}

          <div className="btn-row">
            <button type="submit" className="btn btn--primary" disabled={passwordBusy}>
              {passwordBusy ? "Updating…" : "Update password"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
