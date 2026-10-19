import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, round, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("interest")!;

type InterestType = "simple" | "compound";

export function InterestCalculator() {
  const [principal, setPrincipal] = useState("100000");
  const [rate, setRate] = useState("8");
  const [years, setYears] = useState("5");
  const [type, setType] = useState<InterestType>("compound");

  const result = useMemo(() => {
    const p = Math.max(0, toNumber(principal));
    const r = Math.max(0, toNumber(rate));
    const t = Math.max(0, toNumber(years));

    const simple = (p * r * t) / 100;
    // Compound interest, compounded annually.
    const compound = p * (1 + r / 100) ** t - p;

    return { p, simple, compound };
  }, [principal, rate, years]);

  const interest = type === "simple" ? result.simple : result.compound;
  const total = result.p + interest;

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter the principal, annual rate and number of years.",
            "Switch between simple and compound interest.",
            "See the interest earned and the final amount.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Simple interest is calculated only on the original principal.",
            "Compound interest earns interest on interest, so it grows faster.",
            "Compound figures here use annual compounding.",
          ],
        },
      ]}
    >
      <div className="field">
        <label>Interest type</label>
        <div className="calc-segment" role="group" aria-label="Interest type">
          <button
            type="button"
            className={cx("calc-segment__btn", type === "simple" && "calc-segment__btn--on")}
            aria-pressed={type === "simple"}
            onClick={() => setType("simple")}
          >
            Simple interest
          </button>
          <button
            type="button"
            className={cx("calc-segment__btn", type === "compound" && "calc-segment__btn--on")}
            aria-pressed={type === "compound"}
            onClick={() => setType("compound")}
          >
            Compound interest
          </button>
        </div>
      </div>

      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="int-principal">Principal amount</label>
          <div className="calc-input-wrap">
            <input
              id="int-principal"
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
          <label htmlFor="int-rate">Rate of interest (per year)</label>
          <div className="calc-input-wrap">
            <input
              id="int-rate"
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
          <label htmlFor="int-years">Time period</label>
          <div className="calc-input-wrap">
            <input
              id="int-years"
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
      </div>

      <CalcResult
        label={type === "simple" ? "Simple interest" : "Compound interest"}
        value={formatINR(round(interest))}
        rows={[
          { label: "Principal", value: formatINR(result.p) },
          { label: "Interest", value: formatINR(round(interest)) },
          { label: "Total amount", value: formatINR(round(total)), strong: true },
          { label: "Simple interest (for reference)", value: formatINR(round(result.simple)) },
        ]}
        note="Compound interest is compounded once a year. More frequent compounding (monthly, quarterly) yields a slightly higher amount."
      />
    </ToolLayout>
  );
}
