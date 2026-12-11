import Link from "next/link";
import { BRAND_CONFIG } from "@/config/brand";
import { BrandMark } from "./SiteHeader";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-[var(--cc-border)] bg-[var(--cc-surface-warm)] text-sm text-[var(--cc-ink-muted)]">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5 space-y-3">
            <BrandMark />
            <p className="max-w-sm leading-relaxed">
              {BRAND_CONFIG.tagline} Built for everyday micro-orders in Vijay Nagar, Palasia, Bhawarkuan, and DAVV hostels in {BRAND_CONFIG.city}.
            </p>
            <p className="text-xs leading-relaxed text-[var(--cc-ink-subtle)] border-l-2 border-[var(--cc-amber)] pl-3">
              {BRAND_CONFIG.escrowNotice}
            </p>
          </div>

          <div className="md:col-span-2 space-y-2">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-wider text-[var(--cc-ink)]">
              Product
            </h2>
            <ul className="space-y-1.5">
              <li><Link href="/app" className="hover:text-[var(--cc-green)]">Discover Circles</Link></li>
              <li><Link href="/app/start" className="hover:text-[var(--cc-green)]">Start a Circle</Link></li>
              <li><Link href="/how-it-works" className="hover:text-[var(--cc-green)]">How It Works</Link></li>
              <li><Link href="/societies" className="hover:text-[var(--cc-green)]">For Societies &amp; Hostels</Link></li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-2">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-wider text-[var(--cc-ink)]">
              Trust &amp; Legal
            </h2>
            <ul className="space-y-1.5">
              <li><Link href="/safety" className="hover:text-[var(--cc-green)]">Safety &amp; Privacy</Link></li>
              <li><Link href="/privacy" className="hover:text-[var(--cc-green)]">Privacy Policy (DPDP)</Link></li>
              <li><Link href="/terms" className="hover:text-[var(--cc-green)]">Terms of Service</Link></li>
              <li><Link href="/admin" className="hover:text-[var(--cc-green)]">Ops Console</Link></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-2">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-wider text-[var(--cc-ink)]">
              Indore Pilot Desk
            </h2>
            <p>{BRAND_CONFIG.supportEmail}</p>
            <p className="tabular-nums">{BRAND_CONFIG.supportPhone}</p>
            <Link
              href="/about#waitlist"
              className="inline-block mt-1 font-medium text-[var(--cc-green)] underline"
            >
              Request campus or society pilot
            </Link>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-t border-[var(--cc-border)] pt-6 text-xs text-[var(--cc-ink-subtle)]">
          <p>&copy; {new Date().getFullYear()} {BRAND_CONFIG.legalEntity}. Independent community tool; not affiliated with Zepto, Blinkit, or Swiggy.</p>
          <p>{BRAND_CONFIG.dpdpNotice}</p>
        </div>
      </div>
    </footer>
  );
}

