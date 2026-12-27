import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { BRAND_CONFIG, type QuickCommercePlatform } from "@shared/brand";
import { AppShell } from "@/components/app/AppShell";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/ToastRegion";

const LOCALITIES = ["Vijay Nagar", "DAVV Campus", "Palasia", "Bhawarkuan"];

export default function StartCirclePage() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const [platform, setPlatform] = useState<QuickCommercePlatform>("zepto");
  const [title, setTitle] = useState("Evening Milk & Snacks Run");
  const [locality, setLocality] = useState("Vijay Nagar");
  const [thresholdRupees, setThresholdRupees] = useState(
    BRAND_CONFIG.platforms.zepto.freeDeliveryThresholdPaise / 100
  );
  const [windowMinutes, setWindowMinutes] = useState(10);
  const [useCustomTime, setUseCustomTime] = useState(false);
  const [closingTime, setClosingTime] = useState(() => {
    const d = new Date(Date.now() + 15 * 60_000);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  });
  const [radiusMeters, setRadiusMeters] = useState<number>(BRAND_CONFIG.defaultRadiusMeters);
  const [womenSafetyOnly, setWomenSafetyOnly] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handlePlatformChange = (next: QuickCommercePlatform) => {
    setPlatform(next);
    setThresholdRupees(BRAND_CONFIG.platforms[next].freeDeliveryThresholdPaise / 100);
  };

  const buildCustomClosesAtIso = (): string | undefined => {
    if (!useCustomTime || !closingTime) return undefined;
    const [hh, mm] = closingTime.split(":").map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return undefined;
    const target = new Date();
    target.setHours(hh, mm, 0, 0);
    if (target.getTime() <= Date.now()) {
      target.setDate(target.getDate() + 1);
    }
    return target.toISOString();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const closesAt = buildCustomClosesAtIso();
      const res = await fetch("/api/circles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          locality,
          platform,
          thresholdPaise: Math.round(thresholdRupees * 100),
          windowMinutes,
          ...(closesAt ? { closesAt } : {}),
          radiusMeters,
          womenSafetyOnly,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not start circle", "error");
        return;
      }
      notify("Circle started! Add your items and share with nearby neighbours.", "success");
      navigate(`/app/circles/${data.circle.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            Volunteer Host Flow
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
            Start a CartCircle
          </h1>
          <p className="mt-1.5 text-sm text-[var(--cc-ink-muted)]">
            Once the threshold is met, you lock the cart and place the pooled order on your quick-commerce app. Members get an email and head to the pickup spot to check in.
          </p>
        </div>

        <Card className="p-5 sm:p-7">
          <form onSubmit={handleSubmit} className="space-y-6">
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-[var(--cc-ink)]">
                1. Choose quick-commerce platform
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                {(Object.keys(BRAND_CONFIG.platforms) as QuickCommercePlatform[]).map((pKey) => {
                  const cfg = BRAND_CONFIG.platforms[pKey];
                  const selected = platform === pKey;
                  return (
                    <label
                      key={pKey}
                      className={[
                        "flex min-h-14 cursor-pointer flex-col justify-between rounded-[var(--cc-radius-md)] border p-3.5 transition-colors",
                        selected
                          ? "border-[var(--cc-green)] bg-[var(--cc-surface-mint)]"
                          : "border-[var(--cc-border)] bg-[var(--cc-surface)] hover:bg-[var(--cc-bg)]",
                      ].join(" ")}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-[var(--cc-ink)]">{cfg.label}</span>
                        <input
                          type="radio"
                          name="platform"
                          value={pKey}
                          checked={selected}
                          onChange={() => handlePlatformChange(pKey)}
                          className="h-4 w-4 accent-[var(--cc-green)]"
                        />
                      </div>
                      <span className="mt-1 text-xs text-[var(--cc-ink-muted)] tabular-nums">
                        Default free delivery: Rs {cfg.freeDeliveryThresholdPaise / 100}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <label htmlFor="circle-title" className="block text-sm font-semibold text-[var(--cc-ink)]">
                2. Circle title
              </label>
              <input
                id="circle-title"
                name="title"
                type="text"
                required
                minLength={3}
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="circle-locality" className="block text-sm font-semibold text-[var(--cc-ink)]">
                  3. Locality
                </label>
                <select
                  id="circle-locality"
                  name="locality"
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-[var(--cc-ink)]"
                >
                  {LOCALITIES.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="circle-threshold" className="block text-sm font-semibold text-[var(--cc-ink)]">
                  4. Free-delivery threshold (Rs)
                </label>
                <input
                  id="circle-threshold"
                  name="threshold"
                  type="number"
                  min={49}
                  max={1000}
                  required
                  value={thresholdRupees}
                  onChange={(e) => setThresholdRupees(Number(e.target.value))}
                  className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)] tabular-nums"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-semibold text-[var(--cc-ink)]">
                  5. Closing time
                </legend>
                <div className="flex flex-wrap gap-2 pt-1">
                  {[
                    { min: 8, label: "8 min" },
                    { min: 10, label: "10 min" },
                    { min: 25, label: "25 min" },
                  ].map((opt) => (
                    <label
                      key={opt.min}
                      className={[
                        "inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] border px-3 text-xs font-medium cursor-pointer",
                        !useCustomTime && windowMinutes === opt.min
                          ? "border-[var(--cc-green)] bg-[var(--cc-surface-mint)] text-[var(--cc-green)]"
                          : "border-[var(--cc-border)] bg-[var(--cc-surface)]",
                      ].join(" ")}
                    >
                      <input
                        type="radio"
                        name="window"
                        checked={!useCustomTime && windowMinutes === opt.min}
                        onChange={() => {
                          setUseCustomTime(false);
                          setWindowMinutes(opt.min);
                        }}
                        className="accent-[var(--cc-green)]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                  <label
                    className={[
                      "inline-flex min-h-11 items-center gap-2 rounded-[var(--cc-radius-md)] border px-3 text-xs font-medium cursor-pointer",
                      useCustomTime
                        ? "border-[var(--cc-green)] bg-[var(--cc-surface-mint)] text-[var(--cc-green)]"
                        : "border-[var(--cc-border)] bg-[var(--cc-surface)]",
                    ].join(" ")}
                  >
                    <input
                      type="radio"
                      name="window"
                      checked={useCustomTime}
                      onChange={() => setUseCustomTime(true)}
                      className="accent-[var(--cc-green)]"
                    />
                    <span>Custom time</span>
                  </label>
                </div>
                {useCustomTime ? (
                  <input
                    id="circle-closing-time"
                    type="time"
                    required
                    value={closingTime}
                    onChange={(e) => setClosingTime(e.target.value)}
                    aria-label="Custom closing time"
                    className="mt-2 w-full min-h-11 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm text-[var(--cc-ink)] tabular-nums"
                  />
                ) : null}
              </fieldset>

              <div>
                <div className="flex items-center justify-between text-sm font-semibold text-[var(--cc-ink)]">
                  <label htmlFor="circle-radius">6. Circle radius</label>
                  <span className="tabular-nums text-[var(--cc-green)]">{radiusMeters} m</span>
                </div>
                <input
                  id="circle-radius"
                  type="range"
                  min={BRAND_CONFIG.minRadiusMeters}
                  max={BRAND_CONFIG.maxRadiusMeters}
                  step={50}
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(Number(e.target.value))}
                  className="mt-3 w-full h-11 accent-[var(--cc-green)] cursor-pointer"
                />
              </div>
            </div>

            <div className="rounded-[var(--cc-radius-md)] border border-[#c3decb] bg-[var(--cc-surface-mint)]/60 p-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={womenSafetyOnly}
                  onChange={(e) => setWomenSafetyOnly(e.target.checked)}
                  className="mt-1 h-5 w-5 accent-[var(--cc-green)]"
                />
                <span className="text-sm">
                  <span className="font-semibold text-[var(--cc-ink)] inline-flex items-center gap-1.5">
                    <Icon icon={ShieldCheck} size={16} className="text-[var(--cc-green)]" />
                    Women-safety mode (society/campus gates only)
                  </span>
                  <span className="block text-xs text-[var(--cc-ink-muted)] mt-0.5">
                    Restricts fair pickup point snapping to well-lit guarded gates for daytime handovers.
                  </span>
                </span>
              </label>
            </div>

            {BRAND_CONFIG.featureFlags.hostRewardsEnabled ? (
              <p className="text-xs text-[var(--cc-ink-muted)] border-l-2 border-[var(--cc-amber)] pl-3">
                Host stewardship credit: earn Rs {BRAND_CONFIG.featureFlags.hostRewardCreditsPaise / 100} wallet credit when this circle completes handover cleanly.
              </p>
            ) : null}

            <Button type="submit" variant="primary" size="lg" fullWidth disabled={submitting}>
              <span>{submitting ? "Creating circle..." : "Launch circle & open room"}</span>
              <Icon icon={ArrowRight} size={18} />
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
