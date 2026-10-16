// Generate public/sitemap.xml (and public/robots.txt) from the shared route
// manifest.
//
// Run with `npm run sitemap`; `npm run build:seo` runs it automatically before
// the production build (the files are copied from public/ into dist/ by Vite).
//
// Override the origin with VITE_SITE_URL (e.g. for a staging deploy). Both
// files are derived from that same origin so the canonical host, the sitemap
// and the `Sitemap:` line in robots.txt can never drift apart.

import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { SITE_URL, EXCLUDED, allRoutes, priorityFor, root } from "./routes.mjs";

const CHANGEFREQ = "weekly";

/**
 * Routes built from user input (e.g. /tools?q=…) must not appear, and neither
 * must the pseudo-URLs excluded in routes.mjs — `allRoutes()` already removes
 * those, so we only sort and format here.
 */
function buildSitemap() {
  const urls = allRoutes();
  const lastmod = new Date().toISOString().slice(0, 10);

  const entries = urls
    .map(
      (path) =>
        `  <url>\n` +
        `    <loc>${SITE_URL}${path === "/" ? "/" : path}</loc>\n` +
        `    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>${CHANGEFREQ}</changefreq>\n` +
        `    <priority>${priorityFor(path)}</priority>\n` +
        `  </url>`,
    )
    .join("\n");

  return {
    xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`,
    count: urls.length,
  };
}

const { xml, count } = buildSitemap();
writeFileSync(resolve(root, "public/sitemap.xml"), xml, "utf8");

console.log(`Wrote ${count} URLs to public/sitemap.xml (${SITE_URL})`);

/**
 * robots.txt is generated too, so its `Sitemap:` line always matches
 * `VITE_SITE_URL`. The API is not content, and every route excluded from the
 * sitemap (account / one-time flows) is disallowed here as well — both lists
 * come from `routes.mjs`, so they cannot drift apart.
 */
function buildRobots() {
  const disallow = [...EXCLUDED]
    .sort((a, b) => a.localeCompare(b))
    .map((path) => `Disallow: ${path}\n`)
    .join("");

  return (
    `User-agent: *\n` +
    `Allow: /\n` +
    `\n` +
    `# The JSON API is not content — keep crawlers out of it.\n` +
    `Disallow: /api/\n` +
    `\n` +
    `# Auth, account and one-time flows add no value in search results.\n` +
    disallow +
    `\n` +
    `Sitemap: ${SITE_URL}/sitemap.xml\n`
  );
}

writeFileSync(resolve(root, "public/robots.txt"), buildRobots(), "utf8");
console.log(`Wrote public/robots.txt (Sitemap: ${SITE_URL}/sitemap.xml)`);
