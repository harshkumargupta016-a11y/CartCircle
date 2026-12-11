"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { io } from "socket.io-client";
import { AlertOctagon, ArrowLeft, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { useToast } from "@/components/ui/ToastRegion";
import type { BillCheckResult } from "@/providers/ocr";
import type { FairPickupResult } from "@/domain/pickup-point";
import type { GapFillerSuggestion } from "@/domain/knapsack";

export interface CircleDetailData {
  id: string;
  hostId: string;
  title: string;
  locality: string;
  platform: "zepto" | "blinkit" | "instamart";
  platformLabel: string;
  status: string;
  thresholdPaise: number;
  totalPaise: number;
  shortfallPaise: number;
  deliveryFeePaise: number;
  smallCartFeePaise: number;
  radiusMeters: number;
  womenSafetyOnly: boolean;
  closesAt: string;
  orderedAt: string | null;
  deliveredAt: string | null;
  autoConfirmAt: string | null;
  billImageUrl: string | null;
  billCheck: BillCheckResult | null;
  pickupLandmark: string;
  pickupLocation: { lat: number; lng: number };
  pickupAnalysis: FairPickupResult | null;
  viewerIsMember: boolean;
  readyCheck: {
    checkedInCount: number;
    totalMembers: number;
    satisfied: boolean;
    ratio: number;
  };
  handoverCheck: {
    confirmedCount: number;
    totalMembers: number;
    openDisputesCount: number;
    satisfied: boolean;
  };
  gapFiller: GapFillerSuggestion | null;
  members: Array<{
    userId: string;
    firstName: string;
    role: "host" | "member";
    trustScore: number;
    reliablePayerBadge: boolean;
    onTimePickupBadge: boolean;
    checkedInAt: string | null;
    checkInMethod: string | null;
    confirmedHandoverAt: string | null;
    subtotalPaise: number;
    feeSharePaise: number;
    savedPaise: number;
    lockedPaise: number;
  }>;
  items: Array<{
    id: string;
    memberId: string;
    memberFirstName: string;
    catalogItemId: string;
    name: string;
    packSize: string;
    qty: number;
    unitPricePaise: number;
    totalPaise: number;
    status: string;
  }>;
  consolidatedChecklist: Array<{
    catalogItemId: string;
    name: string;
    packSize: string;
    totalQty: number;
    totalPaise: number;
    forMembers: Array<{ firstName: string; qty: number }>;
  }>;
  takeovers: Array<{
    id: string;
    basketItemId: string;
    itemName: string;
    packSize: string;
    qty: number;
    originalMemberId: string;
    originalFirstName: string;
    claimedByMemberId: string | null;
    realCostPaise: number;
    expiresAt: string;
    status: "open" | "claimed" | "expired";
  }>;
  disputes: Array<{
    id: string;
    basketItemId: string | null;
    raisedByUserId: string;
    raisedByName: string;
    reason: string;
    status: string;
    resolutionNote: string | null;
    createdAt: string;
  }>;
  messages: Array<{
    id: string;
    userId: string;
    firstName: string;
    body: string;
    createdAt: string;
  }>;
  hostRewardFeature: {
    enabled: boolean;
    rewardPaise: number;
  };
}

export function useCircleRoom(circleId: string) {
  const [circle, setCircle] = useState<CircleDetailData | null>(null);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [cRes, aRes] = await Promise.all([
        fetch(`/api/circles/${circleId}`, { cache: "no-store" }),
        fetch("/api/auth", { cache: "no-store" }),
      ]);
      const cData = await cRes.json();
      if (!cRes.ok) {
        setError(cData.error ?? "Circle not found.");
        return;
      }
      setCircle(cData.circle);
      if (aRes.ok) {
        const aData = await aRes.json();
        setActiveUserId(aData.user?.id ?? null);
      }
      setError(null);
    } catch {
      setError("Network error while refreshing circle.");
    } finally {
      setLoading(false);
    }
  }, [circleId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/circles/${circleId}`, { cache: "no-store" }),
      fetch("/api/auth", { cache: "no-store" }),
    ])
      .then(async ([cRes, aRes]) => {
        if (cancelled) return;
        const cData = await cRes.json();
        if (!cRes.ok) {
          setError(cData.error ?? "Circle not found.");
          return;
        }
        setCircle(cData.circle);
        if (aRes.ok) {
          const aData = await aRes.json();
          setActiveUserId(aData.user?.id ?? null);
        }
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError("Network error while refreshing circle.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [circleId]);

  useEffect(() => {
    const socket = io({ path: "/api/socket" });
    socket.emit("circle:join", circleId);
    socket.on("circle:update", (msg: { circleId: string }) => {
      if (msg.circleId === circleId) {
        refresh();
      }
    });
    return () => {
      socket.emit("circle:leave", circleId);
      socket.disconnect();
    };
  }, [circleId, refresh]);

  return { circle, activeUserId, loading, error, refresh };
}

export function CircleWorkspaceHeader({ circle }: { circle: CircleDetailData }) {
  const pathname = usePathname();
  const { notify } = useToast();
  const [sosOpen, setSosOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportKind, setReportKind] = useState<"sos" | "report">("report");

  const tabs = [
    { href: `/app/circles/${circle.id}`, label: "Circle Room" },
    { href: `/app/circles/${circle.id}/member`, label: "Member Dashboard" },
    { href: `/app/circles/${circle.id}/host`, label: "Host Dashboard" },
  ];

  const submitSafety = async () => {
    const res = await fetch("/api/safety", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: reportKind,
        circleId: circle.id,
        reason: reportReason || "Immediate safety check requested at pickup point",
      }),
    });
    if (res.ok) {
      notify(
        reportKind === "sos"
          ? "SOS alert logged with Indore safety desk. Move to a well-lit public spot."
          : "Safety report submitted for ops review.",
        "success"
      );
      setSosOpen(false);
      setReportReason("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/app"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--cc-ink-muted)] hover:text-[var(--cc-green)]"
        >
          <Icon icon={ArrowLeft} size={16} />
          Back to Discover
        </Link>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setReportKind("report");
              setSosOpen(true);
            }}
          >
            <Icon icon={ShieldAlert} size={15} />
            Report
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setReportKind("sos");
              setSosOpen(true);
            }}
          >
            <Icon icon={AlertOctagon} size={15} />
            SOS
          </Button>
        </div>
      </div>

      <div className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="green">{circle.platformLabel}</Badge>
              <Badge
                tone={
                  circle.status === "OPEN"
                    ? "amber"
                    : circle.status === "CLOSED" || circle.status === "READY_CHECK"
                      ? "mint"
                      : circle.status === "REFUNDED" || circle.status === "EXPIRED"
                        ? "danger"
                        : "neutral"
                }
              >
                {circle.status.replace("_", " ")}
              </Badge>
              <span className="text-xs text-[var(--cc-ink-muted)]">{circle.locality}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[var(--cc-ink)]">
              {circle.title}
            </h1>
          </div>

          <div className="text-right">
            {circle.status === "CONFIRMING" && circle.autoConfirmAt ? (
              <CountdownTimer targetIso={circle.autoConfirmAt} prefix="Auto-confirm in " />
            ) : (
              <CountdownTimer targetIso={circle.closesAt} prefix="Pool closes in " />
            )}
            <p className="mt-1 text-xs text-[var(--cc-ink-muted)]">
              Fair pickup: <strong className="text-[var(--cc-ink)]">{circle.pickupLandmark}</strong>
            </p>
          </div>
        </div>

        <ProgressBar currentPaise={circle.totalPaise} thresholdPaise={circle.thresholdPaise} />

        {/* Role Sub-nav */}
        <nav aria-label="Circle views" className="flex flex-wrap gap-2 pt-2 border-t border-[var(--cc-border)]">
          {tabs.map((t) => {
            const active = pathname === t.href;
            return (
              <Link
                key={t.href}
                href={t.href}
                className={[
                  "inline-flex min-h-11 items-center rounded-[var(--cc-radius-md)] px-3.5 text-sm font-medium",
                  active
                    ? "bg-[var(--cc-green)] text-[#FAF8F3] font-semibold"
                    : "bg-[var(--cc-surface-warm)] text-[var(--cc-ink)] hover:bg-[var(--cc-surface-mint)]",
                ].join(" ")}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <Modal
        open={sosOpen}
        onClose={() => setSosOpen(false)}
        title={reportKind === "sos" ? "Emergency Pickup SOS" : "Report or Block Member"}
        description={
          reportKind === "sos"
            ? "Alerts CartCircle Indore safety desk and logs your pickup coordinates. Call 112 immediately if in danger."
            : "Reports add a strike review in Ops and allow blocking future circles with a member."
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="safety-reason" className="block text-sm font-medium text-[var(--cc-ink)]">
              What happened?
            </label>
            <textarea
              id="safety-reason"
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the safety issue or no-show..."
              className="mt-1.5 w-full rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSosOpen(false)}>
              Cancel
            </Button>
            <Button variant={reportKind === "sos" ? "danger" : "primary"} onClick={submitSafety}>
              {reportKind === "sos" ? "Trigger SOS Alert" : "Submit Report"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

