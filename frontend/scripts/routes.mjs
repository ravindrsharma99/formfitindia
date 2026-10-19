// Single source of truth for the site's routes.
//
// Both the sitemap generator (`generate-sitemap.mjs`) and the static
// pre-renderer (`prerender.mjs`) import from here, so the two never drift.
//
// Zero dependencies: the tool registry is plain TypeScript, so we read the
// file and extract each `path: "/..."` from an available tool object. The
// registry is segmented per tool by its `id: "..."` property, which avoids
// relying on brace matching (some descriptions contain literal `{page}`
// placeholders inside strings).

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Absolute path to the frontend package root. */
export const root = resolve(here, "..");

/** Canonical origin, without a trailing slash. Override with VITE_SITE_URL. */
export const SITE_URL = (process.env.VITE_SITE_URL || "https://formfitindia.in").replace(
  /\/+$/,
  "",
);

/** Static routes and their sitemap priority. */
export const STATIC_ROUTES = [
  { path: "/", priority: "1.0" },
  { path: "/tools", priority: "0.8" },
  { path: "/image", priority: "0.8" },
  { path: "/pdf", priority: "0.8" },
  { path: "/excel", priority: "0.8" },
  { path: "/word", priority: "0.8" },
  { path: "/ai", priority: "0.8" },
  { path: "/calculator", priority: "0.8" },
  { path: "/utility", priority: "0.8" },
];

/** Routes that must never appear in the sitemap or be pre-rendered. */
export const EXCLUDED = new Set([
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/profile",
  "/history",
  "/jobs",
]);

const CATEGORY_PATHS = new Set(STATIC_ROUTES.map((route) => route.path));
const TOOL_PRIORITY = "0.7";

/** Extract the route of every available tool from the registry. */
export function readToolPaths() {
  const source = readFileSync(resolve(root, "src/constants/tools.ts"), "utf8");
  const idMatches = [...source.matchAll(/id:\s*"([^"]+)"/g)];
  const paths = new Set();

  for (let i = 0; i < idMatches.length; i += 1) {
    const start = idMatches[i].index ?? 0;
    const end = i + 1 < idMatches.length ? (idMatches[i + 1].index ?? source.length) : source.length;
    const block = source.slice(start, end);

    if (/status:\s*"coming-soon"/.test(block)) continue;

    const pathMatch = block.match(/path:\s*"(\/[^"]*)"/);
    if (!pathMatch) continue;

    const path = pathMatch[1].replace(/\/+$/, "") || "/";
    if (EXCLUDED.has(path)) continue;
    paths.add(path);
  }

  return paths;
}

/** Every public, indexable route (static pages + available tools). */
export function allRoutes() {
  const paths = new Set(STATIC_ROUTES.map((route) => route.path));
  for (const path of readToolPaths()) paths.add(path);
  for (const excluded of EXCLUDED) paths.delete(excluded);
  return [...paths].sort((a, b) => a.localeCompare(b));
}

/** Sitemap priority for a route. */
export function priorityFor(path) {
  if (path === "/") return "1.0";
  const staticRoute = STATIC_ROUTES.find((route) => route.path === path);
  if (staticRoute) return staticRoute.priority;
  if (CATEGORY_PATHS.has(path)) return "0.8";
  return TOOL_PRIORITY;
}
