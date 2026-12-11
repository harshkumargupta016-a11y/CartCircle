"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { Icon } from "./Icon";

export function CountdownTimer({
  targetIso,
  prefix = "",
  expiredLabel = "Time up",
  urgentSeconds = 120,
}: {
  targetIso: string;
  prefix?: string;
  expiredLabel?: string;
  urgentSeconds?: number;
}) {
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    const diff = Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000);
    return Math.max(0, diff);
  });

  useEffect(() => {
    const compute = () => {
      const diff = Math.floor((new Date(targetIso).getTime() - Date.now()) / 1000);
      setRemainingSec(Math.max(0, diff));
    };
    compute();
    const id = setInterval(compute, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const hrs = Math.floor(mins / 60);
  const displayMins = mins % 60;
  const formatted =
    hrs > 0
      ? `${hrs}h ${String(displayMins).padStart(2, "0")}m`
      : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const isUrgent = remainingSec > 0 && remainingSec <= urgentSeconds;

  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 text-xs font-medium tabular-nums",
        remainingSec === 0
          ? "text-[var(--cc-danger)]"
          : isUrgent
            ? "text-[var(--cc-warning)]"
            : "text-[var(--cc-ink-muted)]",
      ].join(" ")}
    >
      <Icon icon={Clock} size={14} />
      <span>
        {remainingSec === 0 ? expiredLabel : `${prefix}${formatted}`}
      </span>
    </span>
  );
}

