import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import type { User } from "../../types/auth";
import { useToast } from "../../hooks/useToast";

interface AccountMenuProps {
  user: User;
  onLogout: () => void;
}

/** First letter(s) of the display name (or email) used for the avatar. */
function initialsFor(user: User): string {
  const source = (user.display_name || user.email.split("@")[0] || "").trim();
  if (!source) return "?";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

/**
 * Signed-in account control: shows an avatar + name that opens a dropdown
 * containing the profile link, the history link and the sign-out action.
 *
 * Closes on outside click, Escape (returning focus to the trigger) and after
 * any menu item is activated. Supports Up/Down/Home/End keyboard navigation.
 */
export function AccountMenu({ user, onLogout }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { notify } = useToast();

  const close = useCallback((focusTrigger = false) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, []);

  // Close when clicking outside the menu.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  // Escape closes and restores focus to the trigger.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  // Move focus into the menu when it opens.
  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus();
  }, [open]);

  function onMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    ).filter((el) => !el.hasAttribute("disabled"));
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        items[(current + 1) % items.length]?.focus();
        break;
      case "ArrowUp":
        event.preventDefault();
        items[(current - 1 + items.length) % items.length]?.focus();
        break;
      case "Home":
        event.preventDefault();
        items[0]?.focus();
        break;
      case "End":
        event.preventDefault();
        items[items.length - 1]?.focus();
        break;
      case "Tab":
        close(false);
        break;
      default:
        break;
    }
  }

  function handleSignOut() {
    close(false);
    onLogout();
    navigate("/");
    notify("You've been signed out.", { tone: "success" });
  }

  const name = user.display_name || user.email.split("@")[0];

  return (
    <div className="account-menu" ref={containerRef}>
      <button
        type="button"
        ref={triggerRef}
        className="account-menu__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="account-menu-list"
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="account-menu__avatar" aria-hidden="true">
          {initialsFor(user)}
        </span>
        <span className="account-menu__name">{name}</span>
        <span className="account-menu__caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div
          className="account-menu__list"
          id="account-menu-list"
          role="menu"
          aria-label="Account"
          ref={menuRef}
          onKeyDown={onMenuKeyDown}
        >
          <div className="account-menu__header">
            <span className="account-menu__header-name">{name}</span>
            <span className="account-menu__header-email">{user.email}</span>
          </div>

          <Link
            to="/profile"
            role="menuitem"
            className="account-menu__item"
            onClick={() => close(false)}
          >
            <span aria-hidden="true">👤</span>
            <span>Profile</span>
          </Link>
          <Link
            to="/history"
            role="menuitem"
            className="account-menu__item"
            onClick={() => close(false)}
          >
            <span aria-hidden="true">🕘</span>
            <span>Your history</span>
          </Link>

          <div className="account-menu__separator" role="separator" />

          <button
            type="button"
            role="menuitem"
            className="account-menu__item account-menu__item--danger"
            onClick={handleSignOut}
          >
            <span aria-hidden="true">↪</span>
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
}
