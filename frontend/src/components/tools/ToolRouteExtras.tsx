import { useLocation } from "react-router-dom";

import { CATEGORY_META } from "../../constants/categories";
import { TOOLS } from "../../constants/tools";
import { RelatedTools } from "./RelatedTools";

/** Remove a trailing slash so "/pdf/merge/" still matches the registry. */
function normalise(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/**
 * Appends the "Related tools" internal-linking block to a registered tool
 * route. It is rendered once, as a sibling of the routes, so every tool page
 * gets it — including the few that don't render through <ToolLayout> — without
 * per-page edits.
 */
export function ToolRouteExtras() {
  const { pathname } = useLocation();
  const path = normalise(pathname);
  const tool = TOOLS.find((candidate) => candidate.status === "available" && candidate.path === path);

  if (!tool) return null;

  return (
    <div className="container">
      <RelatedTools tool={tool} categoryLabel={CATEGORY_META[tool.category].label} />
    </div>
  );
}
