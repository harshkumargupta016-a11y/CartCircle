import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CardElement, Elements, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CreditCard,
  Lock,
  ShieldAlert,
  Wallet as WalletIcon,
} from "lucide-react";
import { BRAND_CONFIG, formatRupees } from "@shared/brand";
import type { WalletLedgerRow } from "@shared/types";
import { AppShell } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastRegion";

const STRIPE_PK = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string | undefined;

function StripeCardConfirmForm({
  clientSecret,
  paymentIntentId,
  amountPaise,
  onSuccess,
  onCancel,
}: {
  clientSecret: string;
  paymentIntentId: string;
  amountPaise: number;
  onSuccess: () => Promise<void>;
  onCancel: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const { notify } = useToast();
  const [confirming, setConfirming] = useState(false);

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    const card = elements.getElement(CardElement);
    if (!card) return;

    setConfirming(true);
    try {
      const result = await stripe.confirmCardPayment(clientSecret, {
        payment_method: { card },
      });
      if (result.error) {
        notify(result.error.message ?? "Stripe card confirmation failed.", "error");
        return;
      }
      if (result.paymentIntent?.status === "succeeded") {
        const res = await fetch("/api/payments/confirm-intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentIntentId }),
        });
        const data = await res.json();
        if (!res.ok) {
          notify(data.error ?? "Failed to record ledger credit.", "error");
          return;
        }
        notify(`Stripe Test payment succeeded: +${formatRupees(amountPaise)} credited.`, "success");
        await onSuccess();
      }
    } finally {
      setConfirming(false);
    }
  };

  return (
    <form onSubmit={handleConfirm} className="space-y-4">
      <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] p-3.5">
        <CardElement
          options={{
            style: {
              base: {
                fontSize: "16px",
                color: "#12211B",
                "::placeholder": { color: "#647870" },
              },
            },
          }}
        />
      </div>
      <p className="text-xs text-[var(--cc-ink-muted)]">
        Stripe Test Card: <code className="font-mono font-semibold">4242 4242 4242 4242</code> · any future MM/YY · CVC <code className="font-mono">424</code>
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Back
        </Button>
        <Button type="submit" variant="amber" fullWidth disabled={!stripe || confirming}>
          {confirming ? "Confirming with Stripe..." : `Pay ${formatRupees(amountPaise)}`}
        </Button>
      </div>
    </form>
  );
}

function classifyLedgerEntry(row: WalletLedgerRow): {
  label: string;
  tone: "mint" | "amber" | "neutral" | "danger";
} {
  if (row.accountType === "locked" && row.amountPaise > 0) {
    return { label: "Escrow Lock", tone: "amber" };
  }
  if (row.accountType === "locked" && row.amountPaise < 0) {
    return { label: "Escrow Release", tone: "neutral" };
  }
  if (row.amountPaise > 0) {
    return { label: "Credit", tone: "mint" };
  }
  return { label: "Debit", tone: "danger" };
}

export default function Wallet() {
  const { notify } = useToast();
  const [availablePaise, setAvailablePaise] = useState(0);
  const [lockedPaise, setLockedPaise] = useState(0);
  const [ledger, setLedger] = useState<WalletLedgerRow[]>([]);
  const [stripeServerEnabled, setStripeServerEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  const [topupRupees, setTopupRupees] = useState(150);
  const [cardName, setCardName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [intentState, setIntentState] = useState<{
    mode: "stripe" | "sandbox";
    clientSecret: string;
    paymentIntentId: string;
    amountPaise: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const formatCardNumberInput = (val: string) =>
    val.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");

  const formatExpiryInput = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 4);
    if (digits.length <= 2) return digits;
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  };

  const stripePromise = useMemo(
    () => (STRIPE_PK ? loadStripe(STRIPE_PK) : null),
    []
  );
  const canUseRealStripeElements = Boolean(STRIPE_PK && stripeServerEnabled && stripePromise);

  const loadWallet = useCallback(async () => {
    try {
      const res = await fetch("/api/wallet", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAvailablePaise(data.wallet.availablePaise);
        setLockedPaise(data.wallet.lockedPaise);
        setLedger(data.wallet.ledger);
        setStripeServerEnabled(Boolean(data.stripeEnabled));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const handleStartStripeTopup = async (e: FormEvent) => {
    e.preventDefault();

    const digits = cardNumber.replace(/\D/g, "");
    if (!canUseRealStripeElements) {
      if (digits.length < 13 || digits.length > 19) {
        notify("Enter a valid card number (e.g. 4242 4242 4242 4242).", "error");
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry)) {
        notify("Enter card expiry in MM/YY format.", "error");
        return;
      }
      if (cardCvc.replace(/\D/g, "").length < 3) {
        notify("Enter a valid 3 or 4 digit CVC.", "error");
        return;
      }
    }

    setBusy(true);
    try {
      const key = typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`;
      const amountPaise = Math.round(topupRupees * 100);
      const res = await fetch("/api/payments/create-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountPaise,
          idempotencyKey: `pi_${key}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Unable to create payment intent.", "error");
        return;
      }

      if (data.mode === "stripe" && canUseRealStripeElements) {
        setIntentState(data);
        return;
      }

      const last4 = digits.slice(-4) || "4242";
      const confirmRes = await fetch("/api/payments/confirm-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentIntentId: data.paymentIntentId,
          amountPaise: data.amountPaise,
          methodLabel: `Card •••• ${last4} (Sandbox)`,
        }),
      });
      const confirmData = await confirmRes.json();
      if (!confirmRes.ok) {
        notify(confirmData.error ?? "Card top-up failed.", "error");
        return;
      }
      notify(
        `Added ${formatRupees(data.amountPaise)} with card •••• ${last4}.`,
        "success"
      );
      setCardName("");
      setCardNumber("");
      setCardExpiry("");
      setCardCvc("");
      await loadWallet();
    } finally {
      setBusy(false);
    }
  };

  const filteredLedger = ledger.filter((r) => (filter === "all" ? true : r.txType === filter));

  return (
    <AppShell onUserChanged={loadWallet}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
              Double-Entry Wallet Ledger · INR
            </p>
            <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
              Wallet &amp; Locked Escrow
            </h1>
          </div>
          <Badge tone={canUseRealStripeElements ? "mint" : "amber"}>
            {canUseRealStripeElements
              ? "Stripe Test Mode Connected"
              : "Sandbox Fallback (Stripe keys unset)"}
          </Badge>
        </div>

        <Card surface="warm" className="p-4 flex items-start gap-3 text-xs text-[var(--cc-ink-muted)]">
          <Icon icon={ShieldAlert} size={18} className="text-[var(--cc-amber-ink)] shrink-0 mt-0.5" />
          <p>{BRAND_CONFIG.escrowNotice}</p>
        </Card>

        {loading ? (
          <Skeleton className="h-44 w-full" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <Card surface="green" className="p-5 space-y-1">
                  <span className="text-xs text-[#EAF5EE]/80 inline-flex items-center gap-1">
                    <Icon icon={WalletIcon} size={14} />
                    Available
                  </span>
                  <p className="font-display text-2xl sm:text-3xl font-semibold tabular-nums text-[#FAF8F3]">
                    {formatRupees(availablePaise)}
                  </p>
                </Card>

                <Card surface="mint" className="p-5 space-y-1">
                  <span className="text-xs text-[var(--cc-green)] inline-flex items-center gap-1">
                    <Icon icon={Lock} size={14} />
                    Locked Escrow
                  </span>
                  <p className="font-display text-2xl sm:text-3xl font-semibold tabular-nums text-[var(--cc-ink)]">
                    {formatRupees(lockedPaise)}
                  </p>
                </Card>
              </div>

              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)] inline-flex items-center gap-2">
                    <Icon icon={CreditCard} size={18} className="text-[var(--cc-green)]" />
                    <span>Add Funds via Stripe</span>
                  </h2>
                  <Badge tone="neutral">{canUseRealStripeElements ? "Test Mode" : "Sandbox"}</Badge>
                </div>

                {intentState && canUseRealStripeElements && stripePromise ? (
                  <Elements
                    stripe={stripePromise}
                    options={{ clientSecret: intentState.clientSecret }}
                  >
                    <StripeCardConfirmForm
                      clientSecret={intentState.clientSecret}
                      paymentIntentId={intentState.paymentIntentId}
                      amountPaise={intentState.amountPaise}
                      onSuccess={async () => {
                        setIntentState(null);
                        await loadWallet();
                      }}
                      onCancel={() => setIntentState(null)}
                    />
                  </Elements>
                ) : (
                  <form onSubmit={handleStartStripeTopup} className="space-y-4">
                    <div>
                      <label htmlFor="topup-amt" className="block text-sm font-medium text-[var(--cc-ink)]">
                        Amount (Rs)
                      </label>
                      <div className="mt-1.5 flex gap-2">
                        {[50, 100, 150, 300].map((preset) => (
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
                        min={50}
                        max={5000}
                        required
                        value={topupRupees}
                        onChange={(e) => setTopupRupees(Number(e.target.value))}
                        className="mt-2 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm tabular-nums"
                      />
                    </div>

                    {!canUseRealStripeElements ? (
                      <div className="space-y-3 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] p-3.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--cc-ink-muted)] inline-flex items-center gap-1.5">
                          <Icon icon={CreditCard} size={14} className="text-[var(--cc-green)]" />
                          Card Details
                        </p>
                        <div>
                          <label htmlFor="card-name" className="block text-xs font-medium text-[var(--cc-ink)]">
                            Name on card
                          </label>
                          <input
                            id="card-name"
                            type="text"
                            autoComplete="cc-name"
                            placeholder="Aarav Sharma"
                            value={cardName}
                            onChange={(e) => setCardName(e.target.value)}
                            className="mt-1 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] px-3 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="card-number" className="block text-xs font-medium text-[var(--cc-ink)]">
                            Card number
                          </label>
                          <input
                            id="card-number"
                            type="text"
                            inputMode="numeric"
                            autoComplete="cc-number"
                            required
                            placeholder="4242 4242 4242 4242"
                            value={cardNumber}
                            onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                            className="mt-1 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] px-3 text-sm tabular-nums tracking-wider"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="card-expiry" className="block text-xs font-medium text-[var(--cc-ink)]">
                              Expiry (MM/YY)
                            </label>
                            <input
                              id="card-expiry"
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-exp"
                              required
                              placeholder="12/28"
                              value={cardExpiry}
                              onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                              className="mt-1 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] px-3 text-sm tabular-nums"
                            />
                          </div>
                          <div>
                            <label htmlFor="card-cvc" className="block text-xs font-medium text-[var(--cc-ink)]">
                              CVC
                            </label>
                            <input
                              id="card-cvc"
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-csc"
                              required
                              maxLength={4}
                              placeholder="424"
                              value={cardCvc}
                              onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, "").slice(0, 4))}
                              className="mt-1 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface)] px-3 text-sm tabular-nums"
                            />
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-bg)] p-3 text-xs text-[var(--cc-ink-muted)] space-y-1">
                      <p className="font-semibold text-[var(--cc-ink)]">
                        Stripe Test Card Helper
                      </p>
                      <p>
                        Use card <code className="font-mono font-semibold text-[var(--cc-ink)]">4242 4242 4242 4242</code>, any future expiry, CVC <code className="font-mono">424</code>.
                      </p>
                    </div>

                    <Button type="submit" variant="amber" size="lg" fullWidth disabled={busy}>
                      {busy
                        ? "Processing card..."
                        : canUseRealStripeElements
                          ? `Continue to Stripe Card (Rs ${topupRupees})`
                          : `Add Rs ${topupRupees} with Card`}
                    </Button>
                  </form>
                )}
              </Card>
            </div>

            {/* Live Double-Entry Ledger Table */}
            <Card className="lg:col-span-7 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold text-[var(--cc-ink)]">
                  Double-Entry Ledger ({filteredLedger.length})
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
                    <option value="topup">Top-ups (Stripe / Sandbox)</option>
                    <option value="lock">Escrow Locks</option>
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
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <caption className="visually-hidden">
                      Double-entry wallet ledger showing credits, debits, escrow locks, and settlement references
                    </caption>
                    <thead>
                      <tr className="border-b border-[var(--cc-border)] text-[11px] uppercase tracking-wide text-[var(--cc-ink-muted)]">
                        <th scope="col" className="py-2 pr-3">Description &amp; Ref</th>
                        <th scope="col" className="py-2 pr-3">Account</th>
                        <th scope="col" className="py-2 pr-3">Entry</th>
                        <th scope="col" className="py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cc-border)]">
                      {filteredLedger.map((row) => {
                        const isPositive = row.amountPaise > 0;
                        const kind = classifyLedgerEntry(row);
                        return (
                          <tr key={row.entryId}>
                            <td className="py-3 pr-3">
                              <div className="flex items-start gap-2">
                                <span
                                  className={[
                                    "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                                    isPositive
                                      ? "bg-[var(--cc-success-bg)] text-[var(--cc-success)]"
                                      : "bg-[var(--cc-surface-warm)] text-[var(--cc-ink-muted)]",
                                  ].join(" ")}
                                >
                                  <Icon icon={isPositive ? ArrowDownLeft : ArrowUpRight} size={13} />
                                </span>
                                <div>
                                  <p className="font-medium text-[var(--cc-ink)] leading-snug">
                                    {row.note}
                                  </p>
                                  <p className="text-[11px] text-[var(--cc-ink-subtle)] font-mono">
                                    ref:{row.idempotencyKey.slice(0, 18)} · {row.txType.replaceAll("_", " ")}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 pr-3">
                              <Badge tone="neutral">{row.accountType}</Badge>
                            </td>
                            <td className="py-3 pr-3">
                              <Badge tone={kind.tone}>{kind.label}</Badge>
                            </td>
                            <td
                              className={[
                                "py-3 text-right font-semibold tabular-nums whitespace-nowrap",
                                isPositive ? "text-[var(--cc-success)]" : "text-[var(--cc-ink)]",
                              ].join(" ")}
                            >
                              {isPositive ? "+" : ""}
                              {formatRupees(row.amountPaise)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
