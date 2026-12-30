/** The product mark. Neutral on purpose: it is the same wherever the reader meets it. */
export function Brand({ className = "" }: { className?: string }) {
  return (
    <span className={`book-shell-brand ${className}`}>
      <svg width="21" height="24" viewBox="0 0 24 28" fill="none" aria-hidden="true"><path d="M20 2C10 4 5 10 4 21c6-8 11-11 16-19ZM4 21l-2 5" fill="currentColor" stroke="currentColor" strokeWidth="1.2" /></svg>
      <span>IWrite</span>
    </span>
  );
}
