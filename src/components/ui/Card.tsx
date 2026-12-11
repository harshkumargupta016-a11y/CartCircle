import type { ReactNode } from "react";

export function Card({
  surface = "white",
  className = "",
  children,
}: {
  surface?: "white" | "mint" | "warm" | "green";
  className?: string;
  children: ReactNode;
}) {
  const bgMap = {
    white: "bg-[var(--cc-surface)] border border-[var(--cc-border)] text-[var(--cc-ink)]",
    mint: "bg-[var(--cc-surface-mint)] border border-[#c3decb] text-[var(--cc-ink)]",
    warm: "bg-[var(--cc-surface-warm)] border border-[var(--cc-border)] text-[var(--cc-ink)]",
    green: "bg-[var(--cc-green)] border border-[var(--cc-green)] text-[#FAF8F3]",
  }[surface];

  return (
    <div
      className={[
        "rounded-[var(--cc-radius-lg)] shadow-[var(--cc-shadow-sm)]",
        bgMap,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}

