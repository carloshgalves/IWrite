import type { HTMLAttributes } from "react";

type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className = "", ...props }: CardProps) {
  return (
    <div
      className={`rounded-editorial-panel border border-line-subtle bg-surface-panel shadow-editorial-panel ${className}`}
      {...props}
    />
  );
}
