import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, round, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("hra")!;

type City = "metro" | "non-metro";

export function HraCalculator() {
  const [basic, setBasic] = useState("40000");
  const [da, setDa] = useState("0");
  const [hra, setHra] = useState("16000");
  const [rent, setRent] = useState("18000");
  const [city, setCity] = useState<City>("metro");

  const result = useMemo(() => {
    const salary = Math.max(0, toNumber(basic)) + Math.max(0, toNumber(da));
    const hraReceived = Math.max(0, toNumber(hra));
    const rentPaid = Math.max(0, toNumber(rent));

    const actualHra = hraReceived;
    const rentMinusTenPercent = Math.max(0, rentPaid - 0.1 * salary);
    const percentOfSalary = (city === "metro" ? 0.5 : 0.4) * salary;

    const exemption = Math.max(0, Math.min(actualHra, rentMinusTenPercent, percentOfSalary));
    return {
      salary,
      actualHra,
      rentMinusTenPercent,
      percentOfSalary,
      exemption,
      taxableMonthly: Math.max(0, hraReceived - exemption),
    };
  }, [basic, da, hra, rent, city]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter your monthly basic pay, DA, HRA received and rent paid.",
            "Choose whether you live in a metro city.",
            "The exemption is the least of the three conditions.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Metro means Delhi, Mumbai, Kolkata or Chennai; 50% of salary applies.",
            "Elsewhere the limit is 40% of salary (basic + DA).",
            "Only the old tax regime allows the HRA exemption.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="hra-basic">Monthly basic salary</label>
          <div className="calc-input-wrap">
            <input
              id="hra-basic"
              type="number"
              min={0}
              inputMode="numeric"
              value={basic}
              onChange={(event) => setBasic(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="hra-da">Monthly dearness allowance (DA)</label>
          <div className="calc-input-wrap">
            <input
              id="hra-da"
              type="number"
              min={0}
              inputMode="numeric"
              value={da}
              onChange={(event) => setDa(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="hra-received">Monthly HRA received</label>
          <div className="calc-input-wrap">
            <input
              id="hra-received"
              type="number"
              min={0}
              inputMode="numeric"
              value={hra}
              onChange={(event) => setHra(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="hra-rent">Monthly rent paid</label>
          <div className="calc-input-wrap">
            <input
              id="hra-rent"
              type="number"
              min={0}
              inputMode="numeric"
              value={rent}
              onChange={(event) => setRent(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field calc-span-all">
          <label>City type</label>
          <div className="calc-segment" role="group" aria-label="City type">
            <button
              type="button"
              className={cx("calc-segment__btn", city === "metro" && "calc-segment__btn--on")}
              aria-pressed={city === "metro"}
              onClick={() => setCity("metro")}
            >
              Metro (50%)
            </button>
            <button
              type="button"
              className={cx("calc-segment__btn", city === "non-metro" && "calc-segment__btn--on")}
              aria-pressed={city === "non-metro"}
              onClick={() => setCity("non-metro")}
            >
              Non-metro (40%)
            </button>
          </div>
        </div>
      </div>

      <CalcResult
        label="Monthly HRA exemption"
        value={formatINR(round(result.exemption))}
        rows={[
          { label: "Annual exemption", value: formatINR(round(result.exemption * 12)), strong: true },
          { label: "Actual HRA received", value: formatINR(result.actualHra) },
          { label: "Rent paid − 10% of salary", value: formatINR(round(result.rentMinusTenPercent)) },
          {
            label: `${city === "metro" ? "50%" : "40%"} of salary`,
            value: formatINR(round(result.percentOfSalary)),
          },
          { label: "Monthly taxable HRA", value: formatINR(round(result.taxableMonthly)) },
        ]}
        note="The exemption is the least of the three tests above. Keep rent receipts (and the landlord's PAN if annual rent exceeds ₹1,00,000)."
      />
    </ToolLayout>
  );
}
