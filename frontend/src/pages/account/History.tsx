import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../../hooks/useAuth";
import { getToolById } from "../../constants/tools";
import { useSeo } from "../../hooks/useSeo";
import type { HistoryItem, HistoryList } from "../../types/auth";
import { ApiError, apiJson, downloadBlob, fetchBlob } from "../../utils/api";
import { formatBytes } from "../../utils/format";

interface AnalyticsResponse {
  total_runs: number;
  entries: { tool: string; count: number }[];
}

function toolLabel(toolId: string): string {
  return getToolById(toolId)?.name ?? toolId.replace(/^(image|pdf|ai)\//, "");
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function History() {
  const { user, loading, isAuthenticated, setSaveHistory } = useAuth();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useSeo({
    title: "Your history",
    description: "View and manage your saved FormFit India processing history.",
    canonicalPath: "/history",
  });

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [history, stats] = await Promise.all([
        apiJson<HistoryList>("/api/v1/history?limit=100", { auth: true }),
        apiJson<AnalyticsResponse>("/api/v1/history/analytics"),
      ]);
      setItems(history.items);
      setTotal(history.total);
      setAnalytics(stats);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load your history.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) void load();
  }, [isAuthenticated, load]);

  async function handleDownload(record: HistoryItem) {
    try {
      const { blob, filename } = await fetchBlob(
        `/api/v1/history/${record.id}/download`,
        true,
      );
      downloadBlob(blob, record.result_filename ?? filename);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Download failed.");
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiJson(`/api/v1/history/${id}`, { method: "DELETE", auth: true });
      setItems((prev) => prev.filter((item) => item.id !== id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not delete the entry.");
    }
  }

  async function handleToggleHistory(enabled: boolean) {
    try {
      await setSaveHistory(enabled);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update your preference.");
    }
  }

  if (loading) {
    return (
      <div className="page container">
        <p>Loading…</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="page container" style={{ maxWidth: 520 }}>
        <h1>Your history</h1>
        <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
          Sign in to save and revisit your recent results. Accounts are optional — the tools
          work perfectly without one.
        </p>
        <div className="btn-row">
          <Link className="btn btn--primary" to="/login" state={{ from: "/history" }}>
            Sign in
          </Link>
          <Link className="btn btn--ghost" to="/register" state={{ from: "/history" }}>
            Create account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page container">
      <h1>Your history</h1>
      <p className="hero__subtitle" style={{ fontSize: "1rem" }}>
        Signed in as <strong>{user?.email}</strong>. {total} saved item{total === 1 ? "" : "s"}.
      </p>

      <div className="info-card" style={{ marginBottom: 20 }}>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={user?.save_history ?? false}
            onChange={(e) => handleToggleHistory(e.target.checked)}
          />
          Save my results for a short time (so they can be re-downloaded here)
        </label>
        <p className="field__help" style={{ marginTop: 8 }}>
          When off, only anonymous metadata is stored. Saved files are deleted automatically.
        </p>
      </div>

      {error && (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {analytics && analytics.entries.length > 0 && (
        <section aria-labelledby="analytics-heading" style={{ marginBottom: 24 }}>
          <h2 id="analytics-heading" style={{ fontSize: "1.1rem" }}>
            Most used tools
          </h2>
          <ul className="steps">
            {analytics.entries.slice(0, 5).map((entry) => (
              <li key={entry.tool}>
                <strong>{toolLabel(entry.tool)}</strong> — {entry.count} run
                {entry.count === 1 ? "" : "s"}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="btn-row" style={{ marginBottom: 12 }}>
        <button type="button" className="btn btn--ghost" onClick={() => load()} disabled={busy}>
          {busy ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon" aria-hidden="true">
            🗂️
          </div>
          <h2 style={{ marginBottom: 4 }}>Nothing saved yet</h2>
          <p style={{ margin: 0 }}>
            Turn on “Save my results” above, then run any tool to see it here.
          </p>
        </div>
      ) : (
        <ul className="file-list">
          {items.map((item) => (
            <li className="file-item" key={item.id}>
              <span
                className="file-item__thumb"
                aria-hidden="true"
                style={{ display: "grid", placeItems: "center" }}
              >
                {item.status === "success" ? "✅" : "⚠️"}
              </span>
              <div className="file-item__body">
                <div className="file-item__name" title={toolLabel(item.tool_id)}>
                  {toolLabel(item.tool_id)}
                </div>
                <div className="file-item__meta">
                  {formatDate(item.created_at)}
                  {item.result_size ? ` • ${formatBytes(item.result_size)}` : ""}
                  {item.status === "error" && item.error_message
                    ? ` • ${item.error_message}`
                    : ""}
                </div>
              </div>
              <div className="file-item__actions">
                {item.downloadable && (
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => handleDownload(item)}
                  >
                    Download
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => handleDelete(item.id)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
