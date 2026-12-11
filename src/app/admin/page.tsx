"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastRegion";

export default function AdminOpsPage() {
  const { notify } = useToast();
  const [circles, setCircles] = useState<
    Array<{ id: string; title: string; locality: string; platform: string; status: string; host_name: string }>
  >([]);
  const [disputes, setDisputes] = useState<
    Array<{ id: string; circle_title: string; raised_by_name: string; reason: string; status: string }>
  >([]);
  const [reports, setReports] = useState<
    Array<{ id: string; kind: string; reporter_name: string; target_name: string | null; reason: string }>
  >([]);
  const [flaggedUsers, setFlaggedUsers] = useState<
    Array<{ id: string; first_name: string; locality: string; trust_score: number; strikes: number }>
  >([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [safetyRes, dispRes] = await Promise.all([
        fetch("/api/safety", { cache: "no-store" }),
        fetch("/api/disputes", { cache: "no-store" }),
      ]);
      if (safetyRes.ok) {
        const s = await safetyRes.json();
        setCircles(s.circles ?? []);
        setReports(s.reports ?? []);
        setFlaggedUsers(s.flaggedUsers ?? []);
      }
      if (dispRes.ok) {
        const d = await dispRes.json();
        setDisputes(d.disputes ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleResolve = async (disputeId: string, resolution: "resolved_refund" | "dismissed") => {
    const res = await fetch("/api/disputes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "resolve",
        disputeId,
        resolution,
        resolutionNote:
          resolution === "resolved_refund"
            ? "Verified photo/bill discrepancy; item unlocked to member."
            : "Verified complete bag handover against bill.",
      }),
    });
    if (res.ok) {
      notify(`Dispute marked ${resolution.replaceAll("_", " ")}.`, "success");
      loadAll();
    }
  };

  return (
    <AppShell onUserChanged={loadAll}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            Indore Operations &amp; Trust Desk
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
            Admin Ops Queue
          </h1>
        </div>

        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            {/* Disputes Queue */}
            <Card className="lg:col-span-6 p-5 space-y-4">
              <h2 className="text-xl font-semibold text-[var(--cc-ink)]">
                Disputes Queue ({disputes.filter((d) => d.status === "open").length} open)
              </h2>
              {disputes.length === 0 ? (
                <p className="text-sm text-[var(--cc-ink-muted)]">Queue clear.</p>
              ) : (
                <ul className="space-y-3">
                  {disputes.map((d) => (
                    <li key={d.id} className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-bg)] p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-[var(--cc-ink)]">{d.circle_title}</span>
                        <Badge tone={d.status === "open" ? "danger" : "mint"}>{d.status}</Badge>
                      </div>
                      <p className="text-sm text-[var(--cc-ink)]">{d.reason}</p>
                      <p className="text-xs text-[var(--cc-ink-muted)]">Raised by {d.raised_by_name}</p>
                      {d.status === "open" ? (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button size="sm" variant="primary" onClick={() => handleResolve(d.id, "resolved_refund")}>
                            Refund item
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => handleResolve(d.id, "dismissed")}>
                            Dismiss
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Active Circles + Fraud / Strike Flags */}
            <div className="lg:col-span-6 space-y-6">
              <Card className="p-5 space-y-3">
                <h2 className="text-xl font-semibold text-[var(--cc-ink)]">
                  Circles Monitor ({circles.length})
                </h2>
                <ul className="divide-y divide-[var(--cc-border)] text-sm">
                  {circles.map((c) => (
                    <li key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <Link href={`/app/circles/${c.id}`} className="font-semibold text-[var(--cc-green)] underline">
                          {c.title}
                        </Link>
                        <p className="text-xs text-[var(--cc-ink-muted)]">
                          {c.locality} · {c.platform} · Host {c.host_name}
                        </p>
                      </div>
                      <Badge tone="neutral">{c.status}</Badge>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-xl font-semibold text-[var(--cc-ink)] inline-flex items-center gap-2">
                  <Icon icon={ShieldAlert} size={18} className="text-[var(--cc-danger)]" />
                  Strike &amp; Fraud Flags
                </h2>
                <ul className="space-y-2 text-sm">
                  {flaggedUsers.map((u) => (
                    <li key={u.id} className="flex items-center justify-between rounded-[var(--cc-radius-md)] bg-[var(--cc-bg)] px-3 py-2 border border-[var(--cc-border)]">
                      <span>
                        <strong>{u.first_name}</strong> ({u.locality})
                      </span>
                      <span className="text-xs tabular-nums text-[var(--cc-warning)] font-semibold">
                        Strikes: {u.strikes} · Trust {u.trust_score}
                      </span>
                    </li>
                  ))}
                </ul>

                {reports.length > 0 ? (
                  <div className="pt-2 border-t border-[var(--cc-border)] space-y-2">
                    <p className="text-xs font-semibold uppercase text-[var(--cc-ink-muted)]">
                      Recent SOS / Safety Reports
                    </p>
                    {reports.map((r) => (
                      <div key={r.id} className="text-xs rounded bg-[var(--cc-danger-bg)] p-2.5 text-[var(--cc-danger)]">
                        <strong>[{r.kind.toUpperCase()}]</strong> {r.reporter_name}: {r.reason}
                      </div>
                    ))}
                  </div>
                ) : null}
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

