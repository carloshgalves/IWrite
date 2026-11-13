import type { TextareaHTMLAttributes } from "react";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { tone?: "default" | "editorial-soft" };

export function Textarea({ className = "", tone = "default", ...props }: TextareaProps) {
  return (
    <textarea
      className={`rounded-editorial-control border ${tone === "editorial-soft" ? "border-line-subtle hover:border-line-strong aria-[invalid=true]:border-red-700" : "border-line-strong"} bg-surface-panel px-3 py-2 text-ink-primary outline-none transition duration-editorial-fast placeholder:text-ink-muted focus:border-accent-primary focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas motion-reduce:transition-none disabled:cursor-not-allowed disabled:bg-surface-disabled disabled:text-ink-disabled ${className}`}
      {...props}
    />
  );
}
