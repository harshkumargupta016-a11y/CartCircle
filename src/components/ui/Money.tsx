import { formatRupees } from "@/config/brand";

export function Money({
  paise,
  showSign = false,
  className = "",
}: {
  paise: number;
  showSign?: boolean;
  className?: string;
}) {
  const prefix = showSign && paise > 0 ? "+" : "";
  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatRupees(paise)}
    </span>
  );
}

