import type { HTMLAttributes } from "react";

type FeedbackMessageProps = HTMLAttributes<HTMLParagraphElement> & {
  variant?: "info" | "success" | "error";
};

export function FeedbackMessage({ className = "", variant = "info", ...props }: FeedbackMessageProps) {
  const variants = {
    info: "border-line-subtle bg-surface-panel text-ink-muted",
    success: "border-status-success-border bg-status-success-surface text-status-success-text",
    error: "border-status-error-border bg-status-error-surface text-status-error-text",
  };

  return (
    <p
      role={variant === "error" ? "alert" : "status"}
      className={`rounded-editorial-control border px-3 py-2 text-sm ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
