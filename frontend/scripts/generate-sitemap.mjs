// Generate public/sitemap.xml from the shared route manifest.
//
// Run with `npm run sitemap`; `npm run build:seo` runs it automatically before
// the production build (the file is copied from public/ into dist/ by Vite).
//
// Override the origin with VITE_SITE_URL (e.g. for a staging deploy).

import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { SITE_URL, allRoutes, priorityFor, root } from "./routes.mjs";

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
