import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { FairPickupDiagram } from "@/components/product/FairPickupDiagram";
import { Icon } from "@/components/ui/Icon";
import { BRAND_CONFIG } from "@shared/brand";

const STATES = [
  { state: "OPEN", desc: "Neighbours within 100–500 m add items and lock exact rupee commitments." },
  { state: "READY", desc: "Threshold met! Host can lock the cart immediately—no waiting for members to gather." },
  { state: "LOCKED", desc: "Basket is frozen so members cannot edit items. Host copies the consolidated checklist into the store app." },
  { state: "ORDERED", desc: "Host enters the delivery spot and places the order. Every member gets an email to head to the fair pickup point and check in on arrival. The host waits 10 minutes at the pickup point, then keeps unclaimed items for later collection. The member still pays." },
  { state: "DELIVERED -> CONFIRMING", desc: "Host uploads the bill screenshot (Gemini Vision check) and marks received. 2-hour handover window starts." },
  { state: "CLOSED", desc: "80% confirm handover (or 2h elapses with 0 disputes). Host receives funds + optional reward credit." },
];

export default function HowItWorksPage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-12">
        <header className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            Protocol &amp; State Machine
          </p>
          <h1 className="text-4xl font-semibold text-[var(--cc-ink)]">
            How {BRAND_CONFIG.name} keeps pooled orders fair.
          </h1>
          <p className="text-base text-[var(--cc-ink-muted)] leading-relaxed">
            Every circle follows one strict state machine and double-entry ledger so neither the volunteer host nor joining neighbours ever carry unpaid risk.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-2xl font-semibold text-[var(--cc-ink)]">Circle Lifecycle</h2>
          <ol className="space-y-3">
            {STATES.map((s) => (
              <li
                key={s.state}
                className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6"
              >
                <span className="font-mono text-xs font-semibold bg-[var(--cc-surface-mint)] text-[var(--cc-green)] px-3 py-1.5 rounded-[var(--cc-radius-md)] w-fit">
                  {s.state}
                </span>
                <p className="text-sm text-[var(--cc-ink-muted)]">{s.desc}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs text-[var(--cc-ink-muted)] border-l-2 border-[var(--cc-amber)] pl-3">
            Failure path: if the threshold is missed when the countdown expires, the circle moves automatically to <strong>EXPIRED -&gt; REFUNDED</strong> and 100% of locked funds return to members&apos; wallets.
          </p>
        </section>

        <section className="grid gap-8 lg:grid-cols-12 items-center">
          <div className="lg:col-span-6 space-y-3">
            <h2 className="text-2xl font-semibold text-[var(--cc-ink)]">
              Pre-order vs. post-order cancellation
            </h2>
            <p className="text-sm text-[var(--cc-ink-muted)] leading-relaxed">
              Before the host taps &ldquo;Place order&rdquo;, cancelling removes your item and unlocks 100% of its price immediately. After ordering, cancelling deducts <strong>only the real cost of that item</strong> (never your entire wallet balance) and opens a 5-minute <strong>&ldquo;Up for grabs&rdquo;</strong> timer so another neighbour can claim it.
            </p>
            <Link
              to="/app"
              className="inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-4 text-sm font-semibold text-[#FAF8F3]"
            >
              Try the live Indore demo
              <Icon icon={ArrowRight} size={16} />
            </Link>
          </div>
          <div className="lg:col-span-6">
            <FairPickupDiagram />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
