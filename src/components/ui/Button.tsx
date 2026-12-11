import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "amber" | "outline" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--cc-green)] text-[#FAF8F3] hover:bg-[var(--cc-green-hover)] border border-[var(--cc-green)] shadow-xs",
  amber:
    "bg-[var(--cc-amber)] text-[#12211B] hover:bg-[#e59617] border border-[#d6890e] font-semibold shadow-xs",
  outline:
    "bg-[var(--cc-surface)] text-[var(--cc-ink)] hover:bg-[var(--cc-surface-mint)] border border-[var(--cc-border-strong)]",
  ghost:
    "bg-transparent text-[var(--cc-ink)] hover:bg-[var(--cc-surface-warm)] border border-transparent",
  danger:
    "bg-[var(--cc-danger)] text-white hover:bg-[#911b12] border border-[var(--cc-danger)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3.5 text-sm", // 44px touch target minimum
  md: "min-h-11 px-4 text-sm sm:text-base",
  lg: "min-h-12 px-5 text-base",
};

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  type = "button",
  className = "",
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={[
        "inline-flex items-center justify-center gap-2 rounded-[var(--cc-radius-md)] font-medium transition-colors cursor-pointer",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? "w-full" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {children}
    </button>
  );
}

