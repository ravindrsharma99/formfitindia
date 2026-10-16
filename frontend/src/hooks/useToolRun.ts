import { useCallback, useRef, useState } from "react";

import { getToolByPath } from "../constants/tools";
import { useAuth } from "./useAuth";
import type { ProcessingStatus } from "../types/tool";
import {
  ApiError,
  downloadBlob,
  postForFile,
  postForJson,
  type DownloadResult,
} from "../utils/api";

export interface ToolRunState {
  status: ProcessingStatus;
  progress: number;
  error: string | null;
  result: DownloadResult | null;
}

/** Turn an API path like "/api/v1/image/compress" into a tool id. */
function deriveToolId(path: string): string {
  const routePath = path.replace(/^\/api\/v1/, "");
  const tool = getToolByPath(routePath);
  if (tool) return tool.id;
  return routePath.replace(/^\//, "");
}

/**
 * Runs a single processing request via the shared API client, tracking
 * progress, errors and the resulting downloadable file.
 */
export function useToolRun() {
  const { user } = useAuth();
  const abortRef = useRef<AbortController | null>(null);
  const [state, setState] = useState<ToolRunState>({
    status: "idle",
    progress: 0,
    error: null,
    result: null,
  });

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState({ status: "idle", progress: 0, error: null, result: null });
  }, []);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const run = useCallback(
    async (
      path: string,
      formData: FormData,
      options: { fallbackFilename?: string } = {},
    ): Promise<DownloadResult | null> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setState({ status: "processing", progress: 0, error: null, result: null });

      try {
        const result = await postForFile(path, formData, {
          fallbackFilename: options.fallbackFilename,
          signal: controller.signal,
          onProgress: (percent) =>
            setState((prev) =>
              prev.status === "processing" ? { ...prev, progress: percent } : prev,
            ),
        });
        setState({ status: "done", progress: 100, error: null, result });

        // Opt-in: save this result to the user's short-lived history.
        if (user?.save_history) {
          const historyForm = new FormData();
          historyForm.append("tool_id", deriveToolId(path));
          historyForm.append("status", "success");
          historyForm.append("result_filename", result.filename);
          historyForm.append("file", result.blob, result.filename);
          postForJson("/api/v1/history", historyForm).catch(() => {
            /* History saving is best-effort and must never affect the result. */
          });
        }
        return result;
      } catch (err) {
        if (err instanceof ApiError && err.code === "aborted") {
          setState({ status: "idle", progress: 0, error: null, result: null });
          return null;
        }
        const message =
          err instanceof ApiError
            ? err.message
            : "Something went wrong while processing your file. Please try again.";
        setState({ status: "error", progress: 0, error: message, result: null });
        return null;
      } finally {
        abortRef.current = null;
      }
    },
    [user?.save_history],
  );

  // Perform the download directly from the current result. Previously this ran
  // inside a setState updater, which React StrictMode invokes twice in dev and
  // therefore triggered two downloads per click.
  const download = useCallback(
    (filename?: string) => {
      if (state.result) {
        downloadBlob(state.result.blob, filename ?? state.result.filename);
      }
    },
    [state.result],
  );

  return {
    ...state,
    isProcessing: state.status === "processing",
    run,
    reset,
    cancel,
    download,
  };
}
