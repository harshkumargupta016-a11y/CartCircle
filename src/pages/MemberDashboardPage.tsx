import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  MapPin,
  Navigation,
  Timer,
  Trash2,
} from "lucide-react";
import { formatRupees } from "@shared/brand";
import { AppShell } from "@/components/app/AppShell";
import {
  CircleWorkspaceHeader,
  useCircleRoom,
} from "@/components/product/CircleWorkspaceHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastRegion";

export default function MemberDashboardPage() {
  const { id = "" } = useParams<{ id: string }>();
  const { circle, activeUserId, loading, error, refresh } = useCircleRoom(id);
  const { notify } = useToast();

  const [checkingIn, setCheckingIn] = useState(false);
  const [confirmingHandover, setConfirmingHandover] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<{
    id: string;
    name: string;
    totalPaise: number;
  } | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const me = circle?.members.find((m) => m.userId === activeUserId);
  const myItems = circle?.items.filter((i) => i.memberId === activeUserId) ?? [];
  const openTakeovers = circle?.takeovers.filter((t) => t.status === "open") ?? [];

  const handleCheckIn = async (method: "gps" | "manual") => {
    if (!circle) return;
    setCheckingIn(true);
    try {
      let payload: { method: "gps" | "manual"; lat?: number; lng?: number } = { method: "manual" };

      if (method === "gps") {
        if (!navigator.geolocation) {
          notify(
            "Location is not supported on this browser. Please use the \"I'm here\" fallback.",
            "error"
          );
          return;
        }
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 10_000,
              maximumAge: 0,
            });
          });
          payload = {
            method: "gps",
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          };
        } catch (geoErr) {
          const code = (geoErr as GeolocationPositionError)?.code;
          notify(
            code === 1
              ? "Please enable location permission in your browser to check in via GPS (or tap \"I'm here\")."
              : "Could not read your GPS location right now. Enable location services or tap \"I'm here\".",
            "error"
          );
          return;
        }
      }

      const res = await fetch(`/api/circles/${id}/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Check-in failed", "error");
        return;
      }
      notify(
        method === "gps"
          ? "Checked in with your live GPS location!"
          : "Manual 'I'm here' check-in recorded.",
        "success"
      );
      await refresh();
    } finally {
      setCheckingIn(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const key = typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`;
      const res = await fetch(`/api/circles/${id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          basketItemId: cancelTarget.id,
          idempotencyKey: `cancel_${cancelTarget.id}_${key}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not cancel item", "error");
        return;
      }
      notify(
        circle?.status === "ORDERED"
          ? `Cancelled ${cancelTarget.name}. Real cost (${formatRupees(cancelTarget.totalPaise)}) deducted & listed Up for grabs for 5 min.`
          : `Removed ${cancelTarget.name}. ${formatRupees(cancelTarget.totalPaise)} unlocked back to your wallet.`,
        "info"
      );
      setCancelTarget(null);
      await refresh();
    } finally {
      setCancelling(false);
    }
  };

  const handleClaimTakeover = async (offerId: string) => {
    const key = typeof crypto !== "undefined" ? crypto.randomUUID() : `${offerId}_${activeUserId}`;
    const res = await fetch(`/api/circles/${id}/takeover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        offerId,
        idempotencyKey: `claim_${offerId}_${key}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error ?? "Could not claim item", "error");
      return;
    }
    notify("Item claimed! Penalty split credited to contributors.", "success");
    await refresh();
  };

  const handleConfirmHandover = async () => {
    setConfirmingHandover(true);
    try {
      const res = await fetch(`/api/circles/${id}/confirm`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not confirm handover", "error");
        return;
      }
      notify(
        data.circle.status === "CLOSED"
          ? "80% handover reached! Wallet settled and circle closed."
          : "Handover confirmed! Waiting for remaining neighbours or 2h auto-confirm.",
        "success"
      );
      await refresh();
    } finally {
      setConfirmingHandover(false);
    }
  };

  const isPostOrder = circle?.status === "ORDERED";

  return (
    <AppShell onUserChanged={refresh}>
      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : error || !circle ? (
        <Card className="p-6 text-center">
          <p className="text-[var(--cc-danger)] font-semibold">{error ?? "Circle not found."}</p>
        </Card>
      ) : (
        <div className="space-y-6">
          <CircleWorkspaceHeader circle={circle} />

          {!me ? (
            <Card className="p-6 text-center space-y-3">
              <p className="font-semibold text-[var(--cc-ink)]">
                You haven&apos;t joined this circle yet.
              </p>
              <Link
                to={`/app/circles/${circle.id}`}
                className="inline-flex min-h-11 items-center rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-4 text-sm font-semibold text-[#FAF8F3]"
              >
                Add items in Circle Room
              </Link>
            </Card>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-7 space-y-6">
                <Card surface="mint" className="p-5 grid gap-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-[var(--cc-ink-muted)]">Your locked basket</p>
                    <p className="mt-0.5 text-xl font-semibold text-[var(--cc-ink)] tabular-nums">
                      {formatRupees(me.subtotalPaise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--cc-ink-muted)]">Proportional fee share</p>
                    <p className="mt-0.5 text-xl font-semibold text-[var(--cc-ink)] tabular-nums">
                      {formatRupees(me.feeSharePaise)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--cc-green)] font-semibold">Saved vs ordering alone</p>
                    <p className="mt-0.5 text-xl font-semibold text-[var(--cc-success)] tabular-nums">
                      {formatRupees(me.savedPaise)}
                    </p>
                  </div>
                </Card>

                <Card className="p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-semibold text-[var(--cc-ink)]">My Circle Items</h2>
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--cc-ink-muted)] tabular-nums">
                      <Icon icon={Lock} size={13} className="text-[var(--cc-green)]" />
                      Locked in wallet: {formatRupees(me.lockedPaise)}
                    </span>
                  </div>

                  {myItems.length === 0 ? (
                    <p className="text-sm text-[var(--cc-ink-muted)]">
                      No active items under your name in this circle.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--cc-border)]">
                      {myItems.map((item) => {
                        const canCancel =
                          item.status === "active" &&
                          (circle.status === "OPEN" ||
                            circle.status === "READY_CHECK" ||
                            circle.status === "ORDERED");
                        return (
                          <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-[var(--cc-ink)]">
                                {item.qty}x {item.name} ({item.packSize})
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-[var(--cc-ink-muted)]">
                                <span className="tabular-nums">{formatRupees(item.totalPaise)}</span>
                                {item.productUrl ? (
                                  <a
                                    href={item.productUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="underline text-[var(--cc-green)]"
                                  >
                                    Product link
                                  </a>
                                ) : null}
                                <Badge tone={item.status === "active" ? "mint" : "neutral"}>
                                  {item.status.replaceAll("_", " ")}
                                </Badge>
                              </div>
                            </div>

                            {canCancel ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setCancelTarget({
                                    id: item.id,
                                    name: item.name,
                                    totalPaise: item.totalPaise,
                                  })
                                }
                              >
                                <Icon icon={Trash2} size={14} className="text-[var(--cc-danger)]" />
                                <span>{isPostOrder ? "Late cancel" : "Remove"}</span>
                              </Button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>

                {openTakeovers.length > 0 ? (
                  <Card surface="warm" className="p-5 space-y-3 border border-[var(--cc-amber)]">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--cc-amber-ink)]">
                      <Icon icon={Timer} size={16} />
                      <span>Up for grabs (5-min take-over)</span>
                    </div>
                    <ul className="space-y-2">
                      {openTakeovers.map((offer) => (
                        <li
                          key={offer.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--cc-radius-md)] bg-[var(--cc-surface)] p-3 border border-[var(--cc-border)]"
                        >
                          <div className="text-sm">
                            <p className="font-semibold text-[var(--cc-ink)]">
                              {offer.qty}x {offer.itemName} —{" "}
                              <span className="tabular-nums">{formatRupees(offer.realCostPaise)}</span>
                            </p>
                            <CountdownTimer targetIso={offer.expiresAt} prefix="Expires in " />
                          </div>
                          <Button
                            variant="amber"
                            size="sm"
                            disabled={offer.originalMemberId === activeUserId}
                            onClick={() => handleClaimTakeover(offer.id)}
                          >
                            {offer.originalMemberId === activeUserId
                              ? "Waiting for claimant"
                              : `Claim for ${formatRupees(offer.realCostPaise)}`}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </Card>
                ) : null}
              </div>

              <div className="lg:col-span-5 space-y-6">
                <Card className="p-5 space-y-4">
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                    1. Pickup Point Check-In
                  </h2>
                  <p className="text-xs text-[var(--cc-ink-muted)]">
                    Fair pickup spot: <strong>{circle.pickupLandmark}</strong>. Check in when you arrive after the host locks the cart and places the order.
                  </p>
                  <p className="text-[11px] text-[var(--cc-ink-subtle)] border-l-2 border-[var(--cc-amber)] pl-2.5">
                    The host waits 10 minutes at the pickup point, then keeps unclaimed items for later collection. The member still pays.
                  </p>

                  {me.checkedInAt ? (
                    <div className="rounded-[var(--cc-radius-md)] bg-[var(--cc-surface-mint)] p-3 text-sm text-[var(--cc-green)] font-medium inline-flex items-center gap-2">
                      <Icon icon={CheckCircle2} size={18} />
                      <span>Checked in ({me.checkInMethod})</span>
                    </div>
                  ) : circle.status === "LOCKED" ||
                    circle.status === "ORDERED" ||
                    circle.status === "DELIVERED" ||
                    circle.status === "CONFIRMING" ? (
                    <div className="space-y-2">
                      <Button
                        variant="primary"
                        size="md"
                        fullWidth
                        disabled={checkingIn}
                        onClick={() => handleCheckIn("gps")}
                      >
                        <Icon icon={Navigation} size={16} />
                        <span>Check in via GPS (within 80 m)</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="md"
                        fullWidth
                        disabled={checkingIn}
                        onClick={() => handleCheckIn("manual")}
                      >
                        <Icon icon={MapPin} size={16} />
                        <span>I&apos;m here (indoor GPS fallback)</span>
                      </Button>
                    </div>
                  ) : circle.status === "OPEN" || circle.status === "READY_CHECK" ? (
                    <p className="text-xs text-[var(--cc-ink-muted)]">
                      Check-in opens after the host locks the cart and places the order. You&apos;ll get an email with the delivery spot and Google Maps link.
                    </p>
                  ) : (
                    <p className="text-xs text-[var(--cc-ink-muted)]">Check-in window closed.</p>
                  )}
                </Card>

                <Card className="p-5 space-y-4">
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                    2. Handover Confirmation
                  </h2>
                  <p className="text-xs text-[var(--cc-ink-muted)] tabular-nums">
                    {circle.handoverCheck.confirmedCount} of {circle.handoverCheck.totalMembers} confirmed. Funds release at 80% or after 2 hours with zero open disputes.
                  </p>

                  {me.confirmedHandoverAt ? (
                    <div className="rounded-[var(--cc-radius-md)] bg-[var(--cc-surface-mint)] p-3 text-sm text-[var(--cc-green)] font-medium inline-flex items-center gap-2">
                      <Icon icon={CheckCircle2} size={18} />
                      <span>You confirmed handover</span>
                    </div>
                  ) : circle.status === "CONFIRMING" ? (
                    <div className="space-y-2.5">
                      <Button
                        variant="amber"
                        size="lg"
                        fullWidth
                        disabled={confirmingHandover}
                        onClick={handleConfirmHandover}
                      >
                        <Icon icon={CheckCircle2} size={18} />
                        <span>{confirmingHandover ? "Confirming..." : "I got my items"}</span>
                      </Button>
                      <Link
                        to="/app/disputes"
                        className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] text-xs font-semibold text-[var(--cc-danger)] hover:bg-[var(--cc-danger-bg)]"
                      >
                        <Icon icon={AlertTriangle} size={14} />
                        <span>Missing or damaged item? Raise dispute</span>
                      </Link>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--cc-ink-muted)]">
                      Unlocks after host taps &ldquo;Order received&rdquo; and uploads the bill.
                    </p>
                  )}
                </Card>
              </div>
            </div>
          )}

          <Modal
            open={Boolean(cancelTarget)}
            onClose={() => setCancelTarget(null)}
            title={isPostOrder ? "Confirm late cancellation" : "Remove item from circle?"}
          >
            {cancelTarget ? (
              <div className="space-y-4">
                {isPostOrder ? (
                  <div className="rounded-[var(--cc-radius-md)] border border-[#f5c2be] bg-[var(--cc-danger-bg)] p-3.5 text-sm text-[var(--cc-danger)] space-y-1">
                    <p className="font-semibold">
                      Order already placed on {circle.platformLabel}
                    </p>
                    <p>
                      Cancelling now deducts ONLY the real cost of{" "}
                      <strong>{cancelTarget.name}</strong> (
                      <strong className="tabular-nums">{formatRupees(cancelTarget.totalPaise)}</strong>
                      )—never your full wallet balance. It will appear as &ldquo;Up for grabs&rdquo; for 5 minutes; if unclaimed, the host keeps it and is reimbursed.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--cc-ink-muted)]">
                    Because the host has not placed the order yet, cancelling{" "}
                    <strong>{cancelTarget.name}</strong> has <strong>Rs 0 penalty</strong>.{" "}
                    <span className="tabular-nums">{formatRupees(cancelTarget.totalPaise)}</span> will unlock back to your wallet immediately.
                  </p>
                )}

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setCancelTarget(null)}>
                    Keep item
                  </Button>
                  <Button
                    variant={isPostOrder ? "danger" : "primary"}
                    disabled={cancelling}
                    onClick={handleConfirmCancel}
                  >
                    {cancelling
                      ? "Processing..."
                      : isPostOrder
                        ? `Confirm & deduct ${formatRupees(cancelTarget.totalPaise)}`
                        : "Remove & unlock"}
                  </Button>
                </div>
              </div>
            ) : null}
          </Modal>
        </div>
      )}
    </AppShell>
  );
}
