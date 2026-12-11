import { formatRupees } from "@/config/brand";

interface ProgressBarProps {
  currentPaise: number;
  thresholdPaise: number;
  label?: string;
  compact?: boolean;
}

export function ProgressBar({
  currentPaise,
  thresholdPaise,
  label = "Circle basket progress",
  compact = false,
}: ProgressBarProps) {
  const pct = thresholdPaise > 0 ? Math.min(100, Math.round((currentPaise / thresholdPaise) * 100)) : 0;
  const reached = currentPaise >= thresholdPaise;
  const remaining = Math.max(0, thresholdPaise - currentPaise);

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-[var(--cc-ink)] tabular-nums">
          {formatRupees(currentPaise)} / {formatRupees(thresholdPaise)}
        </span>
        <span
          className={[
            "text-xs font-medium tabular-nums",
            reached ? "text-[var(--cc-success)]" : "text-[var(--cc-ink-muted)]",
          ].join(" ")}
        >
          {reached ? "Free delivery unlocked" : `${formatRupees(remaining)} to go`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={thresholdPaise}
        aria-valuenow={Math.min(currentPaise, thresholdPaise)}
        aria-valuetext={`${formatRupees(currentPaise)} of ${formatRupees(thresholdPaise)}`}
        className={[
          "w-full overflow-hidden rounded-[var(--cc-radius-pill)] bg-[var(--cc-surface-warm)] border border-[var(--cc-border)]",
          compact ? "h-2.5" : "h-3",
        ].join(" ")}
      >
        <div
          className={[
            "cc-progress-fill h-full rounded-[var(--cc-radius-pill)]",
            reached ? "bg-[var(--cc-success)]" : "bg-[var(--cc-amber)]",
          ].join(" ")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

