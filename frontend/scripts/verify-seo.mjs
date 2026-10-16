// Verify the SEO output of a pre-rendered build.
//
// Run after `npm run build && npm run prerender` (or `npm run build:seo`).
// Checks every indexable route in dist/ for:
//   • a <title> and a self-referential canonical
//   • a meta description
//   • an indexable robots directive (no accidental noindex)
//   • Open Graph, Twitter and JSON-LD structured data
//   • exactly one <h1>
// It also confirms the sitemap covers every route. Exits non-zero on failure,
// so it can gate a deploy.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { SITE_URL, allRoutes, root } from "./routes.mjs";

const DIST = resolve(root, "dist");
const failures = [];
const warnings = [];

const fail = (path, message) => failures.push(`${path} → ${message}`);
const warn = (path, message) => warnings.push(`${path} → ${message}`);

function fileFor(route) {
  if (route === "/") return resolve(DIST, "index.html");
  return resolve(DIST, route.replace(/^\/+/, ""), "index.html");
}

function canonicalFor(route) {
  return route === "/" ? `${SITE_URL}/` : `${SITE_URL}${route}`;
}

function checkRoute(route) {
  let html;
  try {
    html = readFileSync(fileFor(route), "utf8");
  } catch {
    fail(route, "no pre-rendered index.html");
    return;
  }

  if (!/<title>[^<]+<\/title>/.test(html)) fail(route, "missing <title>");

  const canonical = canonicalFor(route);
  if (!html.includes(`rel="canonical" href="${canonical}"`)) {
    fail(route, `canonical is not ${canonical}`);
  }

  if (!/<meta name="description" content="[^"]{20,}"/.test(html)) {
    fail(route, "missing or too-short meta description");
  }

  const robots = firstGroup(html, /<meta name="robots" content="([^"]*)"/);
  if (/noindex/i.test(robots)) fail(route, "robots meta contains noindex");

  if (!/property="og:title"/.test(html)) fail(route, "missing og:title");
  if (!/property="og:image"/.test(html)) fail(route, "missing og:image");
  if (!/name="twitter:card"/.test(html)) fail(route, "missing twitter:card");

  if (!/type="application\/ld\+json"/.test(html)) fail(route, "missing JSON-LD");

  const h1Count = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1Count === 0) fail(route, "no <h1>");
  if (h1Count > 1) warn(route, `${h1Count} <h1> elements`);
}

function firstGroup(source, regex) {
  const match = source.match(regex);
  return match ? match[1] : "";
}

function checkSitemap(routes) {
  let xml;
  try {
    xml = readFileSync(resolve(root, "public/sitemap.xml"), "utf8");
  } catch {
    fail("sitemap", "public/sitemap.xml is missing");
    return;
  }

  const seen = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]));
  for (const route of routes) {
    const url = canonicalFor(route);
    if (!seen.has(url)) fail("sitemap", `missing ${url}`);
  }
  if (seen.size !== routes.length) {
    warn("sitemap", `${seen.size} URLs vs ${routes.length} routes`);
  }
}

const routes = allRoutes();
for (const route of routes) checkRoute(route);
checkSitemap(routes);

console.log(`Checked ${routes.length} routes in dist/`);
if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const warning of warnings) console.log(`  ⚠ ${warning}`);
}
if (failures.length) {
  console.error(`\n✗ ${failures.length} SEO check(s) failed:`);
  for (const failure of failures) console.error(`  • ${failure}`);
  process.exit(1);
}
console.log(`\n✓ All SEO checks passed (${routes.length} routes).`);
