import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatCompactINR, toNumber } from "../../lib/calculators";

const TOOL = getToolById("sip")!;

export function SipCalculator() {
  const [monthly, setMonthly] = useState("5000");
  const [rate, setRate] = useState("12");
  const [years, setYears] = useState("10");

  const result = useMemo(() => {
    const m = Math.max(0, toNumber(monthly));
    const annual = Math.max(0, toNumber(rate));
    const y = Math.max(0, toNumber(years));
    const n = Math.round(y * 12);
    const i = annual / 12 / 100;

    if (m === 0 || n === 0) {
      return { maturity: 0, invested: 0, gains: 0, n };
    }

    const maturity =
      i === 0 ? m * n : m * (((1 + i) ** n - 1) / i) * (1 + i);
    const invested = m * n;
    return { maturity, invested, gains: maturity - invested, n };
  }, [monthly, rate, years]);

  const investedPct = result.maturity > 0 ? (result.invested / result.maturity) * 100 : 100;

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter your monthly investment, expected return and duration.",
            "Contributions are assumed at the start of each month.",
            "See the maturity value, amount invested and estimated gains.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Returns are compounded monthly on the invested amount.",
            "Equity mutual fund returns are not guaranteed — figures are indicative.",
            "Increasing the tenure has a big effect thanks to compounding.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="sip-monthly">Monthly investment</label>
          <div className="calc-input-wrap">
            <input
              id="sip-monthly"
              type="number"
              min={0}
              inputMode="numeric"
              value={monthly}
              onChange={(event) => setMonthly(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="sip-rate">Expected return (per year)</label>
          <div className="calc-input-wrap">
            <input
              id="sip-rate"
              type="number"
              min={0}
              step="0.5"
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">%</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="sip-years">Investment duration</label>
          <div className="calc-input-wrap">
            <input
              id="sip-years"
              type="number"
              min={0}
              inputMode="numeric"
              value={years}
              onChange={(event) => setYears(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">years</span>
          </div>
        </div>
      </div>

      <CalcResult
        label="Estimated maturity value"
        value={formatCompactINR(result.maturity)}
        rows={[
          { label: "Total invested", value: formatCompactINR(result.invested) },
          { label: "Estimated returns", value: formatCompactINR(result.gains), strong: true },
          { label: "Number of instalments", value: `${result.n}` },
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
            Returns
          </span>
        </div>
      </CalcResult>
    </ToolLayout>
  );
}
