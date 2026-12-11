import Link from "next/link";
import { BRAND_CONFIG } from "@/config/brand";

const NAV_LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/safety", label: "Safety & DPDP" },
  { href: "/societies", label: "For Societies & Hostels" },
  { href: "/about", label: "About & Waitlist" },
];

export function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width="28"
        height="28"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="16" fill="#0B3D2E" />
        <circle
          cx="32"
          cy="32"
          r="20"
          stroke="#FAF8F3"
          strokeWidth="3.5"
          strokeDasharray="90 22"
          strokeLinecap="round"
        />
        <circle cx="32" cy="32" r="6" fill="#F5A524" />
        <circle cx="46" cy="20" r="3.5" fill="#EAF5EE" />
        <circle cx="18" cy="22" r="3.5" fill="#EAF5EE" />
        <circle cx="24" cy="46" r="3.5" fill="#EAF5EE" />
      </svg>
      <span className="font-display text-xl font-semibold tracking-tight text-[var(--cc-green)]">
        {BRAND_CONFIG.name}
      </span>
    </span>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--cc-border)] bg-[var(--cc-bg)]/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="min-h-11 inline-flex items-center">
          <BrandMark />
        </Link>

        <nav aria-label="Primary marketing" className="hidden md:flex items-center gap-6">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[var(--cc-ink-muted)] hover:text-[var(--cc-green)] py-2"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/app/onboarding"
            className="hidden sm:inline-flex min-h-11 items-center rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] px-3.5 text-sm font-medium text-[var(--cc-ink)] hover:bg-[var(--cc-surface-mint)]"
          >
            OTP Sign in
          </Link>
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-4 text-sm font-semibold text-[#FAF8F3] hover:bg-[var(--cc-green-hover)]"
          >
            Open App
          </Link>
        </div>
      </div>

      {/* Compact mobile nav strip */}
      <nav
        aria-label="Mobile sections"
        className="flex md:hidden items-center gap-4 overflow-x-auto border-t border-[var(--cc-border)] px-4 py-2 text-xs font-medium text-[var(--cc-ink-muted)]"
      >
        {NAV_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className="whitespace-nowrap py-1 hover:text-[var(--cc-green)]">
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

