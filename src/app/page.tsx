import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Lock,
  MapPin,
  ReceiptIndianRupee,
  ShieldCheck,
  Users,
} from "lucide-react";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { HeroCirclePreview } from "@/components/product/HeroCirclePreview";
import { FairPickupDiagram } from "@/components/product/FairPickupDiagram";
import { SavingsCalculator } from "@/components/marketing/SavingsCalculator";
import { FaqSection } from "@/components/marketing/FaqSection";
import { Icon } from "@/components/ui/Icon";
import { BRAND_CONFIG } from "@/config/brand";

const STEPS = [
  {
    num: "01",
    title: "Join a circle within 500 m",
    body: "See live baskets in Vijay Nagar, Palasia, or DAVV hostels. Pick your items; restricted items are blocked automatically.",
    icon: MapPin,
  },
  {
    num: "02",
    title: "Lock only your share",
    body: "Your wallet locks your exact item value. If the basket misses the threshold before the timer runs out, every paisa unlocks.",
    icon: Lock,
  },
  {
    num: "03",
    title: "80% ready check at the gate",
    body: "Once the basket crosses Rs 149, neighbours walk to the fair pickup point and check in (geofence or indoor manual fallback).",
    icon: Users,
  },
  {
    num: "04",
    title: "Host places one pooled order",
    body: "The volunteer host copies the consolidated checklist into Zepto/Blinkit/Instamart, places the order, and uploads the bill.",
    icon: ClipboardList,
  },
  {
    num: "05",
    title: "Handover & ledger release",
    body: "Tap 'I got my items'. Once 80% confirm (or 2 hours pass with zero disputes), locked funds release to the host.",
    icon: CheckCircle2,
  },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />

      <main id="main-content" tabIndex={-1} className="flex-1">
        {/* 1. Asymmetric Product-First Editorial Hero */}
        <section className="border-b border-[var(--cc-border)] bg-[var(--cc-bg)]">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-20 grid gap-12 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="inline-flex items-center gap-2 rounded-[var(--cc-radius-pill)] border border-[#c3decb] bg-[var(--cc-surface-mint)] px-3 py-1 text-xs font-semibold text-[var(--cc-green)]">
                <Icon icon={MapPin} size={14} />
                Live pilot in Indore · 100 m – 500 m hyperlocal circles
              </p>

              <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-semibold leading-[1.08] text-[var(--cc-ink)]">
                Need Rs 15 Maggi? Stop paying Rs 50 to get it delivered.
              </h1>

              <p className="text-base sm:text-lg text-[var(--cc-ink-muted)] leading-relaxed max-w-xl">
                {BRAND_CONFIG.name} lets neighbours within 100 m to 500 m pool quick-commerce items into one shared basket, meet at a fair public pickup point, and split fees down to the rupee.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/app"
                  className="inline-flex min-h-12 items-center gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-5 text-base font-semibold text-[#FAF8F3] hover:bg-[var(--cc-green-hover)] shadow-xs"
                >
                  Browse nearby circles
                  <Icon icon={ArrowRight} size={18} />
                </Link>
                <Link
                  href="/app/start"
                  className="inline-flex min-h-12 items-center gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-amber)] px-5 text-base font-semibold text-[#12211B] hover:bg-[#e59617]"
                >
                  Start a circle
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[var(--cc-border)] max-w-lg text-sm">
                <div>
                  <p className="font-semibold text-[var(--cc-ink)] tabular-nums">Rs 35 – Rs 50</p>
                  <p className="text-xs text-[var(--cc-ink-muted)]">Saved per small order</p>
                </div>
                <div>
                  <p className="font-semibold text-[var(--cc-ink)] tabular-nums">80% check-in</p>
                  <p className="text-xs text-[var(--cc-ink-muted)]">Before host orders</p>
                </div>
                <div>
                  <p className="font-semibold text-[var(--cc-ink)] tabular-nums">100% escrow</p>
                  <p className="text-xs text-[var(--cc-ink-muted)]">Double-entry ledger</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <HeroCirclePreview />
            </div>
          </div>
        </section>

        {/* 2. Concrete Rupee Problem Section (Asymmetric 5/7 split) */}
        <section className="py-14 sm:py-20 border-b border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
                The Rs 149 Threshold Tax
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold text-[var(--cc-ink)] leading-tight">
                A 10 PM craving shouldn&apos;t force a Rs 150 impulse cart.
              </h2>
              <p className="text-base text-[var(--cc-ink-muted)] leading-relaxed">
                Quick-commerce apps price delivery for full household baskets. When you only need milk, curd, or one packet of Maggi, you either pay Rs 50 in small-cart and delivery fees, or pad your basket with chips you did not want.
              </p>
            </div>

            <div className="lg:col-span-7 grid gap-4 sm:grid-cols-2">
              <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-bg)] p-6 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-danger)]">
                  Ordering Alone
                </p>
                <p className="font-display text-2xl font-semibold text-[var(--cc-ink)] tabular-nums">
                  Rs 65 total
                </p>
                <ul className="space-y-2 text-sm text-[var(--cc-ink-muted)] pt-2 border-t border-[var(--cc-border)]">
                  <li className="flex justify-between"><span>Maggi Masala (70 g)</span><span className="tabular-nums">Rs 15</span></li>
                  <li className="flex justify-between"><span>Small-cart fee</span><span className="tabular-nums">Rs 20</span></li>
                  <li className="flex justify-between"><span>Delivery + handling</span><span className="tabular-nums">Rs 30</span></li>
                </ul>
                <p className="text-xs text-[var(--cc-danger)] font-medium pt-1">
                  You paid 3.3x the price of the item in fees.
                </p>
              </div>

              <div className="rounded-[var(--cc-radius-lg)] border-2 border-[var(--cc-green)] bg-[var(--cc-surface-mint)] p-6 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
                  With 3 Neighbours in {BRAND_CONFIG.name}
                </p>
                <p className="font-display text-2xl font-semibold text-[var(--cc-green)] tabular-nums">
                  Rs 15 total
                </p>
                <ul className="space-y-2 text-sm text-[var(--cc-ink)] pt-2 border-t border-[#c3decb]">
                  <li className="flex justify-between"><span>Your Maggi Masala</span><span className="tabular-nums">Rs 15</span></li>
                  <li className="flex justify-between"><span>Priya + Kabir + Aarav</span><span className="tabular-nums">Rs 141</span></li>
                  <li className="flex justify-between font-semibold"><span>Pooled basket (Rs 156)</span><span className="tabular-nums text-[var(--cc-success)]">Rs 0 fee</span></li>
                </ul>
                <p className="text-xs text-[var(--cc-green)] font-semibold pt-1">
                  You saved Rs 50 in 11 minutes at Scheme 54 Gate 1.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3. How It Works in 5 Steps */}
        <section className="py-14 sm:py-20 border-b border-[var(--cc-border)] bg-[var(--cc-bg)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl space-y-3 mb-10">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
                Built around real human behaviour
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold text-[var(--cc-ink)]">
                Five clear steps from craving to gate pickup.
              </h2>
            </div>

            <ol className="grid gap-4 md:grid-cols-5">
              {STEPS.map((step) => (
                <li
                  key={step.num}
                  className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-semibold text-[var(--cc-amber-ink)] bg-[var(--cc-amber-soft)] px-2 py-0.5 rounded tabular-nums">
                        {step.num}
                      </span>
                      <Icon icon={step.icon} size={18} className="text-[var(--cc-green)]" />
                    </div>
                    <h3 className="text-lg font-semibold text-[var(--cc-ink)] leading-snug">
                      {step.title}
                    </h3>
                    <p className="text-sm text-[var(--cc-ink-muted)] leading-relaxed">
                      {step.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-8">
              <Link
                href="/how-it-works"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--cc-green)] underline hover:text-[var(--cc-green-hover)]"
              >
                Read the full state machine, late-cancel &amp; up-for-grabs rules
                <Icon icon={ArrowRight} size={16} />
              </Link>
            </div>
          </div>
        </section>

        {/* 4. Fair Pickup Point + Trust & Safety Split */}
        <section className="py-14 sm:py-20 border-b border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 grid gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-6">
              <FairPickupDiagram />
            </div>

            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
                Trust, Privacy &amp; Women Safety
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold text-[var(--cc-ink)]">
                Designed so neighbours never share flat numbers or risk unpaid bags.
              </h2>

              <ul className="space-y-4">
                <li className="flex items-start gap-3">
                  <Icon icon={ShieldCheck} size={20} className="text-[var(--cc-green)] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[var(--cc-ink)]">First names &amp; approximate radius until joined</p>
                    <p className="text-sm text-[var(--cc-ink-muted)]">
                      Exact pickup landmarks stay hidden until you commit to a circle. Women-safety mode restricts circles to daytime public society/campus gates.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Icon icon={ReceiptIndianRupee} size={20} className="text-[var(--cc-green)] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[var(--cc-ink)]">Bill verification &amp; 2-hour dispute window</p>
                    <p className="text-sm text-[var(--cc-ink-muted)]">
                      Hosts upload the final bill screenshot before handover. Item-level disputes pause host payout until resolved.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <Icon icon={Clock} size={20} className="text-[var(--cc-green)] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[var(--cc-ink)]">Late-cancel protection for hosts</p>
                    <p className="text-sm text-[var(--cc-ink-muted)]">
                      Dropping out after ordering deducts only that item&apos;s real cost and gives neighbours 5 minutes to claim it &ldquo;Up for grabs&rdquo;.
                    </p>
                  </div>
                </li>
              </ul>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/safety"
                  className="inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] px-4 text-sm font-semibold text-[var(--cc-ink)] hover:bg-[var(--cc-surface-mint)]"
                >
                  Safety &amp; DPDP overview
                </Link>
                <Link
                  href="/societies"
                  className="inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-surface-mint)] px-4 text-sm font-semibold text-[var(--cc-green)] hover:bg-[#dcefe3]"
                >
                  Bring {BRAND_CONFIG.name} to your society
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Savings Calculator */}
        <section className="py-14 sm:py-20 border-b border-[var(--cc-border)] bg-[var(--cc-bg)]">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <SavingsCalculator />
          </div>
        </section>

        {/* 6. FAQ */}
        <section className="py-14 sm:py-20 bg-[var(--cc-surface)]">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-8">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
                Common questions
              </p>
              <h2 className="text-3xl font-semibold text-[var(--cc-ink)]">
                How money, cancellations, and pickups work.
              </h2>
            </div>
            <FaqSection />
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}

