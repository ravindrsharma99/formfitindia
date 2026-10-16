import { Link } from "react-router-dom";

import { useSeo } from "../hooks/useSeo";

export function NotFound() {
  useSeo({
    title: "Page not found",
    description:
      "The page you're looking for doesn't exist. Browse FormFit India's free image, PDF, Excel and Word tools instead.",
    canonicalPath: "/",
    noindex: true,
  });

  return (
    <div className="page container">
      <div className="empty-state" style={{ maxWidth: 560, margin: "48px auto" }}>
        <div className="empty-state__icon" aria-hidden="true">
          🧭
        </div>
        <h1 style={{ marginBottom: 8 }}>Page not found</h1>
        <p>
          The page you&apos;re looking for doesn&apos;t exist. Try browsing our tools
          instead.
        </p>
        <div className="btn-row" style={{ justifyContent: "center" }}>
          <Link className="btn btn--primary" to="/">
            Go home
          </Link>
          <Link className="btn btn--ghost" to="/tools">
            Browse all tools
          </Link>
        </div>
      </div>
    </div>
  );
}
