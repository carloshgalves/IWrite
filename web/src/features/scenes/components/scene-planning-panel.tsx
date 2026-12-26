"use client";

import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { useCharacters } from "@/features/characters/api/characters-hooks";
import { useItems } from "@/features/items/api/items-hooks";
import { useLocations } from "@/features/locations/api/locations-hooks";
import { useUpdateScenePlanning } from "@/features/scene-planning/hooks/use-scene-planning";
import type { CharacterResponse } from "@/features/characters/types";
import type { ItemResponse } from "@/features/items/types";
import type { Scene } from "@/features/scenes/types";

type ScenePlanningPanelProps = {
  formId: string;
  bookId: string;
  scene: Scene;
};

export function ScenePlanningPanel({ formId, bookId, scene }: ScenePlanningPanelProps) {
  const charactersQuery = useCharacters(bookId);
  const locationsQuery = useLocations(bookId);
  const itemsQuery = useItems(bookId);
  const planningMutation = useUpdateScenePlanning(bookId, scene.id);
  const resetPlanningMutation = planningMutation.reset;
  const [goal, setGoal] = useState("");
  const [conflict, setConflict] = useState("");
  const [outcome, setOutcome] = useState("");
  const [planningNotes, setPlanningNotes] = useState("");
  const [povCharacterId, setPovCharacterId] = useState("");
  const [mainLocationId, setMainLocationId] = useState("");
  const [participantCharacterIds, setParticipantCharacterIds] = useState<string[]>([]);
  const [participantSearch, setParticipantSearch] = useState("");
  const [participantsExpanded, setParticipantsExpanded] = useState(false);
  const [itemIds, setItemIds] = useState<string[]>([]);
  const [itemSearch, setItemSearch] = useState("");
  const [itemsExpanded, setItemsExpanded] = useState(false);
  const acceptedRef = useRef<{ id: string; goal: string; conflict: string; outcome: string; notes: string;
    pov: string; location: string; participants: string[]; items: string[] } | null>(null);
  const sceneParticipantIds = useMemo(
    () => scene.participantCharacters.map((character) => character.id),
    [scene.participantCharacters]
  );
  const sceneItemIds = useMemo(() => scene.items.map((item) => item.id), [scene.items]);

  useEffect(() => {
    resetPlanningMutation();
  }, [resetPlanningMutation, scene.id]);

  useEffect(() => {
    const previous = acceptedRef.current?.id === scene.id ? acceptedRef.current : null;
    const next = { id: scene.id, goal: scene.goal ?? "", conflict: scene.conflict ?? "",
      outcome: scene.outcome ?? "", notes: scene.planningNotes ?? "", pov: scene.povCharacter?.id ?? "",
      location: scene.mainLocation?.id ?? "", participants: sceneParticipantIds, items: sceneItemIds };
    const sameIds = (left: string[], right: string[]) => left.length === right.length && left.every((id, index) => id === right[index]);
    setGoal(value => !previous || value === previous.goal ? next.goal : value);
    setConflict(value => !previous || value === previous.conflict ? next.conflict : value);
    setOutcome(value => !previous || value === previous.outcome ? next.outcome : value);
    setPlanningNotes(value => !previous || value === previous.notes ? next.notes : value);
    setPovCharacterId(value => !previous || value === previous.pov ? next.pov : value);
    setMainLocationId(value => !previous || value === previous.location ? next.location : value);
    setParticipantCharacterIds(value => !previous || sameIds(value, previous.participants) ? next.participants : value);
    setItemIds(value => !previous || sameIds(value, previous.items) ? next.items : value);
    if (!previous) {
      setParticipantSearch(""); setParticipantsExpanded(false);
      setItemSearch(""); setItemsExpanded(false);
    }
    acceptedRef.current = next;
  }, [
    scene.id,
    scene.goal,
    scene.conflict,
    scene.outcome,
    scene.planningNotes,
    scene.povCharacter?.id,
    scene.mainLocation?.id,
    sceneParticipantIds,
    sceneItemIds,
  ]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    planningMutation.mutate({
      goal: blankToNull(goal),
      conflict: blankToNull(conflict),
      outcome: blankToNull(outcome),
      planningNotes: blankToNull(planningNotes),
      povCharacterId: povCharacterId || null,
      participantCharacterIds,
      mainLocationId: mainLocationId || null,
      itemIds,
    });
  }

  function toggleParticipant(characterId: string) {
    planningMutation.reset();
    setParticipantCharacterIds((currentIds) => toggleId(currentIds, characterId));
  }

  function toggleItem(itemId: string) {
    planningMutation.reset();
    setItemIds((currentIds) => toggleId(currentIds, itemId));
  }

  const selectedParticipantIds = new Set(participantCharacterIds);
  const selectedItemIds = new Set(itemIds);
  const showPlanningFeedback = (planningMutation.isSuccess && planningMutation.data?.id === scene.id) || planningMutation.isError;

  return (
    <form
      id={formId}
      onSubmit={handleSubmit}
      className="w-full px-4 pt-4"
    >
      <div className="grid w-full gap-4">
        <div className="grid gap-4">
          <div className="grid gap-3">
            <PlanningTextarea
              label="Objetivo"
              value={goal}
              placeholder="Objetivo dramático da cena."
              onChange={(value) => {
                planningMutation.reset();
                setGoal(value);
              }}
            />
            <PlanningTextarea
              label="Conflito"
              value={conflict}
              placeholder="Força ou obstáculo em oposição."
              onChange={(value) => {
                planningMutation.reset();
                setConflict(value);
              }}
            />
            <PlanningTextarea
              label="Resultado"
              value={outcome}
              placeholder="Mudança produzida pela cena."
              onChange={(value) => {
                planningMutation.reset();
                setOutcome(value);
              }}
            />
            <PlanningTextarea
              label="Notas da cena"
              value={planningNotes}
              placeholder="Lembretes livres: revisar diálogo, pesquisar termo histórico, corrigir continuidade."
              rows={4}
              onChange={(value) => {
                planningMutation.reset();
                setPlanningNotes(value);
              }}
            />
          </div>

          <div className="grid gap-3">
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-ink-muted">Ponto de vista</span>
              <Select
                value={povCharacterId}
                onChange={(event) => {
                  planningMutation.reset();
                  setPovCharacterId(event.target.value);
                }}
                className="text-sm"
              >
                <option value="">Nenhum</option>
                {charactersQuery.data?.map((character) => (
                  <option key={character.id} value={character.id}>
                    {character.name}
                  </option>
                ))}
              </Select>
            </label>
            <PlanningListState
              isLoading={charactersQuery.isLoading}
              isError={charactersQuery.isError}
              isEmpty={(charactersQuery.data?.length ?? 0) === 0}
              emptyMessage="Nenhum personagem cadastrado."
            />

            <label className="grid gap-1 text-xs">
              <span className="font-medium text-ink-muted">Localização principal</span>
              <Select
                value={mainLocationId}
                onChange={(event) => {
                  planningMutation.reset();
                  setMainLocationId(event.target.value);
                }}
                className="text-sm"
              >
                <option value="">Nenhuma</option>
                {locationsQuery.data?.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </Select>
            </label>
            <PlanningListState
              isLoading={locationsQuery.isLoading}
              isError={locationsQuery.isError}
              isEmpty={(locationsQuery.data?.length ?? 0) === 0}
              emptyMessage="Nenhuma localização cadastrada."
            />
          </div>
        </div>

        <div className="grid gap-4">
          <ParticipantSelector
            characters={charactersQuery.data}
            selectedIds={selectedParticipantIds}
            search={participantSearch}
            expanded={participantsExpanded}
            isLoading={charactersQuery.isLoading}
            isError={charactersQuery.isError}
            onSearchChange={setParticipantSearch}
            onExpandedChange={setParticipantsExpanded}
            onToggle={toggleParticipant}
          />

          <ItemSelector
            items={itemsQuery.data}
            characters={charactersQuery.data}
            selectedIds={selectedItemIds}
            search={itemSearch}
            expanded={itemsExpanded}
            isLoading={itemsQuery.isLoading}
            isError={itemsQuery.isError}
            onSearchChange={setItemSearch}
            onExpandedChange={setItemsExpanded}
            onToggle={toggleItem}
          />
        </div>

        {showPlanningFeedback ? (
          <div className="-mx-4 border-t border-line-subtle bg-surface-canvas px-4 py-3">
            {planningMutation.isSuccess && planningMutation.data?.id === scene.id ? (
              <FeedbackMessage variant="success">Planejamento salvo.</FeedbackMessage>
            ) : null}

            {planningMutation.isError ? (
              <FeedbackMessage variant="error">
                Não foi possível salvar o planejamento. Verifique os vínculos e tente novamente.
              </FeedbackMessage>
            ) : null}
          </div>
        ) : null}
      </div>
    </form>
  );
}

type ParticipantSelectorProps = {
  characters: CharacterResponse[] | undefined;
  selectedIds: Set<string>;
  search: string;
  expanded: boolean;
  isLoading: boolean;
  isError: boolean;
  onSearchChange: (search: string) => void;
  onExpandedChange: (expanded: boolean) => void;
  onToggle: (id: string) => void;
};

function ParticipantSelector({
  characters,
  selectedIds,
  search,
  expanded,
  isLoading,
  isError,
  onSearchChange,
  onExpandedChange,
  onToggle,
}: ParticipantSelectorProps) {
  const selectedCharacters = characters?.filter((character) => selectedIds.has(character.id)) ?? [];
  const normalizedSearch = normalizeSearch(search);
  const otherCharacters = characters?.filter((character) => {
    if (selectedIds.has(character.id)) {
      return false;
    }

    if (!normalizedSearch) {
      return true;
    }

    return characterMatchesSearch(character, normalizedSearch);
  }) ?? [];
  const selectedCount = selectedIds.size;
  const selectedSummary = selectedCharacters.map((character) => character.name).join(", ");

  return (
    <div className="rounded-editorial-control border border-line-subtle bg-surface-canvas p-3">
      <div className="grid gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Personagens participantes</h3>
          <p className="mt-1 text-xs text-ink-muted">{selectedCount} {selectedCount === 1 ? "selecionado" : "selecionados"}</p>
        </div>

        {selectedSummary ? (
          <p className="line-clamp-2 text-sm text-ink-muted">{selectedSummary}</p>
        ) : null}
      </div>

      <button
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? "Recolher lista de personagens participantes" : "Expandir lista de personagens participantes"}
        onClick={() => onExpandedChange(!expanded)}
        className="mt-3 flex min-h-9 w-full items-center justify-between gap-3 rounded-editorial-control border border-line-subtle bg-surface-panel px-3 py-2 text-left text-sm font-medium text-ink-primary transition hover:border-line-strong hover:bg-surface-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span>Gerenciar participantes</span>
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 rotate-45 border-b-2 border-r-2 border-line-strong transition-transform ${
            expanded ? "rotate-45" : "-rotate-45"
          }`}
        />
      </button>

      {expanded ? (
        <div className="mt-3 grid gap-3">
          <label className="block text-xs">
            <span className="sr-only">Buscar personagem participante</span>
            <input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar personagem..."
              className="min-h-9 w-full rounded-editorial-control border border-line-strong bg-surface-panel px-3 py-1.5 text-sm text-ink-primary outline-none transition focus:border-accent-primary focus-visible:ring-2 focus-visible:ring-focus"
            />
          </label>

          <div className="grid max-h-72 gap-3 overflow-y-auto pr-1">
            {isLoading ? <p className="text-xs text-ink-muted">Carregando lista...</p> : null}
            {isError ? <FeedbackMessage variant="error">Não foi possível carregar esta lista.</FeedbackMessage> : null}
            {!isLoading && !isError && characters?.length === 0 ? <p className="text-xs text-ink-muted">Nenhum personagem cadastrado.</p> : null}

            {!isLoading && !isError && selectedCharacters.length > 0 ? (
              <div className="grid gap-1.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Selecionados</h4>
                {selectedCharacters.map((character) => (
                  <ParticipantRow key={character.id} character={character} checked onToggle={onToggle} highlighted />
                ))}
              </div>
            ) : null}

            {!isLoading && !isError && characters && characters.length > 0 ? (
              <div className="grid gap-1.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {selectedCharacters.length > 0 ? "Outros personagens" : "Todos os personagens"}
                </h4>
                {otherCharacters.length > 0 ? (
                  otherCharacters.map((character) => (
                    <ParticipantRow
                      key={character.id}
                      character={character}
                      checked={selectedIds.has(character.id)}
                      onToggle={onToggle}
                    />
                  ))
                ) : (
                  <p className="text-xs text-ink-muted">Nenhum personagem encontrado.</p>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type ParticipantRowProps = {
  character: CharacterResponse;
  checked: boolean;
  highlighted?: boolean;
  onToggle: (id: string) => void;
};

function ParticipantRow({ character, checked, highlighted = false, onToggle }: ParticipantRowProps) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-2 rounded-editorial-control border px-2.5 py-2 text-sm transition ${
        highlighted ? "border-line-strong bg-surface-panel shadow-sm" : "border-line-subtle bg-surface-panel hover:border-line-strong hover:bg-surface-panel"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={() => onToggle(character.id)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong text-ink-primary"
      />
      <span className="min-w-0">
        <span className="block truncate font-medium text-ink-primary">{character.name}</span>
        {character.nickname || character.narrativeFunction ? (
          <span className="mt-0.5 block truncate text-xs text-ink-muted">
            {[character.nickname, character.narrativeFunction].filter(Boolean).join(" · ")}
          </span>
        ) : null}
      </span>
    </label>
  );
}

type ItemSelectorProps = {
  items: ItemResponse[] | undefined;
  characters: CharacterResponse[] | undefined;
  selectedIds: Set<string>;
  search: string;
  expanded: boolean;
  isLoading: boolean;
  isError: boolean;
  onSearchChange: (search: string) => void;
  onExpandedChange: (expanded: boolean) => void;
  onToggle: (id: string) => void;
};

function ItemSelector({
  items,
  characters,
  selectedIds,
  search,
  expanded,
  isLoading,
  isError,
  onSearchChange,
  onExpandedChange,
  onToggle,
}: ItemSelectorProps) {
  const characterNameById = new Map((characters ?? []).map((character) => [character.id, character.name]));
  const selectedItems = items?.filter((item) => selectedIds.has(item.id)) ?? [];
  const normalizedSearch = normalizeSearch(search);
  const otherItems = items?.filter((item) => {
    if (selectedIds.has(item.id)) {
      return false;
    }

    if (!normalizedSearch) {
      return true;
    }

    return itemMatchesSearch(item, normalizedSearch, characterNameById);
  }) ?? [];
  const selectedCount = selectedIds.size;
  const selectedSummary = selectedItems.map((item) => item.name).join(", ");

  return (
    <div className="rounded-editorial-control border border-line-subtle bg-surface-canvas p-3">
      <div className="grid gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Itens</h3>
          <p className="mt-1 text-xs text-ink-muted">{selectedCount} {selectedCount === 1 ? "selecionado" : "selecionados"}</p>
        </div>

        {selectedSummary ? (
          <p className="line-clamp-2 text-sm text-ink-muted">{selectedSummary}</p>
        ) : null}
      </div>

      <button
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? "Recolher lista de itens da cena" : "Expandir lista de itens da cena"}
        onClick={() => onExpandedChange(!expanded)}
        className="mt-3 flex min-h-9 w-full items-center justify-between gap-3 rounded-editorial-control border border-line-subtle bg-surface-panel px-3 py-2 text-left text-sm font-medium text-ink-primary transition hover:border-line-strong hover:bg-surface-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span>Gerenciar itens</span>
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 rotate-45 border-b-2 border-r-2 border-line-strong transition-transform ${
            expanded ? "rotate-45" : "-rotate-45"
          }`}
        />
      </button>

      {expanded ? (
        <div className="mt-3 grid gap-3">
          <label className="block text-xs">
            <span className="sr-only">Buscar item da cena</span>
            <input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar item..."
              className="min-h-9 w-full rounded-editorial-control border border-line-strong bg-surface-panel px-3 py-1.5 text-sm text-ink-primary outline-none transition focus:border-accent-primary focus-visible:ring-2 focus-visible:ring-focus"
            />
          </label>

          <div className="grid max-h-72 gap-3 overflow-y-auto pr-1">
            {isLoading ? <p className="text-xs text-ink-muted">Carregando lista...</p> : null}
            {isError ? <FeedbackMessage variant="error">Não foi possível carregar esta lista.</FeedbackMessage> : null}
            {!isLoading && !isError && items?.length === 0 ? <p className="text-xs text-ink-muted">Nenhum item cadastrado.</p> : null}

            {!isLoading && !isError && selectedItems.length > 0 ? (
              <div className="grid gap-1.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Selecionados</h4>
                {selectedItems.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    ownerName={item.currentOwnerCharacterId ? characterNameById.get(item.currentOwnerCharacterId) : undefined}
                    checked
                    onToggle={onToggle}
                    highlighted
                  />
                ))}
              </div>
            ) : null}

            {!isLoading && !isError && items && items.length > 0 ? (
              <div className="grid gap-1.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {selectedItems.length > 0 ? "Outros itens" : "Todos os itens"}
                </h4>
                {otherItems.length > 0 ? (
                  otherItems.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      ownerName={item.currentOwnerCharacterId ? characterNameById.get(item.currentOwnerCharacterId) : undefined}
                      checked={selectedIds.has(item.id)}
                      onToggle={onToggle}
                    />
                  ))
                ) : (
                  <p className="text-xs text-ink-muted">Nenhum item encontrado.</p>
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type ItemRowProps = {
  item: ItemResponse;
  ownerName?: string;
  checked: boolean;
  highlighted?: boolean;
  onToggle: (id: string) => void;
};

function ItemRow({ item, ownerName, checked, highlighted = false, onToggle }: ItemRowProps) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-2 rounded-editorial-control border px-2.5 py-2 text-sm transition ${
        highlighted ? "border-line-strong bg-surface-panel shadow-sm" : "border-line-subtle bg-surface-panel hover:border-line-strong hover:bg-surface-panel"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={() => onToggle(item.id)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong text-ink-primary"
      />
      <span className="min-w-0">
        <span className="block truncate font-medium text-ink-primary">{item.name}</span>
        {item.type || ownerName || item.origin || item.narrativeImportance ? (
          <span className="mt-0.5 block truncate text-xs text-ink-muted">
            {[item.type, ownerName, item.origin, item.narrativeImportance].filter(Boolean).join(" · ")}
          </span>
        ) : null}
      </span>
    </label>
  );
}

type PlanningTextareaProps = {
  label: string;
  value: string;
  placeholder: string;
  rows?: number;
  onChange: (value: string) => void;
};

function PlanningTextarea({ label, value, placeholder, rows = 2, onChange }: PlanningTextareaProps) {
  return (
    <label className="grid gap-1 text-xs">
      <span className="font-medium text-ink-muted">{label}</span>
      <Textarea
        value={value}
        rows={rows}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="resize-y bg-surface-panel text-sm text-ink-primary"
      />
    </label>
  );
}

type PlanningListStateProps = {
  isLoading: boolean;
  isError: boolean;
  isEmpty: boolean;
  emptyMessage: string;
};

function PlanningListState({ isLoading, isError, isEmpty, emptyMessage }: PlanningListStateProps) {
  if (isLoading) {
    return <p className="text-xs text-ink-muted">Carregando lista...</p>;
  }

  if (isError) {
    return <p className="text-xs text-status-error-text">Não foi possível carregar esta lista.</p>;
  }

  if (isEmpty) {
    return <p className="text-xs text-ink-muted">{emptyMessage}</p>;
  }

  return null;
}

function blankToNull(value: string) {
  const trimmedValue = value.trim();
  return trimmedValue ? trimmedValue : null;
}

function toggleId(ids: string[], id: string) {
  if (ids.includes(id)) {
    return ids.filter((currentId) => currentId !== id);
  }

  return [...ids, id];
}

function normalizeSearch(value: string) {
  return value.trim().toLocaleLowerCase();
}

function characterMatchesSearch(character: CharacterResponse, normalizedSearch: string) {
  return [character.name, character.nickname, character.narrativeFunction]
    .filter(Boolean)
    .some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
}

function itemMatchesSearch(
  item: ItemResponse,
  normalizedSearch: string,
  characterNameById: Map<string, string>
) {
  const ownerName = item.currentOwnerCharacterId ? characterNameById.get(item.currentOwnerCharacterId) : null;

  return [item.name, item.type, item.origin, item.narrativeImportance, ownerName]
    .filter(Boolean)
    .some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
}
