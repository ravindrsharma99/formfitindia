import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatNumber, round, toNumber } from "../../lib/calculators";
import { cx } from "../../utils/cx";

const TOOL = getToolById("bmi")!;

type HeightUnit = "metric" | "imperial";

type Category = "Underweight" | "Normal weight" | "Overweight" | "Obese";

function categoryFor(bmi: number): Category {
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Normal weight";
  if (bmi < 30) return "Overweight";
  return "Obese";
}

export function BmiCalculator() {
  const [weight, setWeight] = useState("70");
  const [unit, setUnit] = useState<HeightUnit>("metric");
  const [cm, setCm] = useState("170");
  const [feet, setFeet] = useState("5");
  const [inches, setInches] = useState("7");

  const result = useMemo(() => {
    const kg = Math.max(0, toNumber(weight));
    const metres =
      unit === "metric"
        ? Math.max(0, toNumber(cm)) / 100
        : (Math.max(0, toNumber(feet)) * 12 + Math.max(0, toNumber(inches))) * 0.0254;

    if (kg === 0 || metres === 0) {
      return { bmi: 0, metres, category: null as Category | null, low: 0, high: 0, kg };
    }

    const bmi = kg / (metres * metres);
    const low = 18.5 * metres * metres;
    const high = 24.9 * metres * metres;
    return { bmi, metres, category: categoryFor(bmi), low, high, kg };
  }, [weight, unit, cm, feet, inches]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter your weight and height.",
            "Choose centimetres or feet and inches.",
            "See your BMI and weight category.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "BMI is a rough screening tool, not a diagnosis.",
            "Healthy BMI is between 18.5 and 24.9.",
            "Muscular people can have a high BMI without excess fat.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="bmi-weight">Weight</label>
          <div className="calc-input-wrap">
            <input
              id="bmi-weight"
              type="number"
              min={0}
              step="0.1"
              inputMode="decimal"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">kg</span>
          </div>
        </div>

        <div className="field">
          <label>Height unit</label>
          <div className="calc-segment" role="group" aria-label="Height unit">
            <button
              type="button"
              className={cx("calc-segment__btn", unit === "metric" && "calc-segment__btn--on")}
              aria-pressed={unit === "metric"}
              onClick={() => setUnit("metric")}
            >
              Centimetres
            </button>
            <button
              type="button"
              className={cx("calc-segment__btn", unit === "imperial" && "calc-segment__btn--on")}
              aria-pressed={unit === "imperial"}
              onClick={() => setUnit("imperial")}
            >
              Feet &amp; inches
            </button>
          </div>
        </div>

        {unit === "metric" ? (
          <div className="field">
            <label htmlFor="bmi-cm">Height</label>
            <div className="calc-input-wrap">
              <input
                id="bmi-cm"
                type="number"
                min={0}
                inputMode="decimal"
                value={cm}
                onChange={(event) => setCm(event.target.value)}
              />
              <span className="calc-input-wrap__suffix">cm</span>
            </div>
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="bmi-feet">Height — feet</label>
              <input
                id="bmi-feet"
                type="number"
                min={0}
                inputMode="numeric"
                value={feet}
                onChange={(event) => setFeet(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="bmi-inches">Height — inches</label>
              <input
                id="bmi-inches"
                type="number"
                min={0}
                max={11}
                inputMode="numeric"
                value={inches}
                onChange={(event) => setInches(event.target.value)}
              />
            </div>
          </>
        )}
      </div>

      <CalcResult
        label="Your BMI"
        value={result.bmi > 0 ? formatNumber(round(result.bmi, 1), 1) : "—"}
        rows={[
          { label: "Category", value: result.category ?? "—", strong: true },
          { label: "Height", value: `${formatNumber(round(result.metres * 100, 1), 1)} cm` },
          {
            label: "Healthy weight range",
            value:
              result.high > 0
                ? `${formatNumber(round(result.low, 1), 1)} – ${formatNumber(round(result.high, 1), 1)} kg`
                : "—",
          },
        ]}
        note="BMI = weight (kg) ÷ height (m)². It is only a general indicator and does not account for muscle mass, age or body composition."
      />
    </ToolLayout>
  );
}
