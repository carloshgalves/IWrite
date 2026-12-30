"use client";

import Link from "next/link";
import { BookSessionMenu } from "@/features/auth/components/book-session-menu";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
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
              className="shrink-0 gap-1.5 whitespace-nowrap"
              onFocus={event => event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" })}
              onClick={() => onModeChange(destination)}
            >
              <Icon name={destination} />{label}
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
