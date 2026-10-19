import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { AccountMenu } from "./AccountMenu";
import { useAuth } from "../../hooks/useAuth";

const NAV_LINKS = [
  { to: "/image", label: "Image" },
  { to: "/pdf", label: "PDF" },
  { to: "/excel", label: "Excel" },
  { to: "/word", label: "Word" },
  { to: "/ai", label: "AI" },
  { to: "/calculator", label: "Calculators" },
  { to: "/tools", label: "All Tools" },
] as const;

/**
 * Site header. On wide screens the section links show inline; on phones and
 * tablets they collapse behind a hamburger button that opens a full-width
 * drop-down panel (instead of a cramped, horizontally-scrolling nav row).
 */
export function Header() {
  const { user, loading, logout } = useAuth();
  const [navOpen, setNavOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  // Close the mobile menu after navigating to another page.
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  // Escape closes the menu and returns focus to the toggle.
  useEffect(() => {
    if (!navOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNavOpen(false);
        toggleRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [navOpen]);

  return (
    <>
      <header className="site-header">
        <div className="container site-header__inner">
          <Link className="brand" to="/" aria-label="FormFit India home">
            <span className="brand__mark" aria-hidden="true">
              ⚡
            </span>
            <span>
              FormFit <span className="brand__accent">India</span>
            </span>
          </Link>

          <div className="site-header__right">
            <nav
              className={`site-nav${navOpen ? " is-open" : ""}`}
              id="site-nav"
              aria-label="Main"
            >
              {NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  className={({ isActive }) => (isActive ? "active" : "")}
                >
                  {link.label}
                </NavLink>
              ))}
            </nav>

            {!loading && (
              <div className="site-header__account">
                {user ? (
                  <AccountMenu user={user} onLogout={logout} />
                ) : (
                  <NavLink to="/login" className={({ isActive }) => (isActive ? "active" : "")}>
                    Sign in
                  </NavLink>
                )}
              </div>
            )}

            <button
              type="button"
              ref={toggleRef}
              className="nav-toggle"
              aria-expanded={navOpen}
              aria-controls="site-nav"
              aria-label={navOpen ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setNavOpen((value) => !value)}
            >
              <span className="nav-toggle__bars" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Rendered outside the header so the header (and its drop-down nav)
          paints above this scrim instead of being covered by it. */}
      {navOpen && (
        <div className="nav-backdrop" aria-hidden="true" onClick={() => setNavOpen(false)} />
      )}
    </>
  );
}
