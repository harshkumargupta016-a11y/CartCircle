import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { BRAND_CONFIG } from "@/config/brand";

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 mx-auto max-w-3xl px-4 py-12 sm:px-6 space-y-6">
        <h1 className="text-4xl font-semibold text-[var(--cc-ink)]">
          Privacy Policy (DPDP Act 2023 Aligned)
        </h1>
        <p className="text-sm text-[var(--cc-ink-muted)]">
          Effective for {BRAND_CONFIG.legalEntity}.
        </p>

        <section className="space-y-3 text-sm leading-relaxed text-[var(--cc-ink-muted)]">
          <h2 className="text-xl font-semibold text-[var(--cc-ink)]">1. Purpose-limited data collection</h2>
          <p>
            We collect only your hashed mobile number (for OTP verification and strike prevention), your chosen first name, and approximate GPS coordinates while browsing or checking into a circle. Exact coordinates are never exposed to non-members.
          </p>

          <h2 className="text-xl font-semibold text-[var(--cc-ink)]">2. Your rights under India&apos;s DPDP Act, 2023</h2>
          <p>
            You may review, export (JSON), withdraw consent, or permanently erase your profile and phone hash at any time from your Profile screen. Ledger records required for financial audit retain anonymized transaction references without personal identifiers.
          </p>

          <h2 className="text-xl font-semibold text-[var(--cc-ink)]">3. Wallet &amp; Escrow notice</h2>
          <p>{BRAND_CONFIG.escrowNotice}</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

