import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, round, toNumber } from "../../lib/calculators";

const TOOL = getToolById("fd")!;

const COMPOUNDING = {
  yearly: 1,
  half: 2,
  quarterly: 4,
  monthly: 12,
} as const;

type Compounding = keyof typeof COMPOUNDING;

const COMPOUNDING_LABELS: Record<Compounding, string> = {
  yearly: "Yearly",
  half: "Half-yearly",
  quarterly: "Quarterly",
  monthly: "Monthly",
};

export function FdCalculator() {
  const [principal, setPrincipal] = useState("100000");
  const [rate, setRate] = useState("7.1");
  const [years, setYears] = useState("5");
  const [compounding, setCompounding] = useState<Compounding>("quarterly");

  const result = useMemo(() => {
    const p = Math.max(0, toNumber(principal));
    const annual = Math.max(0, toNumber(rate));
    const t = Math.max(0, toNumber(years));
    const n = COMPOUNDING[compounding];

    const maturity = p > 0 ? p * (1 + annual / 100 / n) ** (n * t) : 0;
    return { principal: p, maturity, interest: maturity - p, t };
  }, [principal, rate, years, compounding]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter your deposit amount, interest rate and term.",
            "Pick how often interest is compounded.",
            "See the maturity value and total interest earned.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Most bank fixed deposits compound interest every quarter.",
            "Senior citizens usually earn a higher rate — enter it directly.",
            "Interest is taxable as per your income slab.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="fd-principal">Deposit amount</label>
          <div className="calc-input-wrap">
            <input
              id="fd-principal"
              type="number"
              min={0}
              inputMode="numeric"
              value={principal}
              onChange={(event) => setPrincipal(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="fd-rate">Interest rate (per year)</label>
          <div className="calc-input-wrap">
            <input
              id="fd-rate"
              type="number"
              min={0}
              step="0.05"
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">%</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="fd-years">Time period</label>
          <div className="calc-input-wrap">
            <input
              id="fd-years"
              type="number"
              min={0}
              step="0.5"
              inputMode="decimal"
              value={years}
              onChange={(event) => setYears(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">years</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="fd-compounding">Compounding</label>
          <select
            id="fd-compounding"
            value={compounding}
            onChange={(event) => setCompounding(event.target.value as Compounding)}
          >
            {(Object.keys(COMPOUNDING) as Compounding[]).map((key) => (
              <option key={key} value={key}>
                {COMPOUNDING_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <CalcResult
        label="Maturity amount"
        value={formatINR(round(result.maturity))}
        rows={[
          { label: "Principal", value: formatINR(result.principal) },
          { label: "Interest earned", value: formatINR(round(result.interest)), strong: true },
          { label: "Compounding", value: COMPOUNDING_LABELS[compounding] },
        ]}
        note="Assumes the interest rate stays constant for the whole term and is reinvested. TDS on interest may apply above the yearly threshold."
      />
    </ToolLayout>
  );
}
