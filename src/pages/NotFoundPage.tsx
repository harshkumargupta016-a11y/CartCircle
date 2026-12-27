import { Link } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { Icon } from "@/components/ui/Icon";
import { BRAND_CONFIG } from "@shared/brand";

export default function NotFoundPage() {
  return (
    <main id="main-content" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-20 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--cc-green)]">
        404 — Outside Circle Radius
      </p>
      <h1 className="mt-3 text-4xl font-semibold text-[var(--cc-ink)]">
        This page is beyond 500 m.
      </h1>
      <p className="mt-3 text-base text-[var(--cc-ink-muted)]">
        The link you followed may have expired or moved. Head back to {BRAND_CONFIG.name} home or jump straight into nearby circles.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] px-4 text-sm font-medium text-[var(--cc-ink)] hover:bg-[var(--cc-surface-mint)]"
        >
          <Icon icon={ArrowLeft} size={16} />
          Back to Home
        </Link>
        <Link
          to="/app"
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-4 text-sm font-medium text-[#FAF8F3] hover:bg-[var(--cc-green-hover)]"
        >
          <Icon icon={Compass} size={16} />
          Open Discover Circles
        </Link>
      </div>
    </main>
  );
}
