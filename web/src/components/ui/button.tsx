import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
};

export function Button({ className = "", variant = "primary", size = "md", ...props }: ButtonProps) {
  const variants = {
    primary: "bg-accent-primary text-accent-on-primary hover:bg-accent-hover active:bg-accent-hover disabled:bg-surface-disabled disabled:text-ink-disabled disabled:hover:bg-surface-disabled disabled:active:bg-surface-disabled",
    secondary: "border border-line-strong bg-surface-panel text-ink-primary hover:bg-surface-subtle active:bg-surface-subtle disabled:bg-surface-disabled disabled:text-ink-disabled disabled:hover:bg-surface-disabled disabled:active:bg-surface-disabled",
    ghost: "text-ink-primary hover:bg-surface-subtle active:bg-surface-subtle disabled:text-ink-disabled disabled:hover:bg-transparent disabled:active:bg-transparent",
  };
  const sizes = {
    sm: "min-h-control-compact px-3 py-1",
    md: "min-h-control px-4 py-2",
  };

  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-editorial-pill text-sm font-semibold transition duration-editorial-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-canvas motion-reduce:transition-none disabled:cursor-not-allowed ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
