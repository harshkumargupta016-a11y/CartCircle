import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { WaitlistForm } from "@/components/marketing/WaitlistForm";
import { BRAND_CONFIG } from "@/config/brand";

export default function AboutPage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-12">
        <section className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            About {BRAND_CONFIG.name}
          </p>
          <h1 className="text-4xl font-semibold text-[var(--cc-ink)]">
            Built in Indore for everyday 10-minute neighbourliness.
          </h1>
          <p className="text-base text-[var(--cc-ink-muted)] leading-relaxed">
            {BRAND_CONFIG.name} started from a simple observation in Vijay Nagar apartments and DAVV hostels: three neighbours in the same wing were paying Rs 50 each in small-cart fees at the exact same hour. Pooling takes 8 minutes, uses one host&apos;s quick-commerce app, and leaves everyone Rs 35 to Rs 50 richer.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 pt-2 text-sm">
            <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-4">
              <p className="font-semibold text-[var(--cc-ink)]">Pilot Operations Desk</p>
              <p className="text-[var(--cc-ink-muted)] mt-1">{BRAND_CONFIG.supportEmail}</p>
              <p className="text-[var(--cc-ink-muted)] tabular-nums">{BRAND_CONFIG.supportPhone}</p>
            </div>
            <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-4">
              <p className="font-semibold text-[var(--cc-ink)]">Active Pilot Corridors</p>
              <p className="text-[var(--cc-ink-muted)] mt-1">
                Vijay Nagar (Scheme 54), Palasia (Saket Nagar), Bhawarkuan, DAVV Takshashila Campus
              </p>
            </div>
          </div>
        </section>

        <section id="waitlist" className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-2xl font-semibold text-[var(--cc-ink)]">Join the Indore pilot waitlist</h2>
            <p className="text-sm text-[var(--cc-ink-muted)] mt-1">
              Get notified when your society gate or hostel wing unlocks verified host pools.
            </p>
          </div>
          <WaitlistForm />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

