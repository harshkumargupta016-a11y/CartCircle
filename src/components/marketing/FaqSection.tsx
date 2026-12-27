"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Icon } from "@/components/ui/Icon";

const FAQS = [
  {
    q: "Does CartCircle connect directly to Zepto, Blinkit, or Swiggy Instamart?",
    a: "No. Quick-commerce apps do not offer public ordering APIs. CartCircle owns the pooled basket, wallet lock, and fair pickup logic, then gives the volunteer host a consolidated checklist to place the real order in the quick-commerce app.",
  },
  {
    q: "What happens if the circle misses the free-delivery threshold before the timer ends?",
    a: "The circle automatically moves to EXPIRED -> REFUNDED. Every paisa locked in members' wallets is unlocked back to their available balance immediately.",
  },
  {
    q: "What if someone cancels after the host has already placed the order?",
    a: "Pre-order cancellations are free and immediately unlocked. Post-order, only the real cost of that member's cancelled item (never their whole wallet balance) is deducted and listed as 'Up for grabs' for 5 minutes. If a neighbour claims it, they pay and the penalty is split among other contributors; if unclaimed, the host keeps the item and gets reimbursed.",
  },
  {
    q: "Why do you call it a fair pickup point instead of equidistant?",
    a: "For three or more neighbours standing at different corners, a mathematically equidistant point usually does not exist. We compute a minimax / geometric-median point that minimises the maximum walking distance for anyone, then snap to a well-lit public landmark like a society gate or bus stop.",
  },
  {
    q: "How does money stay safe until handover?",
    a: "Every rupee movement uses a balanced double-entry ledger with idempotency keys. Once the threshold is met, the host locks the cart and places the order—members are emailed immediately to walk to the pickup spot and check in on arrival. The host waits 10 minutes at the pickup point, then keeps unclaimed items for later collection. The member still pays. Funds release to the host only after 80% confirm handover (or after 2 hours with zero open disputes). Production launches require a licensed payment aggregator's escrow and RBI PPI legal review.",
  },
];

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-[var(--cc-border)] rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)]">
      {FAQS.map((item, idx) => {
        const isOpen = openIndex === idx;
        const panelId = `faq-panel-${idx}`;
        return (
          <div key={item.q}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="flex w-full min-h-14 items-center justify-between gap-4 px-5 py-4 text-left text-base font-semibold text-[var(--cc-ink)] hover:bg-[var(--cc-surface-mint)]/50 cursor-pointer"
              >
                <span>{item.q}</span>
                <Icon
                  icon={ChevronDown}
                  size={18}
                  className={`shrink-0 text-[var(--cc-ink-muted)] transition-transform ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </h3>
            <div
              id={panelId}
              hidden={!isOpen}
              className="px-5 pb-5 text-sm leading-relaxed text-[var(--cc-ink-muted)]"
            >
              {item.a}
            </div>
          </div>
        );
      })}
    </div>
  );
}

