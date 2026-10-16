/**
 * Client-side validation helpers.
 *
 * Every validator receives the raw string value of a form control and returns a
 * human-readable error message, or `null` when the value is acceptable. They are
 * pure functions so they can be used from render (via `useMemo`), event handlers
 * or unit tests, and they mirror the server-side rules so users get instant
 * feedback before a request is ever sent.
 */

export type ValidationError = string | null;
export type Validator = (value: string) => ValidationError;
export type ErrorMap = Record<string, ValidationError>;

/** True when at least one entry in the map is an error. */
export function hasErrors(errors: ErrorMap): boolean {
  return Object.values(errors).some((error) => Boolean(error));
}

/** Combine validators; returns the first error encountered. */
export function compose(...validators: Validator[]): Validator {
  return (value) => {
    for (const validate of validators) {
      const error = validate(value);
      if (error) return error;
    }
    return null;
  };
}

/** Value must not be blank. */
export function required(label = "This field"): Validator {
  return (value) => (value != null && value.trim() !== "" ? null : `${label} is required.`);
}

export function minLength(min: number, label = "This field"): Validator {
  return (value) => (value.trim().length >= min ? null : `${label} must be at least ${min} characters.`);
}

export function maxLength(max: number, label = "This field"): Validator {
  return (value) =>
    value.trim().length <= max ? null : `${label} must be ${max} characters or fewer.`;
}

export interface NumberOptions {
  label?: string;
  min?: number;
  max?: number;
  /** Require a whole number (no decimals). */
  integer?: boolean;
  /** Allow the field to be left empty (skips the other checks). */
  optional?: boolean;
}

/** Numeric value within an optional range. */
export function numberField(options: NumberOptions = {}): Validator {
  const { label = "This value", min, max, integer = false, optional = false } = options;
  return (value) => {
    const raw = value.trim();
    if (raw === "") return optional ? null : `${label} is required.`;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return `${label} must be a number.`;
    if (integer && !Number.isInteger(parsed)) return `${label} must be a whole number.`;
    if (min !== undefined && parsed < min) return `${label} must be at least ${min}.`;
    if (max !== undefined && parsed > max) return `${label} must be at most ${max}.`;
    return null;
  };
}

const SINGLE_PAGE = /^\d+$/;
const PAGE_RANGE = /^(\d+)\s*-\s*(\d+)$/;

export interface PageSelectionOptions {
  label?: string;
  /** Total pages in the document, when known. Enables range checks. */
  pageCount?: number;
  optional?: boolean;
}

/**
 * Validate a 1-based page selection such as `1,3,5-7`.
 * Mirrors the backend `parse_page_selection` rules.
 */
export function pageSelection(options: PageSelectionOptions = {}): Validator {
  const { label = "Page selection", pageCount, optional = false } = options;
  return (value) => {
    const raw = value.trim();
    if (raw === "") return optional ? null : `${label} is required.`;
    const parts = raw.split(",").map((part) => part.trim());
    if (parts.some((part) => part === "")) {
      return `Enter pages as numbers or ranges, e.g. 1,3,5-7.`;
    }
    for (const part of parts) {
      const single = SINGLE_PAGE.exec(part);
      if (single) {
        const page = Number(part);
        if (page < 1) return `Page numbers start at 1 (got ${page}).`;
        if (pageCount && page > pageCount) {
          return `Page ${page} is out of range — the document has ${pageCount} page${
            pageCount === 1 ? "" : "s"
          }.`;
        }
        continue;
      }
      const range = PAGE_RANGE.exec(part);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        if (start < 1) return `Page numbers start at 1 (got ${start}).`;
        if (start > end) return `Invalid range "${part}" — the start page is after the end page.`;
        if (pageCount && end > pageCount) {
          return `Page ${end} is out of range — the document has ${pageCount} page${
            pageCount === 1 ? "" : "s"
          }.`;
        }
        continue;
      }
      return `"${part}" is not a valid page or range. Use numbers or ranges like 1,3,5-7.`;
    }
    return null;
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function emailField(label = "Email"): Validator {
  return (value) => {
    const raw = value.trim();
    if (raw === "") return `${label} is required.`;
    return EMAIL_RE.test(raw) ? null : `Enter a valid ${label.toLowerCase()} address.`;
  };
}

export interface PasswordOptions {
  label?: string;
  min?: number;
}

export function passwordField(options: PasswordOptions = {}): Validator {
  const { label = "Password", min = 8 } = options;
  return (value) => {
    if (value === "") return `${label} is required.`;
    if (value.length < min) return `${label} must be at least ${min} characters.`;
    if (value.length > 128) return `${label} must be 128 characters or fewer.`;
    return null;
  };
}

/** Two fields must match (e.g. password confirmation). */
export function matches(other: string, label = "This field", otherLabel = "the other value"): Validator {
  return (value) => (value === other ? null : `${label} does not match ${otherLabel}.`);
}

const HEX_COLOR = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function hexColor(options: { label?: string; optional?: boolean } = {}): Validator {
  const { label = "Colour", optional = false } = options;
  return (value) => {
    const raw = value.trim();
    if (raw === "") return optional ? null : `${label} is required.`;
    return HEX_COLOR.test(raw) ? null : `${label} must be a hex value like #ffffff.`;
  };
}

/** A JSON object literal (used for advanced job parameters). */
export function jsonObject(label = "Value"): Validator {
  return (value) => {
    const raw = value.trim();
    if (raw === "") return null; // treated as empty/default
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return `${label} must be valid JSON.`;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return `${label} must be a JSON object, e.g. {"level":"high"}.`;
    }
    return null;
  };
}

/** Value must be one of the allowed options. */
export function oneOf(allowed: readonly string[], label = "This value"): Validator {
  return (value) => (allowed.includes(value) ? null : `Choose a valid ${label.toLowerCase()}.`);
}
