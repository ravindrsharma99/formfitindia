/**
 * Central site-wide SEO constants.
 *
 * `SITE_URL` defaults to the production domain but can be overridden per
 * environment with `VITE_SITE_URL` (useful for staging/preview deploys so the
 * canonical and Open Graph URLs point at the right host).
 */

function normaliseSiteUrl(value: string | undefined): string {
  if (!value) return "https://formfitindia.in";
  return value.replace(/\/+$/, "");
}

/** Canonical origin for the site, without a trailing slash. */
export const SITE_URL: string = normaliseSiteUrl(import.meta.env.VITE_SITE_URL);

/** Brand name used in titles, structured data and Open Graph tags. */
export const SITE_NAME = "FormFit India";

/** BCP-47 language tag for the whole site (used in `<html lang>` and schema). */
export const SITE_LANG = "en-IN";

/** Open Graph locale (underscore form). */
export const SITE_LOCALE = "en_IN";

/** Short name for PWA / mobile home-screen contexts. */
export const SITE_SHORT_NAME = "FormFit";

/** Default meta description used when a page does not provide one. */
export const SITE_DESCRIPTION =
  "Free online image, PDF, Excel and Word tools. Compress, resize, convert, merge, split and edit files in your browser — fast, private and no sign-up.";

/** Default social sharing image (path, resolved to an absolute URL on use). */
export const DEFAULT_OG_IMAGE = "/og-image.png";

/** Accessible alt text for the default social sharing image. */
export const DEFAULT_OG_IMAGE_ALT =
  "FormFit India — free online image and PDF tools";

/** Open Graph image dimensions. */
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** Brand colours (kept in sync with the theme-color in index.html). */
export const THEME_COLOR = "#0b6e4f";

/**
 * Turn a site-relative path into an absolute URL using `SITE_URL`.
 * Already-absolute URLs (any scheme) are returned unchanged.
 */
export function absoluteUrl(path: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${clean}`;
}
