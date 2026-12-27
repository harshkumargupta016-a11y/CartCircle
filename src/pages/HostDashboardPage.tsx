import { useState, type ChangeEvent } from "react";
import { useParams } from "react-router-dom";
import {
  Award,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileCheck2,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  ShoppingBag,
  Unlock,
  Upload,
  XCircle,
} from "lucide-react";
import { BRAND_CONFIG, formatRupees } from "@shared/brand";
import { INDORE_PUBLIC_LANDMARKS } from "@shared/pickup-point";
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

const SAMPLE_MOCK_BILL_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220"><rect width="100%" height="100%" fill="#FAF8F3"/><text x="20" y="40" font-family="sans-serif" font-size="16" font-weight="bold" fill="#0B3D2E">SANDBOX QUICK-COMMERCE INVOICE</text><text x="20" y="75" font-family="sans-serif" font-size="13" fill="#12211B">Delivery Fee: Rs 0 (Threshold Met)</text><text x="20" y="105" font-family="sans-serif" font-size="13" fill="#12211B">Pooled Items Verified (Mock Bill)</text></svg>'
  );

export default function HostDashboardPage() {
  const { id = "" } = useParams<{ id: string }>();
  const { circle, activeUserId, loading, error, refresh } = useCircleRoom(id);
  const { notify } = useToast();

  const [copied, setCopied] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [billPreview, setBillPreview] = useState<string>("");
  const [submittingDelivery, setSubmittingDelivery] = useState(false);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>("");
  const [savingLandmark, setSavingLandmark] = useState(false);
  const [locking, setLocking] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [cancellingCircle, setCancellingCircle] = useState(false);
  const [retryingEmails, setRetryingEmails] = useState(false);
  const [deliveryLocation, setDeliveryLocation] = useState("");

  const effectiveDeliveryLocation =
    deliveryLocation || circle?.deliveryLocation || circle?.pickupLandmark || "";

  const handleLockCart = async () => {
    setLocking(true);
    try {
      const res = await fetch(`/api/circles/${id}/lock`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not lock cart", "error");
        return;
      }
      notify("Cart locked! Members can no longer edit items. Copy the list and open the store app.", "success");
      await refresh();
    } finally {
      setLocking(false);
    }
  };

  const handleUnlockCart = async () => {
    setUnlocking(true);
    try {
      const res = await fetch(`/api/circles/${id}/unlock`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not unlock cart", "error");
        return;
      }
      notify("Cart unlocked! Circle is back to READY.", "info");
      await refresh();
    } finally {
      setUnlocking(false);
    }
  };

  const handleCancelCircle = async () => {
    setCancellingCircle(true);
    try {
      const res = await fetch(`/api/circles/${id}/cancel-circle`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not cancel circle", "error");
        return;
      }
      notify("Circle cancelled and all members refunded.", "info");
      await refresh();
    } finally {
      setCancellingCircle(false);
    }
  };

  const handleRetryEmails = async () => {
    setRetryingEmails(true);
    try {
      const res = await fetch(`/api/circles/${id}/retry-emails`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not retry emails", "error");
        return;
      }
      notify("Retried failed order emails. Check statuses below.", "info");
      await refresh();
    } finally {
      setRetryingEmails(false);
    }
  };

  const availableLandmarks = circle
    ? INDORE_PUBLIC_LANDMARKS.filter((lm) =>
        circle.womenSafetyOnly ? lm.kind === "society_gate" || lm.kind === "campus_gate" : true
      )
    : INDORE_PUBLIC_LANDMARKS;

  const activeLandmarkId =
    selectedLandmarkId ||
    availableLandmarks.find((lm) => lm.name === circle?.pickupLandmark)?.id ||
    circle?.pickupAnalysis?.suggestedLandmark.id ||
    availableLandmarks[0]?.id ||
    "";

  const handleUpdateLandmark = async () => {
    if (!activeLandmarkId) return;
    setSavingLandmark(true);
    try {
      const res = await fetch(`/api/circles/${id}/pickup`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ landmarkId: activeLandmarkId }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not update pickup landmark", "error");
        return;
      }
      notify("Pickup landmark updated for all circle members.", "success");
      await refresh();
    } finally {
      setSavingLandmark(false);
    }
  };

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
    const loc = effectiveDeliveryLocation.trim();
    if (!loc) {
      notify("Please enter the delivery location before marking the order as placed.", "error");
      return;
    }
    setPlacing(true);
    try {
      const res = await fetch(`/api/circles/${id}/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryLocation: loc }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Cannot place order yet", "error");
        return;
      }
      const failedCount = (data.circle?.orderEmailLogs ?? []).filter(
        (l: { status: string }) => l.status === "failed"
      ).length;
      notify(
        failedCount > 0
          ? `Order placed! ${failedCount} member email(s) failed — retry below.`
          : "Order placed! Every member has been emailed with the delivery location and their items.",
        failedCount > 0 ? "info" : "success"
      );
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
        data.circle?.billCheck?.passed
          ? `Bill verified (${Math.round((data.circle.billCheck.confidenceScore ?? 0) * 100)}% match)! Handover confirmation window started.`
          : "Bill uploaded — review the check results below. Members now have 2 hours to confirm handover.",
        data.circle?.billCheck?.passed ? "success" : "info"
      );
      await refresh();
    } finally {
      setSubmittingDelivery(false);
    }
  };

  const isHost = Boolean(circle && activeUserId === circle.hostId);
  const readyPct = circle ? Math.round(circle.readyCheck.ratio * 100) : 0;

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
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopyChecklist}>
                    <Icon icon={copied ? Check : ClipboardCopy} size={15} />
                    <span>{copied ? "Copied list" : "Copy list"}</span>
                  </Button>
                  <a
                    href={BRAND_CONFIG.platforms[circle.platform].websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-surface-mint)] px-3 text-xs font-semibold text-[var(--cc-green)] hover:bg-[#dceee2]"
                  >
                    <span>Open {circle.platformLabel}</span>
                    <Icon icon={ExternalLink} size={13} />
                  </a>
                </div>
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
                              {row.productUrl ? (
                                <>
                                  {" · "}
                                  <a
                                    href={row.productUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="underline text-[var(--cc-green)]"
                                  >
                                    Open link
                                  </a>
                                </>
                              ) : null}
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

            <div className="lg:col-span-5 space-y-6">
              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Icon icon={MapPin} size={18} className="text-[var(--cc-green)]" />
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                    Fair Pickup Landmark
                  </h2>
                </div>
                <p className="text-xs text-[var(--cc-ink-muted)]">
                  Current spot: <strong className="text-[var(--cc-ink)]">{circle.pickupLandmark}</strong>
                  {circle.pickupAnalysis ? (
                    <>
                      {" "}
                      (farthest walk: <strong className="tabular-nums">{circle.pickupAnalysis.maxWalkingDistanceMeters} m</strong>)
                    </>
                  ) : null}
                </p>
                {circle.pickupAnalysis &&
                circle.pickupAnalysis.suggestedLandmark.name !== circle.pickupLandmark ? (
                  <p className="text-[11px] text-[var(--cc-green)]">
                    Suggested shortest max-walk spot: <strong>{circle.pickupAnalysis.suggestedLandmark.name}</strong>
                  </p>
                ) : null}
                <div className="space-y-2 pt-1">
                  <label htmlFor="pickup-landmark-select" className="block text-xs font-semibold uppercase tracking-wide text-[var(--cc-ink-muted)]">
                    Change to a public landmark
                  </label>
                  <select
                    id="pickup-landmark-select"
                    value={activeLandmarkId}
                    disabled={!isHost || circle.status === "CLOSED" || circle.status === "REFUNDED"}
                    onChange={(e) => setSelectedLandmarkId(e.target.value)}
                    className="w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-xs text-[var(--cc-ink)]"
                  >
                    {availableLandmarks.map((lm) => (
                      <option key={lm.id} value={lm.id}>
                        {lm.name} ({lm.locality})
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    size="sm"
                    fullWidth
                    disabled={
                      !isHost ||
                      savingLandmark ||
                      circle.status === "CLOSED" ||
                      circle.status === "REFUNDED"
                    }
                    onClick={() => void handleUpdateLandmark()}
                  >
                    {savingLandmark ? "Updating landmark..." : "Update pickup landmark"}
                  </Button>
                </div>
              </Card>

              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                    1. Who Has Arrived
                  </h2>
                  <Badge tone={circle.readyCheck.checkedInCount > 0 ? "mint" : "neutral"}>
                    {readyPct}% arrived
                  </Badge>
                </div>

                <p className="text-sm text-[var(--cc-ink-muted)] tabular-nums">
                  {circle.readyCheck.checkedInCount} of {circle.readyCheck.totalMembers} neighbours arrived near{" "}
                  <strong>{circle.pickupLandmark}</strong>. Arrival check-in is informational and does not block ordering.
                </p>

                <div
                  role="progressbar"
                  aria-label="Member arrival tracker"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={readyPct}
                  className="h-3 w-full rounded-full bg-[var(--cc-surface-warm)] overflow-hidden border border-[var(--cc-border)]"
                >
                  <div
                    className={`h-full cc-progress-fill ${
                      circle.readyCheck.checkedInCount >= circle.readyCheck.totalMembers && circle.readyCheck.totalMembers > 0
                        ? "bg-[var(--cc-success)]"
                        : "bg-[var(--cc-amber)]"
                    }`}
                    style={{ width: `${readyPct}%` }}
                  />
                </div>

                {circle.status === "OPEN" || circle.status === "READY_CHECK" ? (
                  <div className="space-y-2.5 pt-1">
                    <Button
                      variant="primary"
                      size="lg"
                      fullWidth
                      disabled={!isHost || circle.status !== "READY_CHECK" || locking}
                      onClick={() => void handleLockCart()}
                    >
                      <Icon icon={Lock} size={18} />
                      <span>
                        {locking
                          ? "Locking cart..."
                          : circle.status !== "READY_CHECK"
                            ? "Reach threshold first"
                            : "Lock cart and buy"}
                      </span>
                    </Button>
                    {isHost ? (
                      <Button
                        variant="outline"
                        size="sm"
                        fullWidth
                        disabled={cancellingCircle}
                        onClick={() => void handleCancelCircle()}
                      >
                        <Icon icon={XCircle} size={15} className="text-[var(--cc-danger)]" />
                        <span>{cancellingCircle ? "Cancelling..." : "Cancel circle & refund members"}</span>
                      </Button>
                    ) : null}
                    <p className="text-xs text-[var(--cc-ink-muted)]">
                      CartCircle has no store cart integration—lock the cart, copy the checklist, and open {circle.platformLabel} manually.
                    </p>
                  </div>
                ) : circle.status === "LOCKED" ? (
                  <div className="space-y-3 pt-1">
                    <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-amber)] bg-[var(--cc-surface-warm)] px-3 py-2 text-xs text-[var(--cc-amber-ink)] font-medium">
                      Cart is LOCKED. Members cannot add or remove items while you buy on {circle.platformLabel}.
                    </div>
                    <div>
                      <label htmlFor="delivery-location" className="block text-xs font-semibold uppercase tracking-wide text-[var(--cc-ink-muted)]">
                        Delivery location
                      </label>
                      <input
                        id="delivery-location"
                        type="text"
                        required
                        value={effectiveDeliveryLocation}
                        onChange={(e) => setDeliveryLocation(e.target.value)}
                        placeholder="e.g. Scheme 54 Gate No. 1, Vijay Nagar"
                        className="mt-1 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm text-[var(--cc-ink)]"
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="lg"
                      fullWidth
                      disabled={!isHost || placing}
                      onClick={() => void handlePlaceOrder()}
                    >
                      <Icon icon={ShoppingBag} size={18} />
                      <span>{placing ? "Placing order & emailing..." : "I have placed the order"}</span>
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!isHost || unlocking}
                        onClick={() => void handleUnlockCart()}
                      >
                        <Icon icon={Unlock} size={14} />
                        <span>{unlocking ? "Unlocking..." : "Unlock cart"}</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!isHost || cancellingCircle}
                        onClick={() => void handleCancelCircle()}
                      >
                        <Icon icon={XCircle} size={14} className="text-[var(--cc-danger)]" />
                        <span>{cancellingCircle ? "Cancelling..." : "Cancel circle"}</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-medium text-[var(--cc-success)] inline-flex items-center gap-1.5">
                      <Icon icon={CheckCircle2} size={15} />
                      Order placed! Current status: {circle.status}
                    </p>
                    {circle.deliveryLocation ? (
                      <p className="text-xs text-[var(--cc-ink-muted)]">
                        Delivery location: <strong className="text-[var(--cc-ink)]">{circle.deliveryLocation}</strong>
                      </p>
                    ) : null}
                    {isHost && circle.orderEmailLogs && circle.orderEmailLogs.length > 0 ? (
                      <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-bg)] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--cc-ink)] inline-flex items-center gap-1.5">
                            <Icon icon={Mail} size={14} />
                            Member order emails
                          </span>
                          {circle.orderEmailLogs.some((l) => l.status === "failed") ? (
                            <button
                              type="button"
                              disabled={retryingEmails}
                              onClick={() => void handleRetryEmails()}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cc-green)] underline disabled:opacity-60 cursor-pointer"
                            >
                              <Icon icon={RefreshCw} size={12} />
                              {retryingEmails ? "Retrying..." : "Retry failed"}
                            </button>
                          ) : null}
                        </div>
                        <ul className="space-y-1 text-xs">
                          {circle.orderEmailLogs.map((log) => (
                            <li key={log.id} className="flex items-start justify-between gap-2">
                              <span className="text-[var(--cc-ink-muted)]">
                                {log.firstName} ({log.email})
                                {log.errorMessage ? (
                                  <span className="block text-[11px] text-[#8f1f18]">
                                    {log.errorMessage}
                                  </span>
                                ) : null}
                              </span>
                              <Badge tone={log.status === "sent" ? "mint" : "danger"}>
                                {log.status}
                              </Badge>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                )}
              </Card>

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
                    <div
                      className={`rounded-[var(--cc-radius-md)] border p-3 text-xs space-y-1 ${
                        circle.billCheck.passed
                          ? "border-[#c3decb] bg-[var(--cc-surface-mint)]"
                          : "border-[#e7b5b1] bg-[#fdf2f1]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p
                          className={`font-semibold inline-flex items-center gap-1.5 ${
                            circle.billCheck.passed ? "text-[var(--cc-green)]" : "text-[#8f1f18]"
                          }`}
                        >
                          <Icon icon={FileCheck2} size={15} />
                          Bill Check ({Math.round(circle.billCheck.confidenceScore * 100)}% match)
                        </p>
                        <Badge tone={circle.billCheck.passed ? "mint" : "danger"}>
                          {circle.billCheck.passed ? "Passed" : "Needs review"}
                        </Badge>
                      </div>
                      <p className="text-[var(--cc-ink-muted)]">{circle.billCheck.stubNotice}</p>
                      <p className="text-[11px] text-[var(--cc-ink-subtle)] tabular-nums">
                        Checked by {circle.billCheck.providerName} · Bill{" "}
                        {formatRupees(circle.billCheck.billTotalPaise)} vs Expected{" "}
                        {formatRupees(circle.billCheck.expectedTotalPaise)}
                      </p>
                    </div>

                    <ul className="divide-y divide-[var(--cc-border)] text-xs">
                      {circle.billCheck.lines.map((line) => (
                        <li key={line.itemName} className="py-2 flex items-center justify-between gap-2">
                          <span>{line.expectedQty}x {line.itemName}</span>
                          <span
                            className={`font-semibold tabular-nums ${
                              line.matchStatus === "missing"
                                ? "text-[var(--cc-danger)]"
                                : line.matchStatus === "minor_variance"
                                  ? "text-[var(--cc-amber-ink)]"
                                  : "text-[var(--cc-success)]"
                            }`}
                          >
                            {formatRupees(line.detectedPaise)} · {line.matchStatus.replace("_", " ")}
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
