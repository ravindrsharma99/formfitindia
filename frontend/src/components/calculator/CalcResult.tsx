import type { ReactNode } from "react";

import { cx } from "../../utils/cx";
import "../../styles/calculators.css";

export interface CalcRow {
  label: string;
  value: string;
  /** A small muted note shown after the label. */
  hint?: string;
  strong?: boolean;
}

export interface CalcResultProps {
  /** Caption for the headline figure, e.g. "Monthly EMI". */
  label: string;
  /** The headline figure, already formatted. */
  value: string;
  /** Supporting breakdown rows. */
  rows?: CalcRow[];
  /** Fine print shown under the breakdown. */
  note?: ReactNode;
  /** Optional extra content (e.g. a simple bar). */
  children?: ReactNode;
}

/**
 * The shared result card every calculator renders. Kept in one place so all the
 * calculators read the same way and stay consistent as new ones are added.
 */
export function CalcResult({ label, value, rows, note, children }: CalcResultProps) {
  return (
    <div className="calc-result" role="status" aria-live="polite">
      <div className="calc-result__hero">
        <span className="calc-result__hero-label">{label}</span>
        <span className="calc-result__hero-value">{value}</span>
      </div>

      {rows && rows.length > 0 && (
        <dl className="calc-result__rows">
          {rows.map((row) => (
            <div
              key={row.label}
              className={cx("calc-result__row", row.strong && "calc-result__row--strong")}
            >
              <dt>
                {row.label}
                {row.hint && <span className="calc-result__hint"> {row.hint}</span>}
              </dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {children}

      {note && <p className="calc-result__note">{note}</p>}
    </div>
  );
}
