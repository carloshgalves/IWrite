import type { TextareaHTMLAttributes } from "react";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className = "", ...props }: TextareaProps) {
  return (
    <textarea
      className={`rounded-editorial-control border border-line-strong bg-surface-panel px-3 py-2 text-ink-primary outline-none transition duration-editorial-fast placeholder:text-ink-muted focus:border-accent-primary focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas motion-reduce:transition-none disabled:cursor-not-allowed disabled:bg-surface-disabled disabled:text-ink-disabled ${className}`}
      {...props}
    />
  );
}
