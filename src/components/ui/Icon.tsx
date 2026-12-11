import type { LucideIcon } from "lucide-react";

interface IconProps {
  icon: LucideIcon;
  size?: number;
  className?: string;
  label?: string;
}

export function Icon({ icon: LucideComponent, size = 18, className = "", label }: IconProps) {
  if (label) {
    return (
      <LucideComponent
        size={size}
        strokeWidth={1.5}
        className={className}
        role="img"
        aria-label={label}
      />
    );
  }
  return <LucideComponent size={size} strokeWidth={1.5} className={className} aria-hidden="true" />;
}

