"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { useScrollRestoration } from "@/features/workspace/scene-scroll";

type Entry = { id: string; name: string; type: string | null; description: string | null; narrativeImportance: string | null };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function EditorialList<T extends Entry>({ entries, label, selectedId, deletingId, scrollKey, contextual, onSelect, onDelete }: {
  entries: T[]; label: string; selectedId: string | null; deletingId: string | null; scrollKey: string | null;
  contextual?: (entry: T) => string | null; onSelect: (entry: T) => void; onDelete: (entry: T) => void;
}) {
  const [search, setSearch] = useState("");
  const descriptionId = useId();
  const scroll = useScrollRestoration<HTMLUListElement>(scrollKey, Boolean(scrollKey));
  const filtered = useMemo(() => entries.filter(entry => normalize([entry.name, entry.type, entry.description].join(" ")).includes(normalize(search.trim()))).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")), [entries, search]);
  return <section aria-label={`Catálogo de ${label}`} className="grid min-w-0 gap-3 rounded-editorial-panel border border-line-subtle bg-surface-panel p-4 shadow-editorial-panel">
    <label className="relative block text-sm text-ink-muted"><span className="sr-only">Buscar {label}</span><Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" /><Input type="search" placeholder={`Buscar ${label}…`} value={search} onChange={event => setSearch(event.target.value)} className="w-full min-w-0 rounded-editorial-pill pl-10" /></label>
    <ul ref={scroll.ref} onScroll={scroll.onScroll} className="grid max-h-[50vh] content-start gap-2 overflow-y-auto lg:max-h-[calc(100dvh-300px)]">
      {filtered.map((entry, index) => <li key={entry.id} className={`grid grid-cols-[minmax(0,1fr)_auto] rounded-editorial-panel border transition duration-editorial-fast motion-reduce:transition-none ${selectedId === entry.id ? "border-line-selected bg-surface-selected" : "border-line-subtle hover:bg-surface-subtle"}`}>
        <button type="button" aria-label={`Selecionar ${entry.name}`} aria-describedby={`${descriptionId}-${index}`} aria-pressed={selectedId === entry.id} disabled={deletingId === entry.id} onClick={() => onSelect(entry)} className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] gap-3 rounded-editorial-panel p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <span aria-hidden="true" className={`flex h-10 w-10 items-center justify-center rounded-full font-editorial text-base font-semibold text-accent-primary ${selectedId === entry.id ? "bg-surface-panel" : "bg-accent-subtle"}`}>{entry.name.trim().charAt(0).toLocaleUpperCase()}</span>
          <span className="grid min-w-0 gap-1"><span className="break-words font-editorial text-base font-semibold">{entry.name}</span><span id={`${descriptionId}-${index}`} className="grid min-w-0 gap-1"><span className="break-words text-xs text-ink-muted">{[entry.type, contextual?.(entry)].filter(Boolean).join(" · ")}</span>{entry.narrativeImportance && <span className="line-clamp-2 break-words text-xs text-ink-muted"><span>Importância:</span> {entry.narrativeImportance}</span>}{entry.description && <span className="line-clamp-2 break-words text-xs text-ink-muted"><span>Descrição:</span> {entry.description}</span>}</span></span>
        </button>
        <EntryActions name={entry.name} disabled={deletingId === entry.id} onDelete={() => onDelete(entry)} />
      </li>)}
      {!entries.length ? <li><EmptyState title={`Nenhum registro em ${label}`} description="Crie a primeira ficha deste livro." /></li> : !filtered.length ? <li><EmptyState title="Nenhum resultado encontrado" description="Ajuste a busca." /></li> : null}
    </ul>
    <p role="status" className="text-xs text-ink-muted">{filtered.length} de {entries.length} {label}</p>
  </section>;
}

function EntryActions({ name, disabled, onDelete }: { name: string; disabled: boolean; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  return <div ref={container} className="self-start" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={event => { if (event.key === "Escape" && open) { event.stopPropagation(); setOpen(false); container.current?.querySelector("button")?.focus(); } }}>
    <Button type="button" variant="ghost" aria-label={`Ações de ${name}`} aria-expanded={open} disabled={disabled} onClick={() => setOpen(value => !value)}>⋯</Button>
    {open && <div><Button type="button" variant="ghost" aria-label={`Excluir ${name}`} className="text-status-error-text" disabled={disabled} onClick={() => { container.current?.querySelector("button")?.focus(); setOpen(false); onDelete(); }}>{disabled ? "Excluindo..." : "Excluir"}</Button></div>}
  </div>;
}
