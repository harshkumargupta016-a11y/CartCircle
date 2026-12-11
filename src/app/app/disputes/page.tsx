"use client";

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastRegion";

interface DisputeRow {
  id: string;
  circle_id: string;
  circle_title: string;
  item_name: string | null;
  raised_by_name: string;
  reason: string;
  photo_data_url: string | null;
  status: string;
  resolution_note: string | null;
  created_at: string;
}

export default function DisputesPage() {
  const { notify } = useToast();
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [circles, setCircles] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [items, setItems] = useState<Array<{ id: string; circle_id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [circleId, setCircleId] = useState("");
  const [basketItemId, setBasketItemId] = useState("");
  const [reason, setReason] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/disputes", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setDisputes(data.disputes ?? []);
        const cList = data.myConfirmingCircles ?? [];
        setCircles(cList);
        setItems(data.myItems ?? []);
        if (cList.length > 0 && !circleId) {
          setCircleId(cList[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [circleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPhotoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!circleId) {
      notify("Select an active delivered/confirming circle.", "error");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/disputes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "raise",
          circleId,
          basketItemId: basketItemId || null,
          reason,
          photoDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Failed to open dispute", "error");
        return;
      }
      notify("Item dispute opened! Auto-release timer is paused until resolved.", "success");
      setReason("");
      setPhotoDataUrl(null);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  };

  const circleItems = items.filter((i) => i.circle_id === circleId);

  return (
    <AppShell onUserChanged={loadData}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            2-Hour Handover Protection
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
            Item-Level Disputes
          </h1>
          <p className="mt-1 text-sm text-[var(--cc-ink-muted)]">
            Opening a dispute pauses the 2-hour auto-confirm release for that circle until Ops resolves it.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <Card className="lg:col-span-5 p-5 space-y-4">
            <h2 className="text-lg font-semibold text-[var(--cc-ink)]">Raise an item dispute</h2>
            {circles.length === 0 ? (
              <p className="text-sm text-[var(--cc-ink-muted)]">
                You have no circles currently in ORDERED, DELIVERED, or CONFIRMING state. Switch to <strong>Rohan</strong> (Bhawarkuan circle) or <strong>Priya</strong> (Palasia circle) to test raising a dispute.
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="disp-circle" className="block text-sm font-medium text-[var(--cc-ink)]">
                    Circle
                  </label>
                  <select
                    id="disp-circle"
                    value={circleId}
                    onChange={(e) => {
                      setCircleId(e.target.value);
                      setBasketItemId("");
                    }}
                    className="mt-1.5 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
                  >
                    {circles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.status})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="disp-item" className="block text-sm font-medium text-[var(--cc-ink)]">
                    Affected item (optional)
                  </label>
                  <select
                    id="disp-item"
                    value={basketItemId}
                    onChange={(e) => setBasketItemId(e.target.value)}
                    className="mt-1.5 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
                  >
                    <option value="">Whole handover / multiple items</option>
                    {circleItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="disp-reason" className="block text-sm font-medium text-[var(--cc-ink)]">
                    What went wrong?
                  </label>
                  <textarea
                    id="disp-reason"
                    rows={3}
                    required
                    minLength={5}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="E.g. Dairy packet was damaged or missing from bag..."
                    className="mt-1.5 w-full rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] p-3 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="disp-photo" className="block text-sm font-medium text-[var(--cc-ink)]">
                    Photo evidence (optional)
                  </label>
                  <input
                    id="disp-photo"
                    type="file"
                    accept="image/*"
                    onChange={handlePhoto}
                    className="mt-1.5 block w-full text-xs text-[var(--cc-ink-muted)]"
                  />
                </div>

                <Button type="submit" variant="danger" size="lg" fullWidth disabled={submitting}>
                  <Icon icon={AlertTriangle} size={16} />
                  <span>{submitting ? "Submitting..." : "Submit dispute & pause release"}</span>
                </Button>
              </form>
            )}
          </Card>

          <Card className="lg:col-span-7 p-5 space-y-4">
            <h2 className="text-lg font-semibold text-[var(--cc-ink)]">Disputes Log</h2>
            {loading ? (
              <Skeleton className="h-40 w-full" />
            ) : disputes.length === 0 ? (
              <p className="text-sm text-[var(--cc-ink-muted)]">No disputes raised yet.</p>
            ) : (
              <ul className="space-y-3">
                {disputes.map((d) => (
                  <li
                    key={d.id}
                    className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-bg)] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[var(--cc-ink)]">
                        {d.circle_title} {d.item_name ? `· ${d.item_name}` : ""}
                      </span>
                      <Badge tone={d.status === "open" ? "danger" : "mint"}>
                        {d.status === "open" ? "Open (payout paused)" : d.status.replaceAll("_", " ")}
                      </Badge>
                    </div>
                    <p className="text-sm text-[var(--cc-ink)]">{d.reason}</p>
                    <p className="text-xs text-[var(--cc-ink-muted)]">
                      Raised by {d.raised_by_name}
                      {d.resolution_note ? ` · Ops note: ${d.resolution_note}` : ""}
                    </p>
                    {d.photo_data_url ? (
                      <img
                        src={d.photo_data_url}
                        alt="Dispute evidence"
                        className="h-24 rounded border border-[var(--cc-border)] object-cover"
                      />
                    ) : null}
                    {d.status !== "open" ? (
                      <p className="text-xs text-[var(--cc-success)] inline-flex items-center gap-1">
                        <Icon icon={CheckCircle2} size={13} />
                        Resolved by Indore Ops
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

