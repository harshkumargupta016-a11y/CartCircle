"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Icon } from "./Icon";

const CONSENT_KEY = "cc_dpdp_cookie_ack_v1";

export function ConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    queueMicrotask(() => {
      try {
        if (!localStorage.getItem(CONSENT_KEY)) {
          setVisible(true);
        }
      } catch {
        // Ignore storage failures
      }
    });
  }, []);

  if (!visible) return null;

  const accept = (choice: "essential" | "all") => {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice, at: new Date().toISOString() }));
    } catch {
      // Ignore
    }
    setVisible(false);
  };

  return (
    <aside
      aria-label="Cookie and DPDP privacy preference"
      className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-40 rounded-[var(--cc-radius-lg)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] p-4 shadow-[var(--cc-shadow-md)]"
    >
      <div className="flex items-start gap-3">
        <Icon icon={ShieldCheck} size={20} className="text-[var(--cc-green)] shrink-0 mt-0.5" />
        <div className="space-y-2 text-xs text-[var(--cc-ink-muted)]">
          <p className="font-semibold text-[var(--cc-ink)] text-sm">
            Essential session &amp; DPDP privacy notice
          </p>
          <p>
            We use essential cookies only for your circle session and wallet safety. Approximate radius location is shared only while discovering circles.{" "}
            <Link href="/privacy" className="underline font-medium text-[var(--cc-green)]">
              Read DPDP policy
            </Link>
            .
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => accept("essential")}
              className="min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] px-3 text-xs font-medium text-[var(--cc-ink)] hover:bg-[var(--cc-surface-warm)] cursor-pointer"
            >
              Essential only
            </button>
            <button
              type="button"
              onClick={() => accept("all")}
              className="min-h-11 rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-3.5 text-xs font-medium text-[#FAF8F3] hover:bg-[var(--cc-green-hover)] cursor-pointer"
            >
              Acknowledge
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

