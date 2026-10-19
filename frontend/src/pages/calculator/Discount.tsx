import { useMemo, useState } from "react";

import { CalcResult } from "../../components/calculator/CalcResult";
import { ToolLayout } from "../../components/tools/ToolLayout";
import { getToolById } from "../../constants/tools";
import { formatINR, round, toNumber } from "../../lib/calculators";

const TOOL = getToolById("discount")!;

export function DiscountCalculator() {
  const [price, setPrice] = useState("2000");
  const [discount, setDiscount] = useState("25");
  const [extraTax, setExtraTax] = useState("0");

  const result = useMemo(() => {
    const p = Math.max(0, toNumber(price));
    const d = Math.min(100, Math.max(0, toNumber(discount)));
    const tax = Math.max(0, toNumber(extraTax));

    const discountAmount = (p * d) / 100;
    const afterDiscount = p - discountAmount;
    const taxAmount = (afterDiscount * tax) / 100;
    const final = afterDiscount + taxAmount;

    return { p, discountAmount, afterDiscount, tax, taxAmount, final };
  }, [price, discount, extraTax]);

  return (
    <ToolLayout
      tool={TOOL}
      info={[
        {
          title: "How it works",
          items: [
            "Enter the marked price and the discount percentage.",
            "Optionally add tax (e.g. GST) applied after the discount.",
            "See what you pay and how much you save.",
          ],
        },
        {
          title: "Good to know",
          items: [
            "The discount is applied to the marked price first.",
            "Tax, if any, is calculated on the discounted price.",
            "Use the savings figure to compare offers quickly.",
          ],
        },
      ]}
    >
      <div className="calc-form calc-form--2">
        <div className="field">
          <label htmlFor="disc-price">Marked price (MRP)</label>
          <div className="calc-input-wrap">
            <input
              id="disc-price"
              type="number"
              min={0}
              inputMode="numeric"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">₹</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="disc-percent">Discount</label>
          <div className="calc-input-wrap">
            <input
              id="disc-percent"
              type="number"
              min={0}
              max={100}
              step="0.5"
              inputMode="decimal"
              value={discount}
              onChange={(event) => setDiscount(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">%</span>
          </div>
        </div>

        <div className="field">
          <label htmlFor="disc-tax">Tax applied after discount (optional)</label>
          <div className="calc-input-wrap">
            <input
              id="disc-tax"
              type="number"
              min={0}
              step="0.5"
              inputMode="decimal"
              value={extraTax}
              onChange={(event) => setExtraTax(event.target.value)}
            />
            <span className="calc-input-wrap__suffix">%</span>
          </div>
        </div>
      </div>

      <CalcResult
        label="You pay"
        value={formatINR(round(result.final, 2))}
        rows={[
          { label: "Marked price", value: formatINR(result.p, 2) },
          { label: `Discount (${toNumber(discount)}%)`, value: `− ${formatINR(round(result.discountAmount, 2))}` },
          { label: "Price after discount", value: formatINR(round(result.afterDiscount, 2)) },
          ...(result.tax > 0
            ? [{ label: `Tax (${result.tax}%)`, value: `+ ${formatINR(round(result.taxAmount, 2))}` }]
            : []),
          { label: "Final price", value: formatINR(round(result.final, 2)), strong: true },
          { label: "You save", value: formatINR(round(result.discountAmount, 2)) },
        ]}
        note="Shows the effective saving against the marked price. Actual store prices may include additional charges."
      />
    </ToolLayout>
  );
}
