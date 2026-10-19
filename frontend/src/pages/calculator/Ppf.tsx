import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatCompactINR, toNumber } from "../../lib/calculators";

const TOOL = getToolById("ppf")!;

export function PpfCalculator() {
  const [yearly, setYearly] = useState("150000");
  const [years, setYears] = useState("15");
  const [rate, setRate] = useState("7.1");

  const result = useMemo(() => {
    const invest = Math.max(0, toNumber(yearly));
    const y = Math.round(Math.max(0, toNumber(years)));
    const r = Math.max(0, toNumber(rate)) / 100;

    // PPF: contribution at the start of each year, compounded annually.
    let balance = 0;
    for (let i = 0; i < y; i += 1) {
      balance = (balance + invest) * (1 + r);
    }
    const invested = invest * y;
    return { maturity: balance, invested, interest: balance - invested, y };
  }, [yearly, years, rate]);

  const investedPct = result.maturity > 0 ? (result.invested / result.maturity) * 100 : 100;

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter your yearly contribution, tenure and current PPF rate.",
            "Contributions are assumed at the start of each financial year.",
            "See the maturity value, amount invested and interest earned.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "PPF has a 15-year lock-in, extendable in blocks of 5 years.",
            "The maximum you can invest in a year is ₹1,50,000.",
            "Interest and maturity are fully tax-free (EEE).",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="ppf-yearly">Yearly investment</label>
          <div className="calc-input-wrap">
            <input
              id="ppf-yearly"
              type="number"
              min={0}
              max={150000}
              inputMode="numeric"
              value={yearly}
              onChange={(event) => setYearly(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
          <span className="field__help">Maximum ₹1,50,000 per financial year.</span>
        </div>

        <div className="field">
          <label htmlFor="ppf-years">Tenure</label>
          <div className="calc-input-wrap">
            <input
              id="ppf-years"
              type="number"
              min={1}
              max={50}
              inputMode="numeric"
              value={years}
              onChange={(event) => setYears(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">years</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="ppf-rate">Interest rate (per year)</label>
          <div className="calc-input-wrap">
            <input
              id="ppf-rate"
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
      </div>

      <CalcResult
        label="Maturity value"
        value={formatCompactINR(result.maturity)}
        rows={[
          { label: "Total invested", value: formatCompactINR(result.invested) },
          { label: "Interest earned", value: formatCompactINR(result.interest), strong: true },
          { label: "Tenure", value: `${result.y} year${result.y === 1 ? "" : "s"}` },
        ]}
      >
        <div className="calc-bar" aria-hidden="true">
          <div className="calc-bar__part calc-bar__part--a" style={{ width: `${investedPct}%` }} />
          <div className="calc-bar__part calc-bar__part--b" style={{ width: `${100 - investedPct}%` }} />
        </div>
        <div className="calc-legend">
          <span>
            <span className="calc-legend__dot calc-legend__dot--a" />
            Invested
          </span>
          <span>
            <span className="calc-legend__dot calc-legend__dot--b" />
            Interest
          </span>
        </div>
      </CalcResult>
    </ToolLayout>
  );
}
