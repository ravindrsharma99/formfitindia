import { SITE_NAME, SITE_URL, absoluteUrl } from "../constants/site";

/**
 * JSON-LD builders for schema.org structured data.
 *
 * Each builder returns a plain object ready to be passed to `useSeo({ jsonLd })`.
 * Everything is typed loosely (`Record<string, unknown>`) because schema.org
 * documents are open-ended, but the shape mirrors Google's documented recipes.
 */

export interface Crumb {
  name: string;
  /** Site-relative path (e.g. "/pdf/merge"). */
  path: string;
}

export interface ToolSummary {
  name: string;
  /** Longer description used on the tool page. */
  description: string;
  /** Route path. */
  path: string;
  /** Optional keywords describing the tool (used by SoftwareApplication). */
  keywords?: string[];
}

/** BreadcrumbList — e.g. Home → PDF Tools → Merge PDF. */
export function breadcrumbList(crumbs: Crumb[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

/** SoftwareApplication — describes an individual free web tool. */
export function softwareApplication(tool: ToolSummary): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: tool.name,
    description: tool.description,
    url: absoluteUrl(tool.path),
    applicationCategory: "WebApplication",
    applicationSubCategory: "UtilityApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires a modern browser with JavaScript enabled.",
    isAccessibleForFree: true,
    ...(tool.keywords?.length ? { keywords: tool.keywords.join(", ") } : {}),
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "INR",
    },
  };
}

/** ItemList — an ordered list of tools on a category page. */
export function itemList(name: string, tools: { name: string; path: string }[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: tools.length,
    itemListElement: tools.map((tool, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: tool.name,
      url: absoluteUrl(tool.path),
    })),
  };
}

/** CollectionPage — a category landing page that lists a set of tools. */
export function collectionPage(options: {
  name: string;
  description: string;
  /** Site-relative path of the category page. */
  path: string;
  tools: { name: string; path: string }[];
}): Record<string, unknown> {
  const { name, description, path, tools } = options;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description,
    url: absoluteUrl(path),
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
    },
    mainEntity: itemList(name, tools),
  };
}
