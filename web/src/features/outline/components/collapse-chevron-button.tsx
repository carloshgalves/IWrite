type CollapseChevronButtonProps = {
  isExpanded: boolean;
  label: string;
  onClick: () => void;
};

export function CollapseChevronButton({ isExpanded, label, onClick }: CollapseChevronButtonProps) {
  return (
    <button
      type="button"
      aria-expanded={isExpanded}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex min-h-control-compact w-8 shrink-0 items-center justify-center rounded-editorial-control border border-line-subtle bg-surface-panel text-ink-muted transition duration-editorial-fast motion-reduce:transition-none hover:border-line-strong hover:bg-surface-subtle hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className={`h-3.5 w-3.5 transition-transform duration-editorial-fast motion-reduce:transition-none ${isExpanded ? "rotate-90" : ""}`}
        fill="none"
      >
        <path d="M7 5l6 5-6 5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    </button>
  );
}
