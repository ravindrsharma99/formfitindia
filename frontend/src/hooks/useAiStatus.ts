import { useEffect, useState } from "react";

import { apiJson } from "../utils/api";

export interface AiStatus {
  enabled: boolean;
  configured: boolean;
  provider: string;
  model: string;
}

/**
 * Fetch the backend AI configuration status once on mount. Returns `null`
 * until the request resolves, or when the backend is unreachable — mirroring
 * the inline status check used by the OCR tool.
 */
export function useAiStatus(): AiStatus | null {
  const [status, setStatus] = useState<AiStatus | null>(null);

  useEffect(() => {
    apiJson<AiStatus>("/api/v1/ai/status")
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  return status;
}
