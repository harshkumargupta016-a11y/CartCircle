"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import { Icon } from "@/components/ui/Icon";

export function SavingsCalculator() {
  const [itemValue, setItemValue] = useState(35);
  const [soloFees, setSoloFees] = useState(50);
  const [ordersPerMonth, setOrdersPerMonth] = useState(10);

  const safeItem = Number.isFinite(itemValue) && itemValue > 0 ? itemValue : 0;
  const safeFees = Number.isFinite(soloFees) && soloFees >= 0 ? soloFees : 0;
  const safeFreq = Number.isFinite(ordersPerMonth) && ordersPerMonth > 0 ? ordersPerMonth : 1;

  // In a circle of 4 averaging Rs 40+ each, the Rs 149 free-delivery threshold is crossed (pooled fee = Rs 0)
  const pooledTotal = safeItem * 4;
  const thresholdMet = pooledTotal >= 149;
  const yourCircleFee = thresholdMet ? 0 : Math.round(safeFees / 4);
  const savedPerOrder = Math.max(0, safeFees - yourCircleFee);
  const savedPerMonth = savedPerOrder * safeFreq;
  const soloOrderCost = safeItem + safeFees;

  return (
    <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 sm:p-8 shadow-[var(--cc-shadow-md)]">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
        <Icon icon={Calculator} size={16} />
        <span>Rupee Savings Calculator</span>
      </div>
      <h2 className="mt-2 text-2xl sm:text-3xl font-semibold text-[var(--cc-ink)]">
        Check what solo micro-orders actually cost you.
      </h2>

      <div className="mt-6 grid gap-8 lg:grid-cols-12 items-start">
        <form className="lg:col-span-6 space-y-5" onSubmit={(e) => e.preventDefault()}>
          <div>
            <label htmlFor="calc-item" className="block text-sm font-medium text-[var(--cc-ink)]">
              Usual small item value (Rs)
            </label>
            <p id="calc-item-hint" className="text-xs text-[var(--cc-ink-muted)] mt-0.5">
              For example, Rs 15 Maggi, Rs 28 milk, or Rs 45 coffee sachet.
            </p>
            <input
              id="calc-item"
              type="number"
              min={10}
              max={500}
              value={itemValue}
              aria-describedby="calc-item-hint"
              onChange={(e) => setItemValue(Number(e.target.value))}
              className="mt-2 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)] tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="calc-fees" className="block text-sm font-medium text-[var(--cc-ink)]">
              Delivery + small-cart + handling fees (Rs)
            </label>
            <p id="calc-fees-hint" className="text-xs text-[var(--cc-ink-muted)] mt-0.5">
              Typical quick-commerce small-cart fee (Rs 20) + delivery fee (Rs 30).
            </p>
            <input
              id="calc-fees"
              type="number"
              min={0}
              max={200}
              value={soloFees}
              aria-describedby="calc-fees-hint"
              onChange={(e) => setSoloFees(Number(e.target.value))}
              className="mt-2 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)] tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="calc-freq" className="block text-sm font-medium text-[var(--cc-ink)]">
              Small orders per month
            </label>
            <input
              id="calc-freq"
              type="number"
              min={1}
              max={60}
              value={ordersPerMonth}
              onChange={(e) => setOrdersPerMonth(Number(e.target.value))}
              className="mt-2 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)] tabular-nums"
            />
          </div>
        </form>

        <div className="lg:col-span-6 rounded-[var(--cc-radius-lg)] bg-[var(--cc-green)] text-[#FAF8F3] p-6 space-y-5">
          <div className="flex items-baseline justify-between border-b border-white/15 pb-4">
            <span className="text-sm text-[#EAF5EE]/85">Ordering alone each time</span>
            <span className="text-xl font-semibold tabular-nums">Rs {soloOrderCost.toLocaleString("en-IN")}</span>
          </div>

          <div className="flex items-baseline justify-between border-b border-white/15 pb-4">
            <span className="text-sm text-[#EAF5EE]/85">In a CartCircle of 4 neighbours</span>
            <span className="text-xl font-semibold tabular-nums text-[var(--cc-amber)]">
              Rs {(safeItem + yourCircleFee).toLocaleString("en-IN")}
            </span>
          </div>

          <div className="pt-1">
            <p className="text-xs uppercase tracking-wider text-[#EAF5EE]/80">
              You save every month
            </p>
            <p className="mt-1 font-display text-4xl font-semibold tabular-nums text-[var(--cc-amber)]">
              Rs {savedPerMonth.toLocaleString("en-IN")}
            </p>
            <p className="mt-2 text-xs text-[#EAF5EE]/85 leading-relaxed">
              {thresholdMet
                ? `4 neighbours pooling Rs ${safeItem} each reaches Rs ${pooledTotal}, unlocking Rs 0 delivery & small-cart fees (you save Rs ${savedPerOrder} per order).`
                : `Pooled basket is Rs ${pooledTotal}; splitting the remaining fee proportionally still saves Rs ${savedPerOrder} per order.`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

