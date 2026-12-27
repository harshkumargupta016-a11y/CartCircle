import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Lock, MapPin, Plus, ShieldCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Icon } from "@/components/ui/Icon";
import { formatRupees } from "@shared/brand";

interface PreviewItem {
  id: string;
  member: string;
  name: string;
  pricePaise: number;
}

const INITIAL_ITEMS: PreviewItem[] = [
  { id: "1", member: "Priya (Host)", name: "Amul Taaza 500 ml + Brown Bread", pricePaise: 8300 },
  { id: "2", member: "Kabir", name: "Maggi 2-Min Masala (70 g)", pricePaise: 1500 },
];

export function HeroCirclePreview() {
  const [addedBread, setAddedBread] = useState(false);

  const items = addedBread
    ? [
        ...INITIAL_ITEMS,
        { id: "3", member: "Aarav (You)", name: "Sanchi Dahi + Nimbu (4 pcs)", pricePaise: 5800 },
      ]
    : INITIAL_ITEMS;

  const totalPaise = items.reduce((s, i) => s + i.pricePaise, 0);
  const thresholdPaise = 14900;
  const unlocked = totalPaise >= thresholdPaise;

  return (
    <div
      className="rounded-[24px] border-2 border-[var(--cc-green)] bg-[var(--cc-surface)] p-4 sm:p-5 shadow-[var(--cc-shadow-lg)] max-w-md w-full mx-auto lg:ml-auto"
      aria-label="Interactive preview of a live Vijay Nagar CartCircle room"
    >
      {/* Top device bar */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--cc-border)]">
        <div className="flex items-center gap-2">
          <Badge tone="green">Zepto · Vijay Nagar</Badge>
          <Badge tone={unlocked ? "mint" : "amber"}>
            {unlocked ? "READY CHECK" : "OPEN · 08:42"}
          </Badge>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--cc-ink-muted)] tabular-nums">
          <Icon icon={Users} size={14} />
          {addedBread ? "3 neighbours" : "2 neighbours"}
        </span>
      </div>

      {/* Circle title & pickup spot */}
      <div className="mt-3.5 space-y-1">
        <p className="font-display text-lg font-semibold text-[var(--cc-ink)] leading-snug">
          Scheme 54 Evening Milk &amp; Maggi
        </p>
        <p className="inline-flex items-center gap-1.5 text-xs text-[var(--cc-ink-muted)]">
          <Icon icon={MapPin} size={14} className="text-[var(--cc-green)] shrink-0" />
          Fair pickup: Scheme 54 Gate No. 1 (110 m max walk)
        </p>
      </div>

      {/* Live threshold bar */}
      <div className="mt-4 rounded-[var(--cc-radius-md)] bg-[var(--cc-surface-mint)]/60 p-3 border border-[#cfe5d6]">
        <ProgressBar currentPaise={totalPaise} thresholdPaise={thresholdPaise} compact />
      </div>

      {/* Pooled basket rows */}
      <ul className="mt-3.5 divide-y divide-[var(--cc-border)] text-sm">
        {items.map((item) => (
          <li key={item.id} className="py-2.5 flex items-center justify-between gap-2">
            <div>
              <p className="font-medium text-[var(--cc-ink)]">{item.name}</p>
              <p className="text-xs text-[var(--cc-ink-muted)] inline-flex items-center gap-1">
                <Icon icon={Lock} size={11} className="text-[var(--cc-green)]" />
                {item.member} · Wallet locked
              </p>
            </div>
            <span className="font-semibold text-[var(--cc-ink)] tabular-nums">
              {formatRupees(item.pricePaise)}
            </span>
          </li>
        ))}
      </ul>

      {/* Interactive gap filler / demo action */}
      <div className="mt-4 rounded-[var(--cc-radius-md)] border border-dashed border-[var(--cc-border-strong)] bg-[var(--cc-bg)] p-3">
        {!addedBread ? (
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-semibold text-[var(--cc-ink)]">Smart gap filler (+Rs 58)</p>
              <p className="text-[var(--cc-ink-muted)]">
                Add Dahi + Nimbu to cross Rs 149 &amp; save Rs 50 in fees.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddedBread(true)}
              className="shrink-0 min-h-11 inline-flex items-center gap-1 rounded-[var(--cc-radius-md)] bg-[var(--cc-amber)] px-3 text-xs font-semibold text-[#12211B] hover:bg-[#e59617] cursor-pointer"
            >
              <Icon icon={Plus} size={14} />
              Try adding
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-[var(--cc-success)] inline-flex items-center gap-1.5">
              <Icon icon={CheckCircle2} size={16} />
              Threshold crossed! You saved Rs 50 vs ordering alone.
            </p>
            <button
              type="button"
              onClick={() => setAddedBread(false)}
              className="text-xs underline text-[var(--cc-ink-muted)] hover:text-[var(--cc-ink)] cursor-pointer py-1 px-1"
            >
              Reset
            </button>
          </div>
        )}
      </div>

      {/* Footer action into real app */}
      <div className="mt-4 flex items-center justify-between gap-2 pt-3 border-t border-[var(--cc-border)]">
        <span className="inline-flex items-center gap-1 text-xs text-[var(--cc-ink-muted)]">
          <Icon icon={ShieldCheck} size={14} className="text-[var(--cc-green)]" />
          Lock &amp; order, check in on arrival
        </span>
        <Link
          to="/app/circles/cir_vijay_zepto"
          className="text-xs font-semibold text-[var(--cc-green)] underline hover:text-[var(--cc-green-hover)] py-1"
        >
          Open live room
        </Link>
      </div>
    </div>
  );
}

