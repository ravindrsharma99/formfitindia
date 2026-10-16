/**
 * Cloudflare Worker entry point for the FormFit India frontend.
 *
 * The site itself is a static SPA served by the assets binding (./dist). This
 * script exists for one reason: it reverse-proxies `/api/*` to the FastAPI
 * backend on Render, so the browser talks to its *own* origin.
 *
 * Why a proxy instead of pointing the app straight at Render:
 *   - no CORS at all — no preflight round-trip and no allow-list of frontend
 *     hostnames to keep in sync (works on *.workers.dev today, on
 *     formfitindia.in later, unchanged);
 *   - the frontend therefore needs no VITE_API_BASE_URL: it keeps calling
 *     relative `/api/...` paths.
 *
 * Routing: wrangler.jsonc sets `assets.run_worker_first: ["/api/*"]`, so only
 * /api/* requests reach this code. Everything else is handled by the assets
 * binding — including the single-page-app fallback for deep links — exactly as
 * it was before this Worker existed.
 *
 * `npm run dev` does not use this file: vite.config.ts proxies /api to
 * 127.0.0.1:8000 while developing.
 */

interface AssetBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  /** Binding to the built frontend in ./dist. */
  ASSETS: AssetBinding;
  /** Origin of the FastAPI backend; configured in wrangler.jsonc (`vars`). */
  API_ORIGIN: string;
}

/** Paths owned by the backend. */
const API_PREFIX = "/api/";

function jsonError(detail: string, status: number): Response {
  return new Response(JSON.stringify({ detail }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Static asset (or SPA fallback) — the assets binding applies
    // html_handling and not_found_handling for us.
    if (!url.pathname.startsWith(API_PREFIX)) {
      return env.ASSETS.fetch(request);
    }

    const origin = (env.API_ORIGIN ?? "").trim().replace(/\/+$/, "");
    if (!origin) {
      return jsonError(
        "The FormFit API origin is not configured for this deployment.",
        503,
      );
    }

    // Same path + query, different origin.
    const target = new URL(url.pathname + url.search, origin);

    // `Host` comes from the target URL; forwarding the Worker's own hostname
    // would trip the backend's TrustedHost allow-list.
    const headers = new Headers(request.headers);
    headers.delete("host");

    try {
      return await fetch(
        new Request(target, {
          method: request.method,
          headers,
          body: request.body,
          redirect: "manual",
        }),
      );
    } catch {
      return jsonError(
        "The FormFit API is unreachable right now. The free Render plan sleeps " +
          "after inactivity and can take up to a minute to wake up — please retry.",
        502,
      );
    }
  },
};
