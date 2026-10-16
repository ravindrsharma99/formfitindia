import type { ApiErrorBody } from "../types/tool";
import { authHeader } from "./authStorage";

// Default to a same-origin, relative base ("/api/..."), which is proxied to the
// backend in development (see vite.config.ts) and served behind the same origin
// in production. Set VITE_API_BASE_URL only when the API lives on another origin.
export const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ""
).replace(/\/$/, "");

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = "error", status = 0) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

async function parseError(response: Response): Promise<ApiError> {
  let message = `Request failed (${response.status}).`;
  let code = "http_error";
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    if (body?.error?.message) {
      message = body.error.message;
      code = body.error.code ?? code;
    }
  } catch {
    // Non-JSON error body; keep the default message.
  }
  return new ApiError(message, code, response.status);
}

export interface DownloadResult {
  blob: Blob;
  filename: string;
  size: number;
  headers: Headers;
}

function serverUnreachableMessage(status: number): string {
  return (
    `The processing server did not respond correctly (error ${status}). ` +
    `It may be starting up or not running — make sure the backend is running ` +
    `on port 8000, then try again.`
  );
}

export interface HealthInfo {
  status: string;
  version: string;
  environment: string;
  database?: string;
}

/**
 * Ping the backend health endpoint. Rejects when the backend is unreachable,
 * which lets the UI show an explicit "backend down" notice instead of a
 * confusing processing error.
 */
export async function checkBackendHealth(signal?: AbortSignal): Promise<HealthInfo> {
  const response = await fetch(`${API_BASE_URL}/api/v1/health`, {
    method: "GET",
    signal,
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(`Health check failed (${response.status}).`, "health_error", response.status);
  }
  return (await response.json()) as HealthInfo;
}

function filenameFromHeaderString(rawHeaders: string, fallback: string): string {
  const match = /content-disposition:\s*([^\r\n]+)/i.exec(rawHeaders);
  if (!match) return fallback;
  const filenameMatch = /filename="?([^";]+)"?/i.exec(match[1]);
  return filenameMatch?.[1]?.trim() || fallback;
}

/**
 * POST multipart form data and receive a binary file back.
 * Uses XMLHttpRequest so upload/processing progress can be reported.
 */
export function postForFile(
  path: string,
  formData: FormData,
  options: {
    fallbackFilename?: string;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<DownloadResult> {
  const { fallbackFilename = "download", onProgress, signal } = options;
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}${path}`);
    xhr.responseType = "blob";

    // Attach the auth token when present (used by saved-history uploads).
    const headers = authHeader();
    if (headers.Authorization) {
      xhr.setRequestHeader("Authorization", headers.Authorization);
    }

    if (signal) {
      if (signal.aborted) {
        reject(new ApiError("Request cancelled.", "aborted"));
        return;
      }
      signal.addEventListener("abort", () => {
        xhr.abort();
        reject(new ApiError("Request cancelled.", "aborted"));
      });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        // Cap upload progress at 90%; the rest is server processing time.
        onProgress(Math.round((event.loaded / event.total) * 90));
      }
    };

    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const blob: Blob = xhr.response;
        onProgress?.(100);
        resolve({
          blob,
          filename: filenameFromHeaderString(
            xhr.getAllResponseHeaders() || "",
            fallbackFilename,
          ),
          size: blob.size,
          headers: new Headers(),
        });
      } else {
        // Error responses are usually JSON blobs. Some failures (e.g. the dev
        // proxy failing to reach the backend) return an empty or non-JSON body,
        // so fall back to a status-based message that explains what happened.
        let message = `Request failed (${xhr.status}).`;
        let code = "http_error";
        try {
          const text = await xhr.response.text();
          if (text) {
            try {
              const body = JSON.parse(text) as ApiErrorBody;
              message = body.error?.message ?? message;
              code = body.error?.code ?? code;
            } catch {
              if (xhr.status >= 500) {
                message = serverUnreachableMessage(xhr.status);
                code = "server_error";
              }
            }
          } else if (xhr.status >= 500) {
            message = serverUnreachableMessage(xhr.status);
            code = "server_error";
          }
        } catch {
          // ignore
        }
        reject(new ApiError(message, code, xhr.status));
      }
    };

    xhr.onerror = () =>
      reject(new ApiError("Network error. Is the backend running?", "network"));
    xhr.ontimeout = () =>
      reject(new ApiError("The request timed out.", "timeout"));
    xhr.onabort = () => reject(new ApiError("Request cancelled.", "aborted"));

    xhr.send(formData);
  });
}

export async function postForJson<T>(path: string, formData: FormData): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    body: formData,
    headers: authHeader(),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  return (await response.json()) as T;
}

/** Generic JSON request helper (auth-aware) for Phase 2 endpoints. */
export async function apiJson<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    auth?: boolean;
  } = {},
): Promise<T> {
  const { method = "GET", body, auth = false } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) Object.assign(headers, authHeader());

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

/** Download a binary resource (auth-aware), returning a Blob. */
export async function fetchBlob(
  path: string,
  auth = false,
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: auth ? authHeader() : undefined,
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return { blob: await response.blob(), filename: match?.[1]?.trim() || "download" };
}

/**
 * POST a JSON body and receive a binary file back. Used by the office
 * spreadsheet/document writers, which take JSON but return a file download.
 */
export async function postJsonForBlob(
  path: string,
  body: unknown,
  options: { fallbackFilename?: string } = {},
): Promise<{ blob: Blob; filename: string }> {
  const { fallbackFilename = "download" } = options;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeader() },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return { blob: await response.blob(), filename: match?.[1]?.trim() || fallbackFilename };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Give the browser a moment before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
