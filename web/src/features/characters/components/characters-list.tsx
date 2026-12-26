"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { useScrollRestoration } from "@/features/workspace/scene-scroll";
import type { CharacterResponse } from "@/features/characters/types";

type CharactersListProps = {
  characters: CharacterResponse[];
  selectedCharacterId: string | null;
  deletePendingCharacterId: string | null;
  scrollKey?: string | null;
  onEditCharacter: (character: CharacterResponse) => void;
  onDeleteCharacter: (character: CharacterResponse) => void;
};

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function CharactersList({ characters, selectedCharacterId, deletePendingCharacterId, scrollKey = null, onEditCharacter, onDeleteCharacter }: CharactersListProps) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [order, setOrder] = useState("name");
  const scroll = useScrollRestoration<HTMLUListElement>(scrollKey, Boolean(scrollKey));
  const roles = useMemo(() => [...new Set(characters.map(c => c.narrativeFunction).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "pt-BR")), [characters]);
  const filtered = useMemo(() => characters.filter(character =>
    (!role || character.narrativeFunction === role) && normalize([character.name, character.nickname, character.narrativeFunction].join(" ")).includes(normalize(search.trim())),
  ).sort((a, b) => order === "recent" ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt) : order === "reverse" ? b.name.localeCompare(a.name, "pt-BR") : a.name.localeCompare(b.name, "pt-BR")), [characters, search, role, order]);

  return <section aria-label="Catálogo de personagens" className="grid min-w-0 gap-3 rounded-editorial-panel border border-line-subtle bg-surface-panel p-4 shadow-editorial-panel">
    <label className="relative block text-sm text-ink-muted">
      <span className="sr-only">Buscar personagens</span>
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
      <Input type="search" placeholder="Buscar personagens…" value={search} onChange={event => setSearch(event.target.value)} className="w-full min-w-0 rounded-editorial-pill pl-10" />
    </label>
    <div className="grid grid-cols-2 items-end gap-2">
      <label className="grid min-w-0 gap-1 text-xs text-ink-muted">Filtrar por função narrativa
        <Select className="w-full min-w-0 text-sm" value={role} onChange={event => setRole(event.target.value)}>
          <option value="">Todas as funções</option>
          {roles.map(value => <option key={value} value={value}>{value}</option>)}
        </Select>
      </label>
      <label className="grid min-w-0 gap-1 text-xs text-ink-muted">Ordenar personagens
        <Select className="w-full min-w-0 text-sm" value={order} onChange={event => setOrder(event.target.value)}>
          <option value="name">Nome: A–Z</option><option value="reverse">Nome: Z–A</option><option value="recent">Atualizados recentemente</option>
        </Select>
      </label>
    </div>
    <ul ref={scroll.ref} onScroll={scroll.onScroll} className="grid max-h-[50vh] content-start gap-2 overflow-y-auto lg:max-h-[calc(100dvh-360px)]">
      {filtered.map(character => <CharacterRow key={character.id} character={character} selected={selectedCharacterId === character.id} deleting={deletePendingCharacterId === character.id} onSelect={() => onEditCharacter(character)} onDelete={() => onDeleteCharacter(character)} />)}
      {!characters.length ? <li><EmptyState title="Nenhum personagem ainda" description="Crie o primeiro personagem deste livro para começar a organizar o elenco da narrativa." /></li> : !filtered.length ? <li><EmptyState title="Nenhum personagem encontrado" description="Ajuste a busca ou o filtro de função narrativa." /></li> : null}
    </ul>
    <p role="status" className="text-xs text-ink-muted">{filtered.length} de {characters.length} personagens</p>
  </section>;
}

function CharacterRow({ character, selected, deleting, onSelect, onDelete }: { character: CharacterResponse; selected: boolean; deleting: boolean; onSelect: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLLIElement>(null);
  const focusTrigger = () => root.current?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);
  const initials = character.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toLocaleUpperCase("pt-BR");
  return <li ref={root} className={`relative grid grid-cols-[minmax(0,1fr)_auto] rounded-editorial-panel border transition duration-editorial-fast motion-reduce:transition-none ${selected ? "border-line-selected bg-surface-selected" : "border-line-subtle hover:bg-surface-subtle"}`}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => { if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); focusTrigger(); } }}>
    <button type="button" aria-label={`Selecionar ${character.name}`} aria-pressed={selected} onClick={onSelect} className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] gap-3 rounded-editorial-panel p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
      <span aria-hidden="true" className={`flex h-10 w-10 items-center justify-center rounded-full font-editorial text-base font-semibold text-accent-primary ${selected ? "bg-surface-panel" : "bg-accent-subtle"}`}>{initials}</span>
      <span className="grid min-w-0 gap-1">
        <span className="break-words font-editorial text-base font-semibold text-ink-primary">{character.name}</span>
        <span className="flex flex-wrap gap-x-2 text-xs text-ink-muted">{character.nickname ? <span>{character.nickname}</span> : null}{character.age !== null ? <span>{character.age} anos</span> : null}</span>
        {character.narrativeFunction ? <span className="break-words text-xs font-medium text-accent-secondary">{character.narrativeFunction}</span> : null}
        {character.goal ? <span className="line-clamp-2 break-words text-xs leading-5 text-ink-muted">{character.goal}</span> : null}
      </span>
    </button>
    <div className="self-start pr-1 pt-2">
      <Button type="button" variant="ghost" size="sm" aria-label={`Ações de ${character.name}`} aria-expanded={open} onClick={() => setOpen(value => !value)}>…</Button>
      {open ? <div className="absolute right-1 top-12 z-10 grid min-w-32 rounded-editorial-control border border-line-subtle bg-surface-panel p-1 shadow-editorial-panel" aria-label={`Ações de ${character.name}`}>
        <Button type="button" variant="ghost" size="sm" onClick={() => { setOpen(false); focusTrigger(); onSelect(); }}>Editar</Button>
        <Button type="button" variant="ghost" size="sm" disabled={deleting} className="text-status-error-text" onClick={() => { setOpen(false); focusTrigger(); onDelete(); }}>{deleting ? "Excluindo..." : "Excluir"}</Button>
      </div> : null}
    </div>
  </li>;
}
