export type ToolCategory =
  | "image"
  | "pdf"
  | "excel"
  | "word"
  | "ai"
  | "calculator"
  | "utility";

export type ToolStatus = "available" | "coming-soon";

export interface Tool {
  /** URL slug, also used as the backend tool id for analytics. */
  id: string;
  name: string;
  category: ToolCategory;
  /** Short description used on cards. */
  shortDescription: string;
  /** Longer description used on the tool page (SEO). */
  description: string;
  /** Route path. */
  path: string;
  status: ToolStatus;
  /** Keywords for directory search. */
  keywords: string[];
  /** Emoji used as a lightweight icon. */
  icon: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export type ProcessingStatus =
  | "idle"
  | "validating"
  | "ready"
  | "processing"
  | "done"
  | "error";
