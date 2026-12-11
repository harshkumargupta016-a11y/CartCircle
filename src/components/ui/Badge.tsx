import type { ReactNode } from "react";

export type BadgeTone = "mint" | "amber" | "danger" | "neutral" | "green";

const TONE_CLASSES: Record<BadgeTone, string> = {
  mint: "bg-[var(--cc-surface-mint)] text-[var(--cc-green)] border border-[#c3decb]",
  amber: "bg-[var(--cc-amber-soft)] text-[var(--cc-amber-ink)] border border-[#f2ca82]",
  danger: "bg-[var(--cc-danger-bg)] text-[var(--cc-danger)] border border-[#f5c2be]",
  neutral: "bg-[var(--cc-surface-warm)] text-[var(--cc-ink-muted)] border border-[var(--cc-border)]",
  green: "bg-[var(--cc-green)] text-[#FAF8F3] border border-[var(--cc-green)]",
};

export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-[var(--cc-radius-pill)] px-2.5 py-1 text-xs font-medium leading-none tabular-nums",
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}

