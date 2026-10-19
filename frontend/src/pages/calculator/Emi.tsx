import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, round, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("emi")!;

type TenureUnit = "years" | "months";

export function EmiCalculator() {
  const [principal, setPrincipal] = useState("500000");
  const [rate, setRate] = useState("9");
  const [tenure, setTenure] = useState("5");
  const [unit, setUnit] = useState<TenureUnit>("years");

  const result = useMemo(() => {
    const p = Math.max(0, toNumber(principal));
    const annual = Math.max(0, toNumber(rate));
    const t = Math.max(0, toNumber(tenure));
    const months = Math.round(unit === "years" ? t * 12 : t);
    const monthly = annual / 12 / 100;

    if (p === 0 || months === 0) {
      return { emi: 0, months, interest: 0, total: 0, principal: p };
    }

    const emi =
      monthly === 0
        ? p / months
        : (p * monthly * (1 + monthly) ** months) / ((1 + monthly) ** months - 1);
    const total = emi * months;
    return { emi, months, interest: total - p, total, principal: p };
  }, [principal, rate, tenure, unit]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter the loan amount, interest rate and tenure.",
            "EMI is calculated with the standard reducing-balance formula.",
            "See the monthly EMI, total interest and total payable.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Works for home, car, personal, education and gold loans.",
            "A longer tenure lowers the EMI but raises total interest.",
            "Your bank's EMI may vary slightly with fees and rounding.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="emi-principal">Loan amount</label>
          <div className="calc-input-wrap">
            <input
              id="emi-principal"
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
          <label htmlFor="emi-rate">Interest rate (per year)</label>
          <div className="calc-input-wrap">
            <input
              id="emi-rate"
              type="number"
              min={0}
              step="0.1"
              inputMode="decimal"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">%</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="emi-tenure">Loan tenure</label>
          <input
            id="emi-tenure"
            type="number"
            min={0}
            inputMode="numeric"
            value={tenure}
            onChange={(event) => setTenure(event.target.value)}
          />
        </div>

        <div className="field">
          <label>Tenure unit</label>
          <div className="calc-segment" role="group" aria-label="Tenure unit">
            <button
              type="button"
              className={cx("calc-segment__btn", unit === "years" && "calc-segment__btn--on")}
              aria-pressed={unit === "years"}
              onClick={() => setUnit("years")}
            >
              Years
            </button>
            <button
              type="button"
              className={cx("calc-segment__btn", unit === "months" && "calc-segment__btn--on")}
              aria-pressed={unit === "months"}
              onClick={() => setUnit("months")}
            >
              Months
            </button>
          </div>
        </div>
      </div>

      <CalcResult
        label="Monthly EMI"
        value={formatINR(round(result.emi))}
        rows={[
          { label: "Principal amount", value: formatINR(result.principal) },
          { label: "Total interest", value: formatINR(round(result.interest)) },
          { label: "Total payment", value: formatINR(round(result.total)), strong: true },
          { label: "Number of EMIs", value: `${result.months} month${result.months === 1 ? "" : "s"}` },
        ]}
        note="Uses the reducing-balance EMI formula. Actual figures from your lender may differ due to processing fees, insurance and rounding."
      />
    </ToolLayout>
  );
}
