import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  MapPin,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BRAND_CONFIG } from "@shared/brand";
import type { DiscoverCircle } from "@shared/types";
import { AppShell } from "@/components/app/AppShell";
import { LeafletDiscoverMap } from "@/components/app/LeafletDiscoverMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { Icon } from "@/components/ui/Icon";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { CircleCardSkeleton } from "@/components/ui/Skeleton";

const LOCALITY_HUBS = [
  { label: "Vijay Nagar (Scheme 54)", lat: 22.7532, lng: 75.8937 },
  { label: "DAVV Campus Hostels", lat: 22.6889, lng: 75.8758 },
  { label: "Palasia (Saket Nagar)", lat: 22.7248, lng: 75.8879 },
  { label: "Bhawarkuan Square", lat: 22.6924, lng: 75.8676 },
  { label: "All Indore (Wide view)", lat: 22.72, lng: 75.88 },
];

export default function DiscoverPage() {
  const navigate = useNavigate();
  const [hubIdx, setHubIdx] = useState(0);
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number; locality: string } | null>(null);
  const [radiusMeters, setRadiusMeters] = useState<number>(500);
  const [womenOnly, setWomenOnly] = useState(false);
  const [circles, setCircles] = useState<DiscoverCircle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth", { cache: "no-store" })
      .then(async (res) => {
        if (cancelled || !res.ok) return;
        const data = await res.json();
        if (cancelled || !data.user) return;
        setMyLocation({
          lat: Number(data.user.lat),
          lng: Number(data.user.lng),
          locality: data.user.locality,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const hubs = myLocation
    ? [{ label: `My location (${myLocation.locality})`, lat: myLocation.lat, lng: myLocation.lng }, ...LOCALITY_HUBS]
    : LOCALITY_HUBS;
  const safeHubIdx = hubIdx < hubs.length ? hubIdx : 0;
  const hub = hubs[safeHubIdx];
  const isWideView = hub.label.startsWith("All Indore");
  const effectiveRadius = isWideView ? 10000 : radiusMeters;

  const fetchCircles = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        lat: String(hub.lat),
        lng: String(hub.lng),
        radius: String(effectiveRadius),
        womenOnly: String(womenOnly),
      });
      const res = await fetch(`/api/circles?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Unable to load nearby circles.");
      const data = await res.json();
      setCircles(data.circles ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setLoading(false);
    }
  }, [hub.lat, hub.lng, effectiveRadius, womenOnly]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const qs = new URLSearchParams({
          lat: String(hub.lat),
          lng: String(hub.lng),
          radius: String(effectiveRadius),
          womenOnly: String(womenOnly),
        });
        const res = await fetch(`/api/circles?${qs.toString()}`, { cache: "no-store" });
        if (cancelled) return;
        if (!res.ok) throw new Error("Unable to load nearby circles.");
        const data = await res.json();
        setCircles(data.circles ?? []);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Network error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void run();

    const intervalId = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        void run();
      }
    }, BRAND_CONFIG.pollIntervalMs);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [hub.lat, hub.lng, effectiveRadius, womenOnly]);

  return (
    <AppShell onUserChanged={fetchCircles}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
              Hyperlocal Discovery · {BRAND_CONFIG.city}
            </p>
            <h1 className="text-3xl font-semibold text-[var(--cc-ink)] mt-1">
              Live circles around you
            </h1>
          </div>
          <Link
            to="/app/start"
            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-amber)] px-4 text-sm font-semibold text-[#12211B] hover:bg-[#e59617]"
          >
            <Icon icon={PlusCircle} size={18} />
            Start a new circle
          </Link>
        </div>

        <Card className="p-4 sm:p-5">
          <div className="grid gap-4 md:grid-cols-12 items-end">
            <div className="md:col-span-4">
              <label htmlFor="locality-hub" className="block text-xs font-semibold uppercase tracking-wide text-[var(--cc-ink-muted)] mb-1.5">
                Indore Neighbourhood
              </label>
              <select
                id="locality-hub"
                value={safeHubIdx}
                onChange={(e) => setHubIdx(Number(e.target.value))}
                className="w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm text-[var(--cc-ink)]"
              >
                {hubs.map((h, i) => (
                  <option key={h.label} value={i}>
                    {h.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[var(--cc-ink-muted)] mb-1.5">
                <label htmlFor="radius-slider">Radius Filter</label>
                <span className="tabular-nums text-[var(--cc-green)]">
                  {isWideView ? "City-wide" : `${radiusMeters} m`}
                </span>
              </div>
              <input
                id="radius-slider"
                type="range"
                min={BRAND_CONFIG.minRadiusMeters}
                max={BRAND_CONFIG.maxRadiusMeters}
                step={50}
                disabled={isWideView}
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="w-full accent-[var(--cc-green)] h-11 cursor-pointer"
              />
            </div>

            <div className="md:col-span-4 flex items-center justify-between gap-3">
              <label className="inline-flex min-h-11 items-center gap-2 text-sm text-[var(--cc-ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={womenOnly}
                  onChange={(e) => setWomenOnly(e.target.checked)}
                  className="h-5 w-5 accent-[var(--cc-green)]"
                />
                <span className="inline-flex items-center gap-1 font-medium">
                  <Icon icon={ShieldCheck} size={16} className="text-[var(--cc-green)]" />
                  Women-safety gates only
                </span>
              </label>

              <button
                type="button"
                onClick={fetchCircles}
                aria-label="Refresh circles"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] hover:bg-[var(--cc-surface-mint)] cursor-pointer"
              >
                <Icon icon={RefreshCw} size={16} />
              </button>
            </div>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5">
            <LeafletDiscoverMap
              center={{ lat: hub.lat, lng: hub.lng }}
              radiusMeters={isWideView ? 500 : radiusMeters}
              circles={circles}
              onSelectCircle={(circleId) => navigate(`/app/circles/${circleId}`)}
            />
          </div>

          <div className="lg:col-span-7 space-y-4">
            {loading ? (
              <>
                <CircleCardSkeleton />
                <CircleCardSkeleton />
              </>
            ) : error ? (
              <Card className="p-6 border-[var(--cc-danger)] bg-[var(--cc-danger-bg)] space-y-3">
                <p className="font-semibold text-[var(--cc-danger)]">{error}</p>
                <Button variant="outline" onClick={fetchCircles}>
                  Retry loading circles
                </Button>
              </Card>
            ) : circles.length === 0 ? (
              <Card className="p-8 text-center space-y-3">
                <p className="font-display text-xl font-semibold text-[var(--cc-ink)]">
                  No active circles within {radiusMeters} m right now.
                </p>
                <p className="text-sm text-[var(--cc-ink-muted)] max-w-md mx-auto">
                  Widen your radius to 500 m, switch to another Indore locality, or start a circle and invite neighbours in your building.
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-3">
                  <Button variant="outline" onClick={() => setHubIdx(hubs.length - 1)}>
                    Show all Indore circles
                  </Button>
                  <Link
                    to="/app/start"
                    className="inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-4 text-sm font-semibold text-[#FAF8F3]"
                  >
                    Start a circle
                  </Link>
                </div>
              </Card>
            ) : (
              <ul className="space-y-4">
                {circles.map((c) => (
                  <li key={c.id}>
                    <Card className="p-4 sm:p-5 hover:border-[var(--cc-green)] transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="green">{c.platformLabel}</Badge>
                            <Badge
                              tone={
                                c.status === "OPEN"
                                  ? "amber"
                                  : c.status === "READY_CHECK"
                                    ? "mint"
                                    : "neutral"
                              }
                            >
                              {c.status === "READY_CHECK" ? "READY" : c.status.replace("_", " ")}
                            </Badge>
                            {c.womenSafetyOnly ? (
                              <Badge tone="mint">
                                <Icon icon={ShieldCheck} size={12} />
                                Women-safety gate
                              </Badge>
                            ) : null}
                          </div>
                          <h2 className="text-lg font-semibold text-[var(--cc-ink)] pt-1">
                            {c.title}
                          </h2>
                        </div>
                        <CountdownTimer targetIso={c.closesAt} prefix="Closes in " />
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--cc-ink-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <Icon icon={MapPin} size={13} className="text-[var(--cc-green)]" />
                          {c.pickupLandmark}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Icon icon={Users} size={13} />
                          {c.memberCount} member{c.memberCount === 1 ? "" : "s"} · Host {c.hostFirstName} (Trust {c.hostTrustScore})
                        </span>
                      </div>

                      <div className="mt-4">
                        <ProgressBar currentPaise={c.totalPaise} thresholdPaise={c.thresholdPaise} compact />
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--cc-border)]">
                        <span className="text-xs text-[var(--cc-ink-subtle)] tabular-nums">
                          {c.isMember ? "You are in this circle" : `~${c.distanceMeters} m away`}
                        </span>
                        <Link
                          to={`/app/circles/${c.id}`}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--cc-radius-md)] bg-[var(--cc-green)] px-4 text-sm font-semibold text-[#FAF8F3] hover:bg-[var(--cc-green-hover)]"
                        >
                          {c.isMember ? "Open room" : "Join & add items"}
                          <Icon icon={ArrowRight} size={15} />
                        </Link>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
