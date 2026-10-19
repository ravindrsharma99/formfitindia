import type { ToolCategory } from "../types/tool";

/**
 * Canonical label and landing-page path for each tool category.
 *
 * Shared by the header/nav, breadcrumbs, `useSeo` structured data and the
 * related-tools block so the wording stays identical everywhere.
 */
export const CATEGORY_META: Record<ToolCategory, { label: string; path: string }> = {
  image: { label: "Image Tools", path: "/image" },
  pdf: { label: "PDF Tools", path: "/pdf" },
  excel: { label: "Excel Tools", path: "/excel" },
  word: { label: "Word Tools", path: "/word" },
  ai: { label: "AI Tools", path: "/ai" },
  calculator: { label: "Calculators", path: "/calculator" },
  utility: { label: "Utility Tools", path: "/utility" },
};
