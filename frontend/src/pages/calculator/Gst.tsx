import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, formatNumber, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("gst")!;

const RATES = [0.25, 3, 5, 12, 18, 28];

type Mode = "exclusive" | "inclusive";

export function GstCalculator() {
  const [amount, setAmount] = useState("1000");
  const [rate, setRate] = useState("18");
  const [mode, setMode] = useState<Mode>("exclusive");

  const rateValue = toNumber(rate);
  const amountValue = toNumber(amount);

  const { base, gst, total } = useMemo(() => {
    if (mode === "exclusive") {
      const gst = (amountValue * rateValue) / 100;
      return { base: amountValue, gst, total: amountValue + gst };
    }
    // Inclusive: the entered amount already contains GST.
    const base = rateValue === -100 ? 0 : (amountValue * 100) / (100 + rateValue);
    return { base, gst: amountValue - base, total: amountValue };
  }, [amountValue, rateValue, mode]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter the amount and the GST rate.",
            "Choose whether the amount already includes GST.",
            "Get the base value, GST amount and total.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Add GST to a price, or pull GST out of an inclusive amount.",
            "Common slabs are one tap away: 0.25%, 3%, 5%, 12%, 18%, 28%.",
            "For CGST + SGST, simply split the GST amount in half.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="gst-amount">
            {mode === "exclusive" ? "Amount (before GST)" : "Amount (including GST)"}
          </label>
          <div className="calc-input-wrap">
            <input
              id="gst-amount"
              type="number"
              min={0}
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="gst-rate">GST rate</label>
          <div className="calc-input-wrap">
            <input
              id="gst-rate"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">%</span>
          </div>
        </div>

        <div className="field calc-span-all">
          <label>Quick rates</label>
          <div className="btn-row" style={{ marginTop: 0 }}>
            {RATES.map((value) => (
              <button
                key={value}
                type="button"
                className={`btn ${rateValue === value ? "btn--primary" : "btn--ghost"}`}
                aria-pressed={rateValue === value}
                onClick={() => setRate(String(value))}
              >
                {value}%
              </button>
            ))}
          </div>
        </div>

        <div className="field calc-span-all">
          <label>Calculation</label>
          <div className="calc-segment" role="group" aria-label="GST calculation type">
            <button
              type="button"
              className={cx("calc-segment__btn", mode === "exclusive" && "calc-segment__btn--on")}
              aria-pressed={mode === "exclusive"}
              onClick={() => setMode("exclusive")}
            >
              Add GST (exclusive)
            </button>
            <button
              type="button"
              className={cx("calc-segment__btn", mode === "inclusive" && "calc-segment__btn--on")}
              aria-pressed={mode === "inclusive"}
              onClick={() => setMode("inclusive")}
            >
              Remove GST (inclusive)
            </button>
          </div>
        </div>
      </div>

      <CalcResult
        label="GST amount"
        value={formatINR(gst, 2)}
        rows={[
          { label: "Base amount", value: formatINR(base, 2) },
          { label: `GST @ ${formatNumber(rateValue, 2)}%`, value: formatINR(gst, 2) },
          { label: "Total amount", value: formatINR(total, 2), strong: true },
        ]}
        note="GST is a destination-based tax. The same rate applies to CGST + SGST (intra-state) or IGST (inter-state) — the total you pay is the same."
      />
    </ToolLayout>
  );
}
