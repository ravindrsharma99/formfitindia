import { useEffect, useState } from "react";

import { checkBackendHealth } from "../../utils/api";

/**
 * Non-blocking notice shown only when the processing backend cannot be
 * reached. It makes the most common failure ("the server isn't running")
 * obvious, instead of letting every tool fail with a generic error.
 */
export function BackendStatus() {
  const [isDown, setIsDown] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    let current: AbortController | null = null;

    async function ping() {
      current?.abort();
      current = new AbortController();
      try {
        await checkBackendHealth(current.signal);
        if (active) setIsDown(false);
      } catch {
        if (active) setIsDown(true);
      } finally {
        if (active) setChecked(true);
      }
    }

    ping();
    const interval = window.setInterval(ping, 15000);
    window.addEventListener("focus", ping);
    return () => {
      active = false;
      current?.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", ping);
    };
  }, []);

  if (!checked || !isDown) return null;

  return (
    <div className="backend-banner" role="alert">
      <span aria-hidden="true">⚠️</span>
      <span>
        Can’t reach the processing server. Make sure the backend is running on
        port 8000, then reload.
      </span>
    </div>
  );
}
