import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, round, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("gratuity")!;

const GRATUITY_CAP = 2000000;

type Coverage = "covered" | "not-covered";

export function GratuityCalculator() {
  const [salary, setSalary] = useState("50000");
  const [years, setYears] = useState("10");
  const [coverage, setCoverage] = useState<Coverage>("covered");

  const result = useMemo(() => {
    const s = Math.max(0, toNumber(salary));
    // Service beyond a full year of six months+ is rounded up to the next year.
    const raw = Math.max(0, toNumber(years));
    const t = Math.floor(raw) + (raw - Math.floor(raw) >= 0.5 ? 1 : 0);

    const factor = coverage === "covered" ? 15 / 26 : 15 / 30;
    const computed = s * factor * t;
    const payable = Math.min(computed, GRATUITY_CAP);
    return { computed, payable, capped: computed > GRATUITY_CAP, t };
  }, [salary, years, coverage]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter your last drawn monthly salary (basic + DA) and years of service.",
            "Choose whether your employer is covered under the Gratuity Act.",
            "See the gratuity you are eligible for.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Covered employers use 15/26 of salary per year of service.",
            "Non-covered employers typically use 15/30.",
            "Gratuity up to ₹20 lakh is exempt from tax for most employees.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="grat-salary">Last drawn monthly salary (basic + DA)</label>
          <div className="calc-input-wrap">
            <input
              id="grat-salary"
              type="number"
              min={0}
              inputMode="numeric"
              value={salary}
              onChange={(event) => setSalary(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="grat-years">Years of service</label>
          <div className="calc-input-wrap">
            <input
              id="grat-years"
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

        <div className="field calc-span-all">
          <label>Employer coverage</label>
          <div className="calc-segment" role="group" aria-label="Employer coverage">
            <button
              type="button"
              className={cx("calc-segment__btn", coverage === "covered" && "calc-segment__btn--on")}
              aria-pressed={coverage === "covered"}
              onClick={() => setCoverage("covered")}
            >
              Covered under the Act (15/26)
            </button>
            <button
              type="button"
              className={cx(
                "calc-segment__btn",
                coverage === "not-covered" && "calc-segment__btn--on",
              )}
              aria-pressed={coverage === "not-covered"}
              onClick={() => setCoverage("not-covered")}
            >
              Not covered (15/30)
            </button>
          </div>
        </div>
      </div>

      <CalcResult
        label="Gratuity payable"
        value={formatINR(round(result.payable))}
        rows={[
          { label: "Calculated gratuity", value: formatINR(round(result.computed)) },
          { label: "Counted years of service", value: `${result.t} year${result.t === 1 ? "" : "s"}` },
          ...(result.capped
            ? [{ label: "Statutory cap applied", value: formatINR(GRATUITY_CAP), strong: true }]
            : []),
        ]}
        note="Continuous service of at least 5 years is normally required to be eligible for gratuity. Part years of six months or more are rounded up."
      />
    </ToolLayout>
  );
}
