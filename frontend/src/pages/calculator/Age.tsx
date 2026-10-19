import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { todayISO } from "../../lib/calculators";

const TOOL = getToolById("age")!;

interface AgeParts {
  years: number;
  months: number;
  days: number;
  totalDays: number;
  totalMonths: number;
  totalWeeks: number;
}

function parseDate(value: string): Date | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function diff(from: Date, to: Date): AgeParts {
  let years = to.getFullYear() - from.getFullYear();
  let months = to.getMonth() - from.getMonth();
  let days = to.getDate() - from.getDate();

  if (days < 0) {
    months -= 1;
    // Days in the month before the "to" month.
    days += new Date(to.getFullYear(), to.getMonth(), 0).getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const totalDays = Math.floor((to.getTime() - from.getTime()) / 86_400_000);
  return {
    years,
    months,
    days,
    totalDays,
    totalMonths: years * 12 + months,
    totalWeeks: Math.floor(totalDays / 7),
  };
}

export function AgeCalculator() {
  const [dob, setDob] = useState("2000-01-01");
  const [asOf, setAsOf] = useState(todayISO());

  const { parts, error } = useMemo(() => {
    const from = parseDate(dob);
    const to = parseDate(asOf);
    if (!from || !to) return { parts: null, error: "Enter both dates." };
    if (to.getTime() < from.getTime()) {
      return { parts: null, error: "The “age at” date is before the date of birth." };
    }
    return { parts: diff(from, to), error: null };
  }, [dob, asOf]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter a date of birth.",
            "Set the date to measure age at (today by default).",
            "See the exact age in years, months and days.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "Useful for forms with age limits and eligibility cut-offs.",
            "Also shows total months, weeks and days lived.",
            "Dates are handled in your local time zone.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="age-dob">Date of birth</label>
          <input
            id="age-dob"
            type="date"
            value={dob}
            max={asOf || undefined}
            onChange={(event) => setDob(event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="age-asof">Age as on</label>
          <input
            id="age-asof"
            type="date"
            value={asOf}
            onChange={(event) => setAsOf(event.target.value)}
          />
        </div>
      </div>

      {error ? (
        <div className="status status--error" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>{error}</span>
        </div>
      ) : (
        <CalcResult
          label="Age"
          value={`${parts!.years} years, ${parts!.months} months, ${parts!.days} days`}
          rows={[
            { label: "Total months", value: `${parts!.totalMonths}` },
            { label: "Total weeks", value: `${parts!.totalWeeks}` },
            { label: "Total days", value: `${parts!.totalDays}` },
          ]}
          note="Ages are counted the way forms do: full years, then full months, then remaining days."
        />
      )}
    </ToolLayout>
  );
}
