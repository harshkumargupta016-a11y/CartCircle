import { Link } from "react-router-dom";
import { Building2, CheckCircle2, GraduationCap } from "lucide-react";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { Icon } from "@/components/ui/Icon";
import { BRAND_CONFIG } from "@shared/brand";

export default function SocietiesPage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="flex-1 mx-auto max-w-5xl px-4 py-12 sm:px-6 space-y-12">
        <header className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            For RWAs, Apartments &amp; University Hostels
          </p>
          <h1 className="text-4xl font-semibold text-[var(--cc-ink)]">
            Cut gate delivery congestion by 60% inside your society or hostel.
          </h1>
          <p className="text-base text-[var(--cc-ink-muted)] leading-relaxed">
            Instead of four separate riders arriving at Tower B or Takshashila Hostel for one-item orders, {BRAND_CONFIG.name} consolidates them into one pooled handover at your main gate kiosk.
          </p>
        </header>

        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 space-y-3">
            <Icon icon={Building2} size={24} className="text-[var(--cc-green)]" />
            <h2 className="text-2xl font-semibold text-[var(--cc-ink)]">Gated Societies &amp; RWAs</h2>
            <ul className="space-y-2 text-sm text-[var(--cc-ink-muted)]">
              <li className="flex items-start gap-2">
                <Icon icon={CheckCircle2} size={16} className="text-[var(--cc-success)] shrink-0 mt-0.5" />
                <span>Pre-verified public pickup pins at Gate 1, clubhouse, or milk booth</span>
              </li>
              <li className="flex items-start gap-2">
                <Icon icon={CheckCircle2} size={16} className="text-[var(--cc-success)] shrink-0 mt-0.5" />
                <span>Fewer two-wheelers inside internal society lanes</span>
              </li>
              <li className="flex items-start gap-2">
                <Icon icon={CheckCircle2} size={16} className="text-[var(--cc-success)] shrink-0 mt-0.5" />
                <span>Zero hardware or MyGate integration required to pilot</span>
              </li>
            </ul>
          </div>

          <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-6 space-y-3">
            <Icon icon={GraduationCap} size={24} className="text-[var(--cc-green)]" />
            <h2 className="text-2xl font-semibold text-[var(--cc-ink)]">Campus Hostels (DAVV &amp; PGs)</h2>
            <ul className="space-y-2 text-sm text-[var(--cc-ink-muted)]">
              <li className="flex items-start gap-2">
                <Icon icon={CheckCircle2} size={16} className="text-[var(--cc-success)] shrink-0 mt-0.5" />
                <span>Students pool Rs 15 – Rs 40 late-night Maggi, tea &amp; dairy runs</span>
              </li>
              <li className="flex items-start gap-2">
                <Icon icon={CheckCircle2} size={16} className="text-[var(--cc-success)] shrink-0 mt-0.5" />
                <span>Tobacco &amp; alcohol strictly blocked in the shared item picker</span>
              </li>
              <li className="flex items-start gap-2">
                <Icon icon={CheckCircle2} size={16} className="text-[var(--cc-success)] shrink-0 mt-0.5" />
                <span>Hostel-wing circles with 8-minute quick windows</span>
              </li>
            </ul>
          </div>
        </section>

        <section className="rounded-[var(--cc-radius-lg)] bg-[var(--cc-green)] text-[#FAF8F3] p-8 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold text-[#FAF8F3]">Launch a 2-week pilot at your gate</h2>
            <p className="text-sm text-[#EAF5EE]/85">
              Currently onboarding Indore societies in Vijay Nagar, Palasia, and DAVV campus hostels.
            </p>
          </div>
          <Link
            to="/about#waitlist"
            className="inline-flex min-h-12 items-center rounded-[var(--cc-radius-md)] bg-[var(--cc-amber)] px-5 text-sm font-semibold text-[#12211B]"
          >
            Request society onboarding
          </Link>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
