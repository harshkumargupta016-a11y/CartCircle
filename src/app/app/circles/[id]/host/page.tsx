"use client";

import { use, useState, type ChangeEvent } from "react";
import Link from "next/link";
import {
  Award,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileCheck2,
  ShoppingBag,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import {
  CircleWorkspaceHeader,
  useCircleRoom,
} from "@/components/product/CircleWorkspaceHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastRegion";
import { formatRupees } from "@/config/brand";

const SAMPLE_MOCK_BILL_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220"><rect width="100%" height="100%" fill="#FAF8F3"/><text x="20" y="40" font-family="sans-serif" font-size="16" font-weight="bold" fill="#0B3D2E">SANDBOX QUICK-COMMERCE INVOICE</text><text x="20" y="75" font-family="sans-serif" font-size="13" fill="#12211B">Delivery Fee: Rs 0 (Threshold Met)</text><text x="20" y="105" font-family="sans-serif" font-size="13" fill="#12211B">Pooled Items Verified (Mock Bill)</text></svg>'
  );

export default function HostDashboardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { circle, activeUserId, loading, error, refresh } = useCircleRoom(id);
  const { notify } = useToast();

  const [copied, setCopied] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [billPreview, setBillPreview] = useState<string>("");
  const [submittingDelivery, setSubmittingDelivery] = useState(false);

  const handleCopyChecklist = async () => {
    if (!circle) return;
    const lines = [
      `${circle.platformLabel} Consolidated Order — ${circle.title}`,
      ...circle.consolidatedChecklist.map(
        (row) =>
          `- ${row.totalQty}x ${row.name} (${row.packSize}) [~${formatRupees(row.totalPaise)}] for ${row.forMembers
            .map((m) => `${m.firstName} x${m.qty}`)
            .join(", ")}`
      ),
      `Total Basket: ${formatRupees(circle.totalPaise)}`,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      notify("Consolidated checklist copied! Paste or read in your quick-commerce app.", "success");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      notify("Copy blocked by browser; select the table text directly.", "info");
    }
  };

  const handlePlaceOrder = async () => {
    setPlacing(true);
    try {
      const res = await fetch(`/api/circles/${id}/order`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Cannot place order yet", "error");
        return;
      }
      notify("Marked as ORDERED! Upload the bill screenshot once delivery arrives.", "success");
      await refresh();
    } finally {
      setPlacing(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setBillPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleMarkReceived = async () => {
    const payloadUrl = billPreview || SAMPLE_MOCK_BILL_SVG;
    setSubmittingDelivery(true);
    try {
      const res = await fetch(`/api/circles/${id}/deliver`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billImageDataUrl: payloadUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Failed to verify bill", "error");
        return;
      }
      notify(
        "Order received & stub bill check passed! Members now have 2 hours to confirm handover.",
        "success"
      );
      await refresh();
    } finally {
      setSubmittingDelivery(false);
    }
  };

  const isHost = Boolean(circle && activeUserId === circle.hostId);
  const readyPct = circle
    ? Math.round(circle.readyCheck.ratio * 100)
    : 0;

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

          {!isHost ? (
            <Card surface="warm" className="p-4 text-sm text-[var(--cc-ink)]">
              You are viewing the Host Dashboard in read-only mode. Switch active neighbour to{" "}
              <strong>{circle.members.find((m) => m.role === "host")?.firstName ?? "Host"}</strong> in the top bar to test host controls.
            </Card>
          ) : null}

          {/* Host Reward Feature Flag Banner (Rule 14) */}
          {circle.hostRewardFeature.enabled ? (
            <Card surface="mint" className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Icon icon={Award} size={20} className="text-[var(--cc-green)] shrink-0" />
                <div className="text-sm">
                  <p className="font-semibold text-[var(--cc-ink)]">
                    Host stewardship credit: +{formatRupees(circle.hostRewardFeature.rewardPaise)}
                  </p>
                  <p className="text-xs text-[var(--cc-ink-muted)]">
                    Feature-flagged credit released to your wallet when handover completes with zero open disputes.
                  </p>
                </div>
              </div>
              <Badge tone="green">Active</Badge>
            </Card>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-12 items-start">
            {/* Consolidated Checklist */}
            <Card className="lg:col-span-7 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-semibold text-[var(--cc-ink)]">
                    Consolidated {circle.platformLabel} Checklist
                  </h2>
                  <p className="text-xs text-[var(--cc-ink-muted)]">
                    Recreate these exact items in your {circle.platformLabel} app. CartCircle never calls external store APIs.
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={handleCopyChecklist}>
                  <Icon icon={copied ? Check : ClipboardCopy} size={15} />
                  <span>{copied ? "Copied list" : "Copy list"}</span>
                </Button>
              </div>

              {circle.consolidatedChecklist.length === 0 ? (
                <p className="text-sm text-[var(--cc-ink-muted)] py-4">No items added yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <caption className="visually-hidden">
                      Consolidated shopping checklist for {circle.platformLabel}
                    </caption>
                    <thead>
                      <tr className="border-b border-[var(--cc-border)] text-xs uppercase text-[var(--cc-ink-muted)]">
                        <th scope="col" className="py-2 pr-3">Item</th>
                        <th scope="col" className="py-2 pr-3">Total Qty</th>
                        <th scope="col" className="py-2 pr-3">Who it is for</th>
                        <th scope="col" className="py-2 text-right">Approx Price</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--cc-border)]">
                      {circle.consolidatedChecklist.map((row) => (
                        <tr key={row.catalogItemId}>
                          <td className="py-3 pr-3 font-medium text-[var(--cc-ink)]">
                            {row.name}
                            <span className="block text-xs text-[var(--cc-ink-muted)] font-normal">
                              {row.packSize}
                            </span>
                          </td>
                          <td className="py-3 pr-3 font-semibold tabular-nums">{row.totalQty}</td>
                          <td className="py-3 pr-3 text-xs text-[var(--cc-ink-muted)]">
                            {row.forMembers.map((m) => `${m.firstName} (${m.qty})`).join(", ")}
                          </td>
                          <td className="py-3 text-right font-semibold tabular-nums">
                            {formatRupees(row.totalPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Right: 80% Ready Check -> Place Order -> Bill Upload & Order Received */}
            <div className="lg:col-span-5 space-y-6">
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                    1. 80% Ready Check Meter
                  </h2>
                  <Badge tone={circle.readyCheck.satisfied ? "mint" : "amber"}>
                    {readyPct}% at spot
                  </Badge>
                </div>

                <p className="text-sm text-[var(--cc-ink-muted)] tabular-nums">
                  {circle.readyCheck.checkedInCount} of {circle.readyCheck.totalMembers} neighbours checked in near{" "}
                  <strong>{circle.pickupLandmark}</strong>.
                </p>

                <div
                  role="progressbar"
                  aria-label="Member ready-check ratio"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={readyPct}
                  className="h-3 w-full rounded-full bg-[var(--cc-surface-warm)] overflow-hidden border border-[var(--cc-border)]"
                >
                  <div
                    className={`h-full cc-progress-fill ${
                      circle.readyCheck.satisfied ? "bg-[var(--cc-success)]" : "bg-[var(--cc-amber)]"
                    }`}
                    style={{ width: `${readyPct}%` }}
                  />
                </div>

                {circle.status === "OPEN" || circle.status === "READY_CHECK" ? (
                  <div className="space-y-2 pt-1">
                    <Button
                      variant="primary"
                      size="lg"
                      fullWidth
                      disabled={!isHost || !circle.readyCheck.satisfied || circle.status !== "READY_CHECK" || placing}
                      onClick={handlePlaceOrder}
                    >
                      <Icon icon={ShoppingBag} size={18} />
                      <span>
                        {placing
                          ? "Placing order..."
                          : circle.status !== "READY_CHECK"
                            ? "Reach threshold first"
                            : !circle.readyCheck.satisfied
                              ? "Unlocks at 80% check-in"
                              : `Place order on ${circle.platformLabel}`}
                      </span>
                    </Button>
                    <p className="text-xs text-[var(--cc-ink-muted)]">
                      Members can check in via GPS (50–100 m) or the indoor &ldquo;I&apos;m here&rdquo; button in{" "}
                      <Link href={`/app/circles/${circle.id}/member`} className="underline text-[var(--cc-green)]">
                        Member Dashboard
                      </Link>
                      .
                    </p>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-[var(--cc-success)] inline-flex items-center gap-1.5">
                    <Icon icon={CheckCircle2} size={15} />
                    Order placed! Current status: {circle.status}
                  </p>
                )}
              </Card>

              {/* Step 2: Bill Upload + Stub OCR Verification + Order Received */}
              <Card className="p-5 space-y-4">
                <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                  2. Final Bill Check &amp; Order Received
                </h2>

                {circle.status === "ORDERED" ? (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="bill-upload" className="block text-xs font-semibold uppercase tracking-wide text-[var(--cc-ink-muted)]">
                        Upload {circle.platformLabel} order screenshot
                      </label>
                      <input
                        id="bill-upload"
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="mt-2 block w-full text-xs text-[var(--cc-ink-muted)] file:mr-3 file:min-h-11 file:rounded-[var(--cc-radius-md)] file:border file:border-[var(--cc-border-strong)] file:bg-[var(--cc-bg)] file:px-3 file:text-xs file:font-semibold file:text-[var(--cc-ink)]"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--cc-ink-muted)]">No screenshot handy?</span>
                      <button
                        type="button"
                        onClick={() => setBillPreview(SAMPLE_MOCK_BILL_SVG)}
                        className="underline font-semibold text-[var(--cc-green)] cursor-pointer py-1"
                      >
                        Attach sample {circle.platformLabel} bill
                      </button>
                    </div>

                    {billPreview ? (
                      <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-bg)] p-2">
                        <img
                          src={billPreview}
                          alt="Uploaded order bill preview"
                          className="max-h-36 w-full object-contain rounded"
                        />
                      </div>
                    ) : null}

                    <Button
                      variant="amber"
                      size="lg"
                      fullWidth
                      disabled={!isHost || submittingDelivery}
                      onClick={handleMarkReceived}
                    >
                      <Icon icon={Upload} size={18} />
                      <span>{submittingDelivery ? "Running bill check..." : "Order received & run bill check"}</span>
                    </Button>
                  </div>
                ) : circle.billCheck ? (
                  <div className="space-y-3">
                    <div className="rounded-[var(--cc-radius-md)] border border-[#c3decb] bg-[var(--cc-surface-mint)] p-3 text-xs space-y-1">
                      <p className="font-semibold text-[var(--cc-green)] inline-flex items-center gap-1.5">
                        <Icon icon={FileCheck2} size={15} />
                        Bill Check Result ({Math.round(circle.billCheck.confidenceScore * 100)}% match)
                      </p>
                      <p className="text-[var(--cc-ink-muted)]">{circle.billCheck.stubNotice}</p>
                    </div>

                    <ul className="divide-y divide-[var(--cc-border)] text-xs">
                      {circle.billCheck.lines.map((line) => (
                        <li key={line.itemName} className="py-2 flex items-center justify-between gap-2">
                          <span>{line.expectedQty}x {line.itemName}</span>
                          <span className="font-semibold tabular-nums text-[var(--cc-success)]">
                            {formatRupees(line.detectedPaise)} · {line.matchStatus}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--cc-ink-muted)]">
                    Available once you tap &ldquo;Place order&rdquo;. After delivery, upload the final bill screenshot to start the 2-hour handover confirmation window.
                  </p>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

