import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { BRAND_CONFIG } from "@/config/brand";

export default function TermsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
        <h1 className="text-4xl font-semibold text-[var(--cc-ink)]">Terms of Service</h1>

        <section className="space-y-3 text-sm leading-relaxed text-[var(--cc-ink-muted)]">
          <h2 className="text-xl font-semibold text-[var(--cc-ink)]">1. Independent community coordination</h2>
          <p>
            {BRAND_CONFIG.name} coordinates pooled neighbourhood shopping lists and escrow settlements among neighbours. {BRAND_CONFIG.name} is not affiliated with, endorsed by, or integrated with Zepto, Blinkit, or Swiggy Instamart.
          </p>

          <h2 className="text-xl font-semibold text-[var(--cc-ink)]">2. Wallet commitments, cancellations &amp; disputes</h2>
          <p>
            Items added to a circle lock their rupee cost in your wallet. Pre-order cancellations incur zero fee. Post-order cancellations deduct only the real cost of the cancelled item and offer it &ldquo;Up for grabs&rdquo; for 5 minutes. Handover funds release to the volunteer host at 80% member confirmation or after 2 hours with zero open disputes.
          </p>

          <h2 className="text-xl font-semibold text-[var(--cc-ink)]">3. Prohibited items &amp; regulatory disclosure</h2>
          <p>
            Alcohol, tobacco, and age-restricted goods are strictly prohibited. {BRAND_CONFIG.escrowNotice}
          </p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

