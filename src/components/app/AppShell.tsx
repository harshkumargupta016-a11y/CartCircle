"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Compass,
  PlusCircle,
  Shield,
  User,
  Wallet,
} from "lucide-react";
import { BrandMark } from "@/components/marketing/SiteHeader";
import { Icon } from "@/components/ui/Icon";
import { formatRupees } from "@/config/brand";
import { useToast } from "@/components/ui/ToastRegion";

export interface AppUserSummary {
  id: string;
  firstName: string;
  locality: string;
  lat: number;
  lng: number;
  trustScore: number;
  strikes: number;
  womenSafetyOnly: boolean;
}

const APP_TABS = [
  { href: "/app", label: "Discover", icon: Compass },
  { href: "/app/start", label: "Start", icon: PlusCircle },
  { href: "/app/wallet", label: "Wallet", icon: Wallet },
  { href: "/app/disputes", label: "Disputes", icon: AlertTriangle },
  { href: "/app/profile", label: "Profile", icon: User },
  { href: "/admin", label: "Ops", icon: Shield },
];

export function AppShell({
  children,
  onUserChanged,
}: {
  children: ReactNode;
  onUserChanged?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { notify } = useToast();

  const [user, setUser] = useState<AppUserSummary | null>(null);
  const [demoUsers, setDemoUsers] = useState<AppUserSummary[]>([]);
  const [walletAvailable, setWalletAvailable] = useState<number | null>(null);
  const [switching, setSwitching] = useState(false);

  const loadHeaderState = async () => {
    try {
      const [authRes, walletRes] = await Promise.all([
        fetch("/api/auth", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }),
      ]);
      if (authRes.ok) {
        const authData = await authRes.json();
        setUser(authData.user);
        setDemoUsers(authData.demoUsers ?? []);
      }
      if (walletRes.ok) {
        const wData = await walletRes.json();
        setWalletAvailable(wData.wallet?.availablePaise ?? 0);
      }
    } catch {
      // Ignore offline errors in header
    }
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/auth", { cache: "no-store" }),
      fetch("/api/wallet", { cache: "no-store" }),
    ])
      .then(async ([authRes, walletRes]) => {
        if (cancelled) return;
        if (authRes.ok) {
          const authData = await authRes.json();
          setUser(authData.user);
          setDemoUsers(authData.demoUsers ?? []);
        }
        if (walletRes.ok) {
          const wData = await walletRes.json();
          setWalletAvailable(wData.wallet?.availablePaise ?? 0);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  const handleSwitchUser = async (userId: string) => {
    setSwitching(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "switch_user", userId }),
      });
      if (res.ok) {
        const data = await res.json();
        notify(`Switched active neighbour to ${data.firstName}`, "success");
        await loadHeaderState();
        router.refresh();
        onUserChanged?.();
      }
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--cc-bg)] pb-20 md:pb-0">
      <header className="sticky top-0 z-30 border-b border-[var(--cc-border)] bg-[var(--cc-surface)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/" className="min-h-11 inline-flex items-center" aria-label="CartCircle Home">
              <BrandMark />
            </Link>
            <nav aria-label="App primary" className="hidden md:flex items-center gap-1">
              {APP_TABS.map((tab) => {
                const active =
                  tab.href === "/app"
                    ? pathname === "/app" || pathname.startsWith("/app/circles")
                    : pathname.startsWith(tab.href);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={[
                      "inline-flex min-h-11 items-center gap-1.5 rounded-[var(--cc-radius-md)] px-3 text-sm font-medium transition-colors",
                      active
                        ? "bg-[var(--cc-surface-mint)] text-[var(--cc-green)] font-semibold"
                        : "text-[var(--cc-ink-muted)] hover:bg-[var(--cc-surface-warm)]",
                    ].join(" ")}
                  >
                    <Icon icon={tab.icon} size={16} />
                    <span>{tab.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {walletAvailable !== null ? (
              <Link
                href="/app/wallet"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--cc-radius-pill)] border border-[#c3decb] bg-[var(--cc-surface-mint)] px-3 text-xs font-semibold text-[var(--cc-green)] tabular-nums"
                title="Available wallet balance"
              >
                <Icon icon={Wallet} size={14} />
                <span>{formatRupees(walletAvailable)}</span>
              </Link>
            ) : null}

            <div className="flex items-center gap-1.5">
              <label htmlFor="demo-user-switch" className="visually-hidden">
                Active demo neighbour
              </label>
              <select
                id="demo-user-switch"
                value={user?.id ?? ""}
                disabled={switching || demoUsers.length === 0}
                onChange={(e) => handleSwitchUser(e.target.value)}
                className="min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-2.5 text-xs font-medium text-[var(--cc-ink)] max-w-[160px]"
              >
                {demoUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.firstName} ({u.locality})
                  </option>
                ))}
              </select>
              <Link
                href="/app/onboarding"
                className="hidden sm:inline-flex min-h-11 items-center rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] px-2.5 text-xs font-medium text-[var(--cc-ink-muted)] hover:bg-[var(--cc-surface-warm)]"
              >
                OTP Login
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Mobile app navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-6 border-t border-[var(--cc-border)] bg-[var(--cc-surface)] md:hidden"
      >
        {APP_TABS.map((tab) => {
          const active =
            tab.href === "/app"
              ? pathname === "/app" || pathname.startsWith("/app/circles")
              : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={[
                "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                active ? "text-[var(--cc-green)] font-semibold" : "text-[var(--cc-ink-muted)]",
              ].join(" ")}
            >
              <Icon icon={tab.icon} size={18} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

