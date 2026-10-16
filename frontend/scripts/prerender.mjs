// Pre-render every public route to static HTML.
//
// Why: FormFit is a client-rendered React SPA. Without this step, a crawler or
// social scraper that does not execute JavaScript sees only the generic
// index.html — the per-page <title>, description, canonical, Open Graph tags
// and JSON-LD are injected at runtime by useSeo. This script loads the built
// site in a headless browser and writes the resulting DOM to
// dist/<route>/index.html, so every URL ships complete, crawlable HTML.
//
// Zero-cost and optional: `npm run build` still works on its own. Run
// `npm run build:seo` to generate sitemap + build + pre-render. If no Chrome /
// Chromium is found the script warns and exits 0 (set PRERENDER_STRICT=1 to
// make a missing browser a hard failure).
//
// While pre-rendering, all /api/** requests are stubbed so BackendStatus never
// bakes a "server unreachable" notice into the static HTML.

import { readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";

import { allRoutes, root as projectRoot } from "./routes.mjs";

const DIST = resolve(projectRoot, "dist");
const PORT = Number(process.env.PRERENDER_PORT || 0);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function mimeFor(file) {
  const dot = file.lastIndexOf(".");
  return (dot >= 0 && MIME[file.slice(dot).toLowerCase()]) || "application/octet-stream";
}

/** The file at `candidate`, or null when it is missing / not a file. */
function fileOrNull(candidate) {
  try {
    return statSync(candidate).isFile() ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * Minimal static server for `dist/` with an SPA fallback to index.html. Used
 * only for the duration of the pre-render.
 */
function startStaticServer() {
  const indexFile = resolve(DIST, "index.html");

  return createServer((req, res) => {
    const { pathname } = new URL(req.url || "/", "http://localhost");
    const decoded = decodeURIComponent(pathname);

    const candidates = [
      resolve(DIST, `.${decoded}`),
      resolve(DIST, `.${decoded}`, "index.html"),
      indexFile,
    ];

    for (const candidate of candidates) {
      const file = fileOrNull(candidate);
      if (!file) continue;
      res.setHeader("Content-Type", mimeFor(file));
      res.end(readFileSync(file));
      return;
    }

    res.statusCode = 404;
    res.end("Not found");
  });
}

// --- Chrome discovery -------------------------------------------------------

const CHROME_CANDIDATES = [
  process.env.PRERENDER_CHROME_PATH,
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/usr/bin/microsoft-edge",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

function findChrome() {
  return CHROME_CANDIDATES.find((candidate) => fileOrNull(candidate));
}

// --- Pre-render -------------------------------------------------------------

function outputFile(route) {
  if (route === "/") return resolve(DIST, "index.html");
  return resolve(DIST, route.replace(/^\/+/, ""), "index.html");
}

async function main() {
  if (!fileOrNull(resolve(DIST, "index.html"))) {
    console.error("✗ No dist/index.html found. Run `npm run build` first.");
    process.exit(1);
  }

  let chromium;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    console.warn("⚠ playwright-core is not installed — skipping pre-render.");
    console.warn("  Install it with: npm i -D playwright-core");
    process.exit(0);
  }

  const executablePath = findChrome();
  if (!executablePath) {
    console.warn("⚠ No Chrome/Chromium executable found — skipping pre-render.");
    console.warn("  Set PRERENDER_CHROME_PATH to your browser's binary to enable it.");
    process.exit(process.env.PRERENDER_STRICT === "1" ? 1 : 0);
  }

  const routes = allRoutes();
  console.log(`Pre-rendering ${routes.length} routes with:\n  ${executablePath}`);

  const server = startStaticServer();
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const origin = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch({
    executablePath,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: "Mozilla/5.0 (compatible; FormFitPrerender/1.0; +https://formfitindia.in)",
  });

  // Stub the API so BackendStatus renders nothing and no request can fail.
  await context.route("**/api/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ status: "ok" }),
    }),
  );

  const page = await context.newPage();
  let homeHtml = "";
  let rendered = 0;

  try {
    for (const route of routes) {
      await page.goto(`${origin}${route === "/" ? "/" : route}`, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      // Wait for React to mount, then for useSeo's effect to flush.
      await page
        .waitForFunction(
          () => {
            const container = document.getElementById("root");
            return Boolean(container && container.children.length > 0);
          },
          { timeout: 15000 },
        )
        .catch(() => {});
      await page.waitForTimeout(120);

      const html = await page.content();
      const file = outputFile(route);
      await mkdir(resolve(file, ".."), { recursive: true });
      await writeFile(file, html, "utf8");

      if (route === "/") homeHtml = html;
      rendered += 1;
      console.log(`  ✓ ${route}`);
    }

    // GitHub Pages-style SPA fallback for unknown paths.
    if (homeHtml) {
      await writeFile(resolve(DIST, "404.html"), homeHtml, "utf8");
    }
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    await new Promise((done) => server.close(done));
  }

  console.log(`\n✓ Pre-rendered ${rendered}/${routes.length} routes into dist/`);
}

main().catch((error) => {
  console.error("✗ Pre-render failed:", error);
  process.exit(1);
});
