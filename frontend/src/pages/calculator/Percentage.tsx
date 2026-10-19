import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatNumber, round, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("percentage")!;

type Mode = "of" | "is" | "change";

const MODE_LABELS: Record<Mode, string> = {
  of: "What is X% of Y?",
  is: "X is what % of Y?",
  change: "Percentage change",
};

export function PercentageCalculator() {
  const [mode, setMode] = useState<Mode>("of");
  const [a, setA] = useState("15");
  const [b, setB] = useState("200");

  const x = toNumber(a);
  const y = toNumber(b);

  const { value, label, suffix, note } = useMemo(() => {
    if (mode === "of") {
      return {
        value: (x / 100) * y,
        label: `${formatNumber(x, 2)}% of ${formatNumber(y, 2)} is`,
        suffix: "",
        note: "Multiply the percentage by the number and divide by 100.",
      };
    }
    if (mode === "is") {
      return {
        value: y === 0 ? 0 : (x / y) * 100,
        label: `${formatNumber(x, 2)} as a percentage of ${formatNumber(y, 2)} is`,
        suffix: "%",
        note: "Divide the first number by the second, then multiply by 100.",
      };
    }
    return {
      value: x === 0 ? 0 : ((y - x) / x) * 100,
      label: `Change from ${formatNumber(x, 2)} to ${formatNumber(y, 2)} is`,
      suffix: "%",
      note: "A positive result is an increase; a negative result is a decrease.",
    };
  }, [mode, x, y]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Pick one of the three percentage questions.",
            "Type the two numbers involved.",
            "The answer updates as you type.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Works for discounts, marks, growth rates and proportions.",
            "Handles decimals — just type them in.",
            "No rounding is applied to your inputs.",
          ],
        },
      ]}
    >
      <div className="field">
        <label>What do you want to find?</label>
        <div className="calc-segment" role="group" aria-label="Percentage calculation type">
          {(Object.keys(MODE_LABELS) as Mode[]).map((key) => (
            <button
              key={key}
              type="button"
              className={cx("calc-segment__btn", mode === key && "calc-segment__btn--on")}
              aria-pressed={mode === key}
              onClick={() => setMode(key)}
            >
              {MODE_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="pct-a">
            {mode === "of" ? "Percentage (X%)" : mode === "is" ? "Number (X)" : "From value"}
          </label>
          <input
            id="pct-a"
            type="number"
            inputMode="decimal"
            value={a}
            onChange={(event) => setA(event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="pct-b">
            {mode === "of" ? "Of number (Y)" : mode === "is" ? "Total (Y)" : "To value"}
          </label>
          <input
            id="pct-b"
            type="number"
            inputMode="decimal"
            value={b}
            onChange={(event) => setB(event.target.value)}
          />
        </div>
      </div>

      <CalcResult
        label={label}
        value={`${formatNumber(round(value, 2), 2)}${suffix}`}
        rows={[
          { label: "Value A", value: formatNumber(x, 2) },
          { label: "Value B", value: formatNumber(y, 2) },
        ]}
        note={note}
      />
    </ToolLayout>
  );
}
