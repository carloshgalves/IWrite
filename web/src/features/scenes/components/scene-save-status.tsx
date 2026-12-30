import type { ContentSaveStatus } from "@/features/scenes/components/scene-editor-header";

const labels: Record<ContentSaveStatus, string> = {
  saved: "Salvo",
  editing: "Digitando...",
  saving: "Salvando...",
  error: "Erro ao salvar",
};

const colors: Record<ContentSaveStatus, string> = {
  saved: "border-status-success-border bg-status-success-surface text-status-success-text",
  editing: "border-status-warning-border bg-status-warning-surface text-status-warning-text",
  saving: "border-line-subtle bg-surface-subtle text-ink-muted",
  error: "border-status-error-border bg-status-error-surface text-status-error-text",
};

/** Presents the parent's save state; only the toolbar copy announces changes. */
export function SceneSaveStatus({ status, announce = false }: { status: ContentSaveStatus; announce?: boolean }) {
  return (
    <span
      role={announce ? "status" : undefined}
      aria-live={announce ? "polite" : undefined}
      aria-atomic={announce ? "true" : undefined}
      aria-label={announce ? "Estado do salvamento" : undefined}
      className={`rounded-editorial-pill border px-2.5 py-1 text-xs font-medium ${colors[status]}`}
    >
      {labels[status]}
    </span>
  );
}
