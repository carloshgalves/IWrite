import type { HTMLAttributes } from "react";

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: "neutral" | "outline";
};

export function Badge({ className = "", variant = "neutral", ...props }: BadgeProps) {
  const variants = {
    neutral: "bg-surface-subtle text-ink-primary",
    outline: "border border-line-subtle bg-surface-panel text-ink-muted",
  };

  return (
    <span
      className={`inline-flex w-fit items-center rounded-editorial-pill px-2.5 py-1 text-xs font-medium ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
