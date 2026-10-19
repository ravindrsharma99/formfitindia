import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, round, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("income-tax")!;

type Regime = "new" | "old";

interface Slab {
  /** Upper bound of the slab (exclusive), in rupees. */
  upTo: number;
  rate: number;
}

/** New-regime slabs for FY 2025-26 (AY 2026-27). */
const NEW_SLABS: Slab[] = [
  { upTo: 400000, rate: 0 },
  { upTo: 800000, rate: 0.05 },
  { upTo: 1200000, rate: 0.1 },
  { upTo: 1600000, rate: 0.15 },
  { upTo: 2000000, rate: 0.2 },
  { upTo: 2400000, rate: 0.25 },
  { upTo: Infinity, rate: 0.3 },
];

/** Old-regime slabs (individual below 60). */
const OLD_SLABS: Slab[] = [
  { upTo: 250000, rate: 0 },
  { upTo: 500000, rate: 0.05 },
  { upTo: 1000000, rate: 0.2 },
  { upTo: Infinity, rate: 0.3 },
];

const NEW_STD_DEDUCTION = 75000;
const OLD_STD_DEDUCTION = 50000;

function taxFromSlabs(taxable: number, slabs: Slab[]): number {
  let tax = 0;
  let lower = 0;
  for (const slab of slabs) {
    if (taxable <= lower) break;
    const slice = Math.min(taxable, slab.upTo) - lower;
    tax += slice * slab.rate;
    lower = slab.upTo;
  }
  return tax;
}

function surchargeRate(taxable: number, regime: Regime): number {
  if (taxable > 20000000) return regime === "old" ? 0.37 : 0.25;
  if (taxable > 10000000) return 0.15;
  if (taxable > 5000000) return 0.1;
  return 0;
}

export function IncomeTaxCalculator() {
  const [income, setIncome] = useState("1200000");
  const [regime, setRegime] = useState<Regime>("new");
  const [deductions, setDeductions] = useState("0");
  const [salaried, setSalaried] = useState(true);

  const result = useMemo(() => {
    const gross = Math.max(0, toNumber(income));
    const standard = salaried ? (regime === "new" ? NEW_STD_DEDUCTION : OLD_STD_DEDUCTION) : 0;
    // Chapter VI-A style deductions are only allowed under the old regime.
    const other = regime === "old" ? Math.max(0, toNumber(deductions)) : 0;
    const taxable = Math.max(0, gross - standard - other);
    const slabs = regime === "new" ? NEW_SLABS : OLD_SLABS;

    const taxBeforeRebate = taxFromSlabs(taxable, slabs);
    const rebateLimit = regime === "new" ? 1200000 : 500000;
    const rebate = taxable <= rebateLimit ? taxBeforeRebate : 0;
    const taxAfterRebate = taxBeforeRebate - rebate;

    const surcharge = taxAfterRebate * surchargeRate(taxable, regime);
    const cess = (taxAfterRebate + surcharge) * 0.04;
    const total = taxAfterRebate + surcharge + cess;

    return {
      gross,
      standard,
      other,
      taxable,
      taxBeforeRebate,
      rebate,
      surcharge,
      cess,
      total,
      effective: gross > 0 ? (total / gross) * 100 : 0,
      net: Math.max(0, gross - total),
    };
  }, [income, regime, deductions, salaried]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter your gross annual income (salary or business).",
            "Pick the new or old regime and add any deductions.",
            "See your estimated tax, cess and take-home pay.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Uses FY 2025-26 slabs with the ₹75,000 standard deduction (new regime).",
            "Includes the Section 87A rebate, surcharge and 4% health & education cess.",
            "An estimate only — confirm with a tax professional before filing.",
          ],
        },
      ]}
    >
      <div className="field">
        <label htmlFor="it-regime">Tax regime</label>
        <div className="calc-segment" role="group" aria-label="Tax regime">
          <button
            type="button"
            className={cx("calc-segment__btn", regime === "new" && "calc-segment__btn--on")}
            aria-pressed={regime === "new"}
            onClick={() => setRegime("new")}
          >
            New regime
          </button>
          <button
            type="button"
            className={cx("calc-segment__btn", regime === "old" && "calc-segment__btn--on")}
            aria-pressed={regime === "old"}
            onClick={() => setRegime("old")}
          >
            Old regime
          </button>
        </div>
      </div>

      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="it-income">Gross annual income</label>
          <div className="calc-input-wrap">
            <input
              id="it-income"
              type="number"
              min={0}
              inputMode="numeric"
              value={income}
              onChange={(event) => setIncome(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        {regime === "old" && (
          <div className="field">
            <label htmlFor="it-deductions">Deductions (80C, 80D, HRA…)</label>
            <div className="calc-input-wrap">
              <input
                id="it-deductions"
                type="number"
                min={0}
                inputMode="numeric"
                value={deductions}
                onChange={(event) => setDeductions(event.target.value)}
              />
              <span className="calc-input-wrap__suffix">₹</span>
            </div>
          </div>
        )}

        <div className="field calc-span-all">
          <label className="checkbox-row" htmlFor="it-salaried">
            <input
              id="it-salaried"
              type="checkbox"
              checked={salaried}
              onChange={(event) => setSalaried(event.target.checked)}
            />
            <span>
              Salaried / pensioner — apply the standard deduction (
              {formatINR(regime === "new" ? NEW_STD_DEDUCTION : OLD_STD_DEDUCTION)})
            </span>
          </label>
        </div>
      </div>

      <CalcResult
        label="Estimated total tax"
        value={formatINR(round(result.total))}
        rows={[
          { label: "Gross income", value: formatINR(result.gross) },
          { label: "Standard deduction", value: `− ${formatINR(result.standard)}` },
          ...(regime === "old"
            ? [{ label: "Other deductions", value: `− ${formatINR(result.other)}` }]
            : []),
          { label: "Taxable income", value: formatINR(result.taxable), strong: true },
          { label: "Tax before rebate", value: formatINR(round(result.taxBeforeRebate)) },
          { label: "Section 87A rebate", value: `− ${formatINR(round(result.rebate))}` },
          { label: "Surcharge", value: formatINR(round(result.surcharge)) },
          { label: "Health & education cess (4%)", value: formatINR(round(result.cess)) },
          { label: "Total tax payable", value: formatINR(round(result.total)), strong: true },
          {
            label: "Effective tax rate",
            value: `${result.effective.toFixed(2)}%`,
          },
          { label: "Net annual take-home", value: formatINR(round(result.net)) },
        ]}
        note="An estimate for FY 2025-26 (AY 2026-27). Surcharge marginal relief and special cases are not modelled. Verify with a qualified tax professional before filing."
      />
    </ToolLayout>
  );
}
