"use client";

import Link from "next/link";
import { BookSessionMenu } from "@/features/auth/components/book-session-menu";
import { Button } from "@/components/ui/button";
import { ExportManuscriptButton } from "@/features/export/components/export-manuscript-button";
import { confirmLeavingUnstored } from "@/features/catalog/unstored-drafts";
import type { WorkspaceMode } from "@/features/workspace/workspace-navigation";
import type { ReactNode } from "react";

const destinations: { mode: WorkspaceMode; label: string }[] = [
  { mode: "overview", label: "Visão geral" },
  { mode: "storyboard", label: "Storyboard" },
  { mode: "kanban", label: "Kanban" },
  { mode: "scenes", label: "Cenas" },
  { mode: "characters", label: "Personagens" },
  { mode: "locations", label: "Localizações" },
  { mode: "items", label: "Itens" },
  { mode: "notebook", label: "Caderno" },
];

function NavigationIcon({ mode }: { mode: WorkspaceMode }) {
  const common = { width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  switch (mode) {
    case "overview": return <svg {...common}><path d="m3 10 9-7 9 7v10H3z" /><path d="M9 20v-7h6v7" /></svg>;
    case "storyboard": return <svg {...common}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></svg>;
    case "kanban": return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16m6-16v16" /></svg>;
    case "scenes": return <svg {...common}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>;
    case "characters": return <svg {...common}><circle cx="9" cy="8" r="3" /><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5v1" /></svg>;
    case "locations": return <svg {...common}><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>;
    case "items": return <svg {...common}><path d="m12 2 9 5v10l-9 5-9-5V7l9-5Z M3 7l9 5 9-5M12 12v10" /></svg>;
    case "notebook": return <svg {...common}><path d="M12 5a9 9 0 0 0-9-1v15a9 9 0 0 1 9 1 9 9 0 0 1 9-1V4a9 9 0 0 0-9 1Zm0 0v15" /></svg>;
  }
}

type BookWorkspaceHeaderProps = {
  bookId: string;
  title?: string;
  wordCount?: number;
  isOutlineError: boolean;
  canExportManuscript: boolean;
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  outlineControl?: ReactNode;
};

export function BookWorkspaceHeader({ bookId, title, wordCount, isOutlineError, canExportManuscript, mode, onModeChange, outlineControl }: BookWorkspaceHeaderProps) {
  const count = typeof wordCount === "number" && Number.isFinite(wordCount) ? new Intl.NumberFormat("pt-BR").format(wordCount) : "—";

  return (
    <header className="book-shell-header border-b border-line-subtle bg-surface-panel shadow-editorial-panel">
      <div className="book-shell-context min-w-0">
        {outlineControl}
        <span className="book-shell-brand" aria-label="IWrite">
          <svg width="21" height="24" viewBox="0 0 24 28" fill="none" aria-hidden="true"><path d="M20 2C10 4 5 10 4 21c6-8 11-11 16-19ZM4 21l-2 5" fill="currentColor" stroke="currentColor" strokeWidth="1.2" /></svg>
          <span>IWrite</span>
        </span>
        <span className="book-shell-divider" aria-hidden="true" />
        <nav aria-label="Localização no workspace" className="flex min-w-0 flex-col text-sm">
          <span className="text-xs text-ink-muted"><Link href="/library" onClick={event => { if (!confirmLeavingUnstored()) event.preventDefault(); }} className="hover:text-ink-primary hover:underline">Workspace</Link><span className="ml-1" aria-hidden="true">›</span></span>
          <h1 className={`min-w-0 truncate font-editorial font-semibold ${title ? "text-ink-primary" : "text-ink-muted"}`} title={title}>
            {title ?? (isOutlineError ? "Livro indisponível" : "Carregando livro...")}
          </h1>
        </nav>
      </div>

      <nav className="book-shell-navigation min-w-0" aria-label="Navegação do livro">
        <div className="book-shell-navigation-track rounded-editorial-pill border border-line-subtle bg-surface-subtle p-1">
          {destinations.map(({ mode: destination, label }) => (
            <Button
              key={destination}
              type="button"
              size="sm"
              variant={mode === destination ? "primary" : "ghost"}
              aria-current={mode === destination ? "page" : undefined}
              className="shrink-0 gap-1.5 whitespace-nowrap rounded-editorial-pill"
              onFocus={event => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
              onClick={() => onModeChange(destination)}
            >
              <NavigationIcon mode={destination} />{label}
            </Button>
          ))}
        </div>
      </nav>

      <div className="book-shell-actions flex min-w-0 flex-wrap items-center justify-end gap-2">
        <span data-testid="book-word-count" className="book-shell-count inline-flex shrink-0 justify-center rounded-editorial-pill bg-surface-subtle px-3 py-1.5 text-xs font-semibold tabular-nums text-ink-primary" aria-label={`${count} palavras`}>
          {count} palavras
        </span>
        <div className="book-shell-export">
          {canExportManuscript ? <ExportManuscriptButton bookId={bookId} /> : null}
        </div>
        <BookSessionMenu />
      </div>
    </header>
  );
}
