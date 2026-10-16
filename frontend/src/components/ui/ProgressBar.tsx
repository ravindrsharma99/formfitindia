interface ProgressBarProps {
  value: number;
  label?: string;
}

export function ProgressBar({ value, label }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="progress">
      <div
        className="progress__bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        aria-label={label ?? "Processing progress"}
      >
        <div className="progress__fill" style={{ width: `${clamped}%` }} />
      </div>
      <div className="progress__label">{label ? `${label} — ${clamped}%` : `${clamped}%`}</div>
    </div>
  );
}
