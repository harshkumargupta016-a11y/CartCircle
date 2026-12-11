"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, Lock, ShieldAlert, Wallet } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastRegion";
import { BRAND_CONFIG, formatRupees } from "@/config/brand";

interface LedgerRow {
  entryId: string;
  transactionId: string;
  idempotencyKey: string;
  txType: string;
  note: string;
  accountType: string;
  amountPaise: number;
  circleId: string | null;
  createdAt: string;
}

export default function WalletPage() {
  const { notify } = useToast();
  const [availablePaise, setAvailablePaise] = useState(0);
  const [lockedPaise, setLockedPaise] = useState(0);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  const [topupRupees, setTopupRupees] = useState(150);
  const [upiHandle, setUpiHandle] = useState("aarav@okaxis");
  const [toppingUp, setToppingUp] = useState(false);

  const loadWallet = useCallback(async () => {
    try {
      const res = await fetch("/api/wallet", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAvailablePaise(data.wallet.availablePaise);
        setLockedPaise(data.wallet.lockedPaise);
        setLedger(data.wallet.ledger);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  const handleTopup = async (e: FormEvent) => {
    e.preventDefault();
    setToppingUp(true);
    try {
      const res = await fetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountPaise: Math.round(topupRupees * 100),
          upiHandle,
          idempotencyKey: `ui_topup_${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Sandbox UPI top-up failed", "error");
        return;
      }
      notify(`Sandbox UPI succeeded: +Rs ${topupRupees} added to available wallet.`, "success");
      await loadWallet();
    } finally {
      setToppingUp(false);
    }
  };

  const filteredLedger = ledger.filter((r) => (filter === "all" ? true : r.txType === filter));

  return (
    <AppShell onUserChanged={loadWallet}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
              Double-Entry Wallet Ledger · Sandbox Mode
            </p>
            <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
              Wallet &amp; Locked Commitments
            </h1>
          </div>
          <Badge tone="amber">Sandbox UPI (Razorpay / Cashfree interface)</Badge>
        </div>

        {/* Legal / Escrow & RBI PPI Notice */}
        <Card surface="warm" className="p-4 flex items-start gap-3 text-xs text-[var(--cc-ink-muted)]">
          <Icon icon={ShieldAlert} size={18} className="text-[var(--cc-amber-ink)] shrink-0 mt-0.5" />
          <p>{BRAND_CONFIG.escrowNotice}</p>
        </Card>

        {loading ? (
          <Skeleton className="h-44 w-full" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            {/* Balances + Sandbox UPI Top-Up */}
            <div className="lg:col-span-5 space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <Card surface="green" className="p-5 space-y-1">
                  <span className="text-xs text-[#EAF5EE]/80 inline-flex items-center gap-1">
                    <Icon icon={Wallet} size={14} />
                    Available
                  </span>
                  <p className="font-display text-2xl sm:text-3xl font-semibold tabular-nums text-[#FAF8F3]">
                    {formatRupees(availablePaise)}
                  </p>
                </Card>

                <Card surface="mint" className="p-5 space-y-1">
                  <span className="text-xs text-[var(--cc-green)] inline-flex items-center gap-1">
                    <Icon icon={Lock} size={14} />
                    Locked in circles
                  </span>
                  <p className="font-display text-2xl sm:text-3xl font-semibold tabular-nums text-[var(--cc-ink)]">
                    {formatRupees(lockedPaise)}
                  </p>
                </Card>
              </div>

              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                    Add money via Sandbox UPI
                  </h2>
                  <Badge tone="neutral">Test only</Badge>
                </div>

                <form onSubmit={handleTopup} className="space-y-4">
                  <div>
                    <label htmlFor="topup-amt" className="block text-sm font-medium text-[var(--cc-ink)]">
                      Amount (Rs)
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      {[100, 150, 300, 500].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setTopupRupees(preset)}
                          className={[
                            "min-h-11 flex-1 rounded-[var(--cc-radius-md)] border text-xs font-semibold tabular-nums cursor-pointer",
                            topupRupees === preset
                              ? "border-[var(--cc-green)] bg-[var(--cc-surface-mint)] text-[var(--cc-green)]"
                              : "border-[var(--cc-border)] bg-[var(--cc-bg)] text-[var(--cc-ink)]",
                          ].join(" ")}
                        >
                          Rs {preset}
                        </button>
                      ))}
                    </div>
                    <input
                      id="topup-amt"
                      type="number"
                      min={10}
                      max={5000}
                      required
                      value={topupRupees}
                      onChange={(e) => setTopupRupees(Number(e.target.value))}
                      className="mt-2 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label htmlFor="upi-handle" className="block text-sm font-medium text-[var(--cc-ink)]">
                      UPI ID (Sandbox)
                    </label>
                    <input
                      id="upi-handle"
                      type="text"
                      required
                      value={upiHandle}
                      onChange={(e) => setUpiHandle(e.target.value)}
                      className="mt-1.5 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
                    />
                  </div>

                  <Button type="submit" variant="amber" size="lg" fullWidth disabled={toppingUp}>
                    {toppingUp ? "Processing Sandbox UPI..." : `Pay Rs ${topupRupees} (Sandbox UPI)`}
                  </Button>
                </form>
              </Card>
            </div>

            {/* Double-entry Ledger */}
            <Card className="lg:col-span-7 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold text-[var(--cc-ink)]">
                  Transaction Ledger ({filteredLedger.length})
                </h2>

                <div>
                  <label htmlFor="ledger-filter" className="visually-hidden">
                    Filter ledger entries
                  </label>
                  <select
                    id="ledger-filter"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    className="min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-xs font-medium"
                  >
                    <option value="all">All movements</option>
                    <option value="topup">UPI Top-ups</option>
                    <option value="lock">Circle Locks</option>
                    <option value="unlock">Unlocks / Pre-cancel</option>
                    <option value="late_cancel_deduct">Late-cancel deductions</option>
                    <option value="takeover_claim">Take-over claims</option>
                    <option value="host_settlement">Host settlements</option>
                    <option value="host_reward">Host rewards</option>
                    <option value="refund">Refunds</option>
                  </select>
                </div>
              </div>

              {filteredLedger.length === 0 ? (
                <p className="text-sm text-[var(--cc-ink-muted)] py-6">
                  No ledger postings match this filter.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--cc-border)]">
                  {filteredLedger.map((row) => {
                    const isCredit = row.amountPaise > 0;
                    return (
                      <li key={row.entryId} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={[
                              "mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                              isCredit
                                ? "bg-[var(--cc-success-bg)] text-[var(--cc-success)]"
                                : "bg-[var(--cc-surface-warm)] text-[var(--cc-ink-muted)]",
                            ].join(" ")}
                          >
                            <Icon icon={isCredit ? ArrowDownLeft : ArrowUpRight} size={14} />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--cc-ink)] truncate">
                              {row.note}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--cc-ink-subtle)]">
                              <Badge tone="neutral">{row.accountType}</Badge>
                              <span>{row.txType.replaceAll("_", " ")}</span>
                              <span>· {new Date(row.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
                            </div>
                          </div>
                        </div>

                        <span
                          className={[
                            "text-sm font-semibold tabular-nums shrink-0",
                            isCredit ? "text-[var(--cc-success)]" : "text-[var(--cc-ink)]",
                          ].join(" ")}
                        >
                          {isCredit ? "+" : ""}
                          {formatRupees(row.amountPaise)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}

