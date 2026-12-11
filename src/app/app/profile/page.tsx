"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Award, CheckCircle2, Download, ShieldCheck, Trash2 } from "lucide-react";
import { AppShell, type AppUserSummary } from "@/components/app/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastRegion";
import { BRAND_CONFIG } from "@/config/brand";

export default function ProfilePage() {
  const router = useRouter();
  const { notify } = useToast();
  const [user, setUser] = useState<
    (AppUserSummary & { reliablePayerBadge?: boolean; onTimePickupBadge?: boolean }) | null
  >(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    const res = await fetch("/api/auth", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setUser(data.user);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleWomenSafety = async () => {
    if (!user) return;
    const next = !user.womenSafetyOnly;
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_safety", womenSafetyOnly: next }),
    });
    if (res.ok) {
      notify(`Women-safety mode ${next ? "enabled" : "disabled"}.`, "success");
      loadProfile();
    }
  };

  const exportMyData = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), user }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cartcircle-dpdp-export-${user?.firstName ?? "profile"}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Downloaded DPDP personal data export.", "success");
  };

  const deleteAccount = async () => {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_account" }),
    });
    if (res.ok) {
      notify("Your profile and phone hash have been erased per DPDP Act 2023.", "info");
      setDeleteModalOpen(false);
      router.push("/app/onboarding");
    }
  };

  return (
    <AppShell onUserChanged={loadProfile}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            First-Name-Only Identity &amp; DPDP Controls
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
            {user ? `${user.firstName}'s Profile` : "Neighbour Profile"}
          </h1>
        </div>

        {user ? (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Card surface="green" className="p-5 space-y-1">
                <p className="text-xs text-[#EAF5EE]/80">Trust Score</p>
                <p className="font-display text-3xl font-semibold tabular-nums text-[var(--cc-amber)]">
                  {user.trustScore} / 100
                </p>
                <p className="text-xs text-[#EAF5EE]/80 tabular-nums">
                  Strikes: {user.strikes}
                </p>
              </Card>

              <Card surface="mint" className="p-5 space-y-1">
                <p className="text-xs text-[var(--cc-green)]">Saved this month (est.)</p>
                <p className="font-display text-3xl font-semibold tabular-nums text-[var(--cc-ink)]">
                  Rs 340
                </p>
                <p className="text-xs text-[var(--cc-ink-muted)]">Across pooled {user.locality} runs</p>
              </Card>

              <Card className="p-5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--cc-ink-muted)]">
                  Verified Badges
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {user.reliablePayerBadge ? (
                    <Badge tone="mint">
                      <Icon icon={CheckCircle2} size={12} />
                      Reliable Payer
                    </Badge>
                  ) : null}
                  {user.onTimePickupBadge ? (
                    <Badge tone="amber">
                      <Icon icon={Award} size={12} />
                      On-Time Pickup
                    </Badge>
                  ) : null}
                </div>
              </Card>
            </div>

            <Card className="p-5 space-y-4">
              <h2 className="text-lg font-semibold text-[var(--cc-ink)]">Safety Preferences</h2>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-sm text-[var(--cc-ink)] inline-flex items-center gap-1.5">
                    <Icon icon={ShieldCheck} size={16} className="text-[var(--cc-green)]" />
                    Women-safety mode (society gates &amp; daytime pickup)
                  </p>
                  <p className="text-xs text-[var(--cc-ink-muted)]">
                    Snap fair pickup points strictly to guarded society or campus gates.
                  </p>
                </div>
                <Button variant={user.womenSafetyOnly ? "primary" : "outline"} size="sm" onClick={toggleWomenSafety}>
                  {user.womenSafetyOnly ? "Enabled" : "Enable"}
                </Button>
              </div>
            </Card>

            <Card className="p-5 space-y-4">
              <h2 className="text-lg font-semibold text-[var(--cc-ink)]">
                DPDP Act 2023 Data Rights
              </h2>
              <p className="text-xs text-[var(--cc-ink-muted)] leading-relaxed">
                {BRAND_CONFIG.dpdpNotice}
              </p>
              <div className="flex flex-wrap gap-3">
                <Button variant="outline" size="sm" onClick={exportMyData}>
                  <Icon icon={Download} size={15} />
                  <span>Export my profile JSON</span>
                </Button>
                <Button variant="danger" size="sm" onClick={() => setDeleteModalOpen(true)}>
                  <Icon icon={Trash2} size={15} />
                  <span>Delete my data</span>
                </Button>
              </div>
            </Card>

            <Modal
              open={deleteModalOpen}
              onClose={() => setDeleteModalOpen(false)}
              title="Erase personal data under DPDP Act 2023?"
              description="This permanently removes your phone hash and first name from active circles."
            >
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setDeleteModalOpen(false)}>
                  Keep account
                </Button>
                <Button variant="danger" onClick={deleteAccount}>
                  Confirm data deletion
                </Button>
              </div>
            </Modal>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

