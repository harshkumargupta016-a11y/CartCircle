import { Link } from "react-router-dom";
import { Lock, MapPin, ShieldCheck, UserCheck } from "lucide-react";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { Icon } from "@/components/ui/Icon";
import { BRAND_CONFIG } from "@shared/brand";

export default function SafetyPage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-12">
        <header className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            Trust, Safety &amp; DPDP Act 2023
          </p>
          <h1 className="text-4xl font-semibold text-[var(--cc-ink)]">
            Designed for neighbours, not strangers at your doorstep.
          </h1>
          <p className="text-base text-[var(--cc-ink-muted)] leading-relaxed">
            {BRAND_CONFIG.name} intentionally keeps pickups in public view, separates personal identity from circle transactions, and enforces strict age-restricted item blocks.
          </p>
        </header>

        <section className="grid gap-6 sm:grid-cols-2">
          <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 space-y-2.5">
            <Icon icon={MapPin} size={22} className="text-[var(--cc-green)]" />
            <h2 className="text-xl font-semibold text-[var(--cc-ink)]">Approximate locations until joined</h2>
            <p className="text-sm text-[var(--cc-ink-muted)]">
              Discovery cards round coordinates to a 300 m grid and hide exact society gate pins until you commit to a circle.
            </p>
          </div>

          <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 space-y-2.5">
            <Icon icon={ShieldCheck} size={22} className="text-[var(--cc-green)]" />
            <h2 className="text-xl font-semibold text-[var(--cc-ink)]">Women-safety mode</h2>
            <p className="text-sm text-[var(--cc-ink-muted)]">
              Filter discovery and force pickup points strictly to guarded society or campus main gates during daytime hours, with a 1-tap SOS button inside every room.
            </p>
          </div>

          <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 space-y-2.5">
            <Icon icon={UserCheck} size={22} className="text-[var(--cc-green)]" />
            <h2 className="text-xl font-semibold text-[var(--cc-ink)]">First-name profiles &amp; strike system</h2>
            <p className="text-sm text-[var(--cc-ink-muted)]">
              Phone numbers are stored as one-way hashes. No-shows and verified reports accrue strikes and lower trust scores automatically.
            </p>
          </div>

          <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 space-y-2.5">
            <Icon icon={Lock} size={22} className="text-[var(--cc-green)]" />
            <h2 className="text-xl font-semibold text-[var(--cc-ink)]">Escrow &amp; restricted item blocks</h2>
            <p className="text-sm text-[var(--cc-ink-muted)]">
              Alcohol, tobacco, and age-restricted goods are blocked in the item picker. {BRAND_CONFIG.escrowNotice}
            </p>
          </div>
        </section>

        <section className="rounded-[var(--cc-radius-lg)] bg-[var(--cc-surface-mint)] border border-[#c3decb] p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-xl font-semibold text-[var(--cc-ink)]">Full DPDP Act 2023 controls</h2>
            <p className="text-sm text-[var(--cc-ink-muted)]">
              Export your profile JSON or erase your account data anytime from your Profile screen.
            </p>
          </div>
          <Link
            to="/privacy"
            className="inline-flex min-h-11 items-center rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-4 text-sm font-semibold text-[#FAF8F3]"
          >
            Read Privacy Policy
          </Link>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
