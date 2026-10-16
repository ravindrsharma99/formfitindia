interface Stat {
  label: string;
  value: string;
}

interface ResultPanelProps {
  title?: string;
  stats?: Stat[];
  /** Preview URL for an image result (optional). */
  previewUrl?: string;
  previewAlt?: string;
  onDownload: () => void;
  onReset: () => void;
  downloadLabel?: string;
  /** Extra note shown under the buttons. */
  children?: React.ReactNode;
}

export function ResultPanel({
  title = "Your file is ready",
  stats,
  previewUrl,
  previewAlt = "Result preview",
  onDownload,
  onReset,
  downloadLabel = "Download",
  children,
}: ResultPanelProps) {
  return (
    <div className="result-card" role="region" aria-label={title}>
      <div className="result-card__body">
        <div className="status status--success" role="status">
          <span aria-hidden="true">✅</span>
          <span>{title}</span>
        </div>

        {stats && stats.length > 0 && (
          <div className="result-card__stats">
            {stats.map((stat) => (
              <div className="stat" key={stat.label}>
                <div className="stat__value">{stat.value}</div>
                <div className="stat__label">{stat.label}</div>
              </div>
            ))}
          </div>
        )}

        {previewUrl && (
          <img className="preview-image" src={previewUrl} alt={previewAlt} />
        )}

        {children}

        <div className="btn-row">
          <button type="button" className="btn btn--primary" onClick={onDownload}>
            ⬇ {downloadLabel}
          </button>
          <button type="button" className="btn btn--ghost" onClick={onReset}>
            ↺ Start over
          </button>
        </div>
      </div>
    </div>
  );
}
