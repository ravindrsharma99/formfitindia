import { useEffect } from "react";

import { CATEGORY_META } from "../constants/categories";
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_ALT,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SITE_DESCRIPTION,
  SITE_NAME,
  absoluteUrl,
} from "../constants/site";
import { TOOLS } from "../constants/tools";
import { breadcrumbList, softwareApplication } from "../seo/structuredData";

export type SeoType = "website" | "article";

/**
 * Directives applied to every indexable page. `max-image-preview:large` lets
 * Google show a large thumbnail in Discover/Search, and the snippet limits ask
 * crawlers not to truncate our well-written descriptions.
 */
const ROBOTS_INDEX = "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
const ROBOTS_NOINDEX = "noindex, nofollow";

export interface SeoOptions {
  title: string;
  description?: string;
  /** Path (without origin) used for the canonical link. Defaults to the current path. */
  canonicalPath?: string;
  /** Social sharing image — a site-relative path or absolute URL. */
  image?: string;
  /** Accessible description of the social image (recommended for a11y + OG). */
  imageAlt?: string;
  /** Open Graph type. Defaults to "website". */
  type?: SeoType;
  /** When true, emit `noindex, nofollow` robots directives. */
  noindex?: boolean;
  /** Keywords for the `keywords` meta tag (array or comma-separated string). */
  keywords?: string[] | string;
  /** One or more JSON-LD objects to inject as `<script type="application/ld+json">`. */
  jsonLd?: object | object[];
}

const JSONLD_SELECTOR = 'script[data-seo="jsonld"]';

function upsertMeta(attr: "name" | "property", key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel: string, href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

/** Remove the query string and hash from a path so it is safe for a canonical. */
function stripQueryAndHash(path: string): string {
  const [withoutHash] = path.split("#");
  const [withoutQuery] = withoutHash.split("?");
  return withoutQuery;
}

function removeInjectedJsonLd(): void {
  document.head.querySelectorAll(JSONLD_SELECTOR).forEach((el) => el.remove());
}

/**
 * Sets document title, description, canonical URL, Open Graph / Twitter tags,
 * robots directives and JSON-LD structured data for SEO.
 *
 * All tags are created on demand and updated in place. When the hook unmounts
 * it clears the `noindex` directive (so navigation never leaves the site
 * accidentally de-indexed) and removes its injected JSON-LD scripts.
 */
export function useSeo({
  title,
  description,
  canonicalPath,
  image,
  imageAlt,
  type = "website",
  noindex = false,
  keywords,
  jsonLd,
}: SeoOptions): void {
  // Serialise the variable-shaped options so the effect only re-runs when their
  // *content* changes (callers commonly pass fresh inline arrays/objects).
  //
  // A page whose canonical path is a registered tool automatically receives
  // BreadcrumbList + SoftwareApplication structured data (and that tool's
  // keywords), unless the caller supplied their own JSON-LD. Keeping the
  // default here means every tool page is covered — including the few that
  // don't render through <ToolLayout>.
  const tool = canonicalPath
    ? TOOLS.find((candidate) => candidate.path === canonicalPath)
    : undefined;

  const resolvedKeywords = keywords ?? tool?.keywords;
  const keywordsValue = resolvedKeywords
    ? Array.isArray(resolvedKeywords)
      ? resolvedKeywords.join(", ")
      : resolvedKeywords
    : "";

  const resolvedJsonLd =
    jsonLd ??
    (tool
      ? [
          breadcrumbList([
            { name: "Home", path: "/" },
            {
              name: CATEGORY_META[tool.category].label,
              path: CATEGORY_META[tool.category].path,
            },
            { name: tool.name, path: tool.path },
          ]),
          softwareApplication({
            name: tool.name,
            description: tool.description,
            path: tool.path,
            keywords: tool.keywords,
          }),
        ]
      : undefined);

  const jsonLdValue = resolvedJsonLd ? JSON.stringify(resolvedJsonLd) : "";
  const fullTitle = title.includes("FormFit") ? title : `${title} | ${SITE_NAME}`;

  useEffect(() => {
    document.title = fullTitle;

    const path = stripQueryAndHash(canonicalPath ?? window.location.pathname) || "/";
    const url = absoluteUrl(path);
    const imageUrl = absoluteUrl(image ?? DEFAULT_OG_IMAGE);
    const metaDescription = description ?? SITE_DESCRIPTION;

    // Primary meta.
    upsertMeta("name", "description", metaDescription);
    upsertMeta("name", "robots", noindex ? ROBOTS_NOINDEX : ROBOTS_INDEX);
    upsertLink("canonical", url);

    const altText = imageAlt ?? DEFAULT_OG_IMAGE_ALT;

    // Open Graph.
    upsertMeta("property", "og:title", fullTitle);
    upsertMeta("property", "og:description", metaDescription);
    upsertMeta("property", "og:url", url);
    upsertMeta("property", "og:type", type);
    upsertMeta("property", "og:site_name", SITE_NAME);
    upsertMeta("property", "og:image", imageUrl);
    upsertMeta("property", "og:image:width", String(OG_IMAGE_WIDTH));
    upsertMeta("property", "og:image:height", String(OG_IMAGE_HEIGHT));
    upsertMeta("property", "og:image:alt", altText);
    upsertMeta("property", "og:locale", "en_IN");

    // Twitter.
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", fullTitle);
    upsertMeta("name", "twitter:description", metaDescription);
    upsertMeta("name", "twitter:image", imageUrl);
    upsertMeta("name", "twitter:image:alt", altText);

    // Keywords (only when provided).
    if (keywordsValue) {
      upsertMeta("name", "keywords", keywordsValue);
    }

    // JSON-LD: always clear previously injected scripts (this hook owns them).
    removeInjectedJsonLd();
    if (jsonLdValue) {
      const parsed: unknown = JSON.parse(jsonLdValue);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        const script = document.createElement("script");
        script.type = "application/ld+json";
        script.setAttribute("data-seo", "jsonld");
        script.textContent = JSON.stringify(item);
        document.head.appendChild(script);
      }
    }

    return () => {
      // Never leave a page de-indexed after navigating away.
      upsertMeta("name", "robots", ROBOTS_INDEX);
      removeInjectedJsonLd();
    };
  }, [fullTitle, description, canonicalPath, image, imageAlt, type, noindex, keywordsValue, jsonLdValue]);
}
