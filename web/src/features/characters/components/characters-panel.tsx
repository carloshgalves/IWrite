"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { catalogScrollKey, clearCatalogScrollPositions, readActiveCatalogForm, setActiveCatalogForm, useScrollRestoration } from "@/features/workspace/scene-scroll";
import { confirmLeavingUnstored, findUnstoredEntity } from "@/features/catalog/unstored-drafts";
import { listCatalogDrafts } from "@/features/catalog/catalog-drafts";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import type { AuthenticatedSession } from "@/features/auth/api/auth-api";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { CharacterForm } from "@/features/characters/components/character-form";
import { CharactersList } from "@/features/characters/components/characters-list";
import {
  useCharacters,
  useCreateCharacter,
  useDeleteCharacter,
  useUpdateCharacter,
} from "@/features/characters/api/characters-hooks";
import type { CharacterRequest, CharacterResponse } from "@/features/characters/types";
import { ApiError } from "@/lib/api/client";

type CharactersPanelProps = {
  bookId: string;
};

type DetailMode = "empty" | "edit";
const CHARACTER_SELECTION_KIND = "character-selection";

export function CharactersPanel({ bookId }: CharactersPanelProps) {
  const draftScope = useQueryClient().getQueryData<AuthenticatedSession>(SESSION_QUERY_KEY)?.draftScope;
  const charactersQuery = useCharacters(bookId);
  const createMutation = useCreateCharacter(bookId);
  const updateMutation = useUpdateCharacter(bookId);
  const deleteMutation = useDeleteCharacter(bookId);
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterResponse | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailMode, setDetailMode] = useState<DetailMode>("empty");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [confirmedProjection, setConfirmedProjection] = useState(false);
  useEffect(() => {
    if (draftScope && charactersQuery.error instanceof ApiError && [401, 403, 404].includes(charactersQuery.error.status)) {
      clearCatalogScrollPositions(draftScope, bookId, "character");
      clearCatalogScrollPositions(draftScope, bookId, CHARACTER_SELECTION_KIND);
    }
  }, [draftScope, bookId, charactersQuery.error]);
  useEffect(() => {
    if (charactersQuery.data && !charactersQuery.isError && !charactersQuery.isFetching) setConfirmedProjection(true);
  }, [charactersQuery.data, charactersQuery.isError, charactersQuery.isFetching]);
  const formId = detailMode === "edit" ? selectedCharacter?.id ?? null : createOpen ? "new" : null;
  const scrollKey = draftScope && formId ? catalogScrollKey(draftScope, bookId, "character", formId) : null;
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(true);
  const scroll = useScrollRestoration<HTMLElement>(scrollKey, Boolean(scrollKey && readyKey === scrollKey && sessionReady && charactersQuery.data && !(charactersQuery.error instanceof ApiError && [401, 403, 404].includes(charactersQuery.error.status))));
  useEffect(() => {
    const protectedRoot = scroll.ref.current?.closest<HTMLElement>("[data-session-protected]");
    if (!protectedRoot) return;
    const sync = () => setSessionReady(!protectedRoot.hasAttribute("inert") && !protectedRoot.hidden);
    const observer = new MutationObserver(sync);
    observer.observe(protectedRoot, { attributes: true, attributeFilter: ["inert", "hidden"] });
    sync();
    return () => observer.disconnect();
  }, [bookId, scroll.ref]);
  const generation = useRef(0);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !draftScope || !charactersQuery.data || charactersQuery.isError || charactersQuery.isFetching) return;
    restored.current = true;
    const selectedId = readActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND);
    const restoredSelection = charactersQuery.data.find(item => item.id === selectedId);
    if (restoredSelection) {
      setSelectedCharacter(restoredSelection);
      setDetailMode("edit");
    } else if (selectedId) {
      setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, null);
    }
    const active = readActiveCatalogForm(draftScope, bookId, "character");
    if (active === "new") { setCreateOpen(true); return; }
    const activeEntity = charactersQuery.data.find(item => item.id === active);
    if (activeEntity) { setSelectedCharacter(activeEntity); setDetailMode("edit"); setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, activeEntity.id); return; }
    const memoryId = findUnstoredEntity(draftScope, bookId, "character");
    if (memoryId === "new") { setCreateOpen(true); return; }
    const memoryEntity = charactersQuery.data.find(item => item.id === memoryId);
    if (memoryEntity) { setSelectedCharacter(memoryEntity); setDetailMode("edit"); setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, memoryEntity.id); return; }
    const drafts = listCatalogDrafts(draftScope, bookId, "character");
    for (const draft of drafts) {
      if (draft.entityId === "new") { setCreateOpen(true); return; }
      const entity = charactersQuery.data.find(item => item.id === draft.entityId);
      if (entity) { setSelectedCharacter(entity); setDetailMode("edit"); setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, entity.id); return; }
    }
  }, [draftScope, bookId, charactersQuery.data, charactersQuery.isError, charactersQuery.isFetching]);

  const errorMessage = useMemo(() => getCharacterErrorMessage(updateMutation.error), [updateMutation.error]);
  const createErrorMessage = useMemo(() => getCharacterErrorMessage(createMutation.error), [createMutation.error]);
  const deleteErrorMessage = useMemo(() => getCharacterErrorMessage(deleteMutation.error), [deleteMutation.error]);

  function startCreate() {
    if (!confirmLeavingUnstored("character")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", "new");
    setCreateOpen(true);
    setSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();
  }

  function startEdit(character: CharacterResponse) {
    if (!confirmLeavingUnstored("character")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", character.id);
    if (draftScope) setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, character.id);
    setSelectedCharacter(character);
    setDetailMode("edit");
    setSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();
  }

  function clearDetail() {
    if (!confirmLeavingUnstored("character")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", null);
    if (draftScope) setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, null);
    setSelectedCharacter(null);
    setDetailMode("empty");
    setSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();
  }

  function handleSubmit(payload: CharacterRequest, onSaved: () => void) {
    if (updateMutation.isPending) return;
    const requestGeneration = generation.current;
    setSuccessMessage(null);

    if (detailMode === "edit" && selectedCharacter) {
      updateMutation.mutate(
        { characterId: selectedCharacter.id, payload },
        {
          onSuccess: (character) => {
            onSaved();
            if (requestGeneration !== generation.current) return;
            setSelectedCharacter(character);
            setSuccessMessage("Personagem atualizado com sucesso.");
          },
        },
      );
      return;
    }

  }

  function handleCreate(payload: CharacterRequest, onSaved: () => void) {
    if (createMutation.isPending) return;
    const requestGeneration = generation.current;
    createMutation.mutate(payload, {
      onSuccess: (character) => {
        onSaved();
        if (requestGeneration !== generation.current) return;
        if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", character.id);
        if (draftScope) setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, character.id);
        setCreateOpen(false);
        setSelectedCharacter(character);
        setDetailMode("edit");
        setSuccessMessage("Personagem criado com sucesso.");
      },
    });
  }

  function closeCreate() {
    if (createMutation.isPending || !confirmLeavingUnstored("character")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", selectedCharacter?.id ?? null);
    setCreateOpen(false);
    createMutation.reset();
  }

  function handleDeleteCharacter(character: CharacterResponse) {
    if (deleteMutation.isPending || updateMutation.isPending) return;
    if (!confirmLeavingUnstored("character")) return;
    const confirmed = window.confirm(`Excluir o personagem "${character.name}"? Esta ação não pode ser desfeita.`);
    if (!confirmed) {
      return;
    }

    setSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();

    const requestGeneration = generation.current;
    deleteMutation.mutate(character.id, {
      onSuccess: () => {
        if (requestGeneration !== generation.current) return;
        if (selectedCharacter?.id === character.id) {
          generation.current += 1;
          if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", null);
          if (draftScope) setActiveCatalogForm(draftScope, bookId, CHARACTER_SELECTION_KIND, null);
          setSelectedCharacter(null);
          setDetailMode("empty");
        }
        setSuccessMessage("Personagem excluído com sucesso.");
      },
    });
  }

  return (
    <section ref={scroll.ref} onScroll={scroll.onScroll} className="h-full overflow-y-auto bg-surface-canvas p-4 text-ink-primary md:p-6">
      <div className="mx-auto grid max-w-6xl gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-editorial text-2xl font-semibold text-ink-primary"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-6 w-6"><circle cx="9" cy="7" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 12a6 6 0 0 1 3 6v3" /></svg>Personagens</h1>
            <p className="mt-1 text-sm text-ink-muted">Organize o elenco narrativo deste livro.</p>
          </div>

          <Button type="button" onClick={startCreate} disabled={!charactersQuery.data || (charactersQuery.error instanceof ApiError && [401, 403, 404].includes(charactersQuery.error.status)) || updateMutation.isPending || deleteMutation.isPending}>
            Novo personagem
          </Button>
        </header>

        {charactersQuery.isLoading ? <LoadingState label="Carregando personagens..." /> : null}

        {charactersQuery.isError ? (
          <ErrorState message="Não foi possível carregar os personagens. Verifique o backend e tente novamente." />
        ) : null}

        {deleteErrorMessage ? <ErrorState message={deleteErrorMessage} /> : null}
        {successMessage ? <FeedbackMessage variant="success">{successMessage}</FeedbackMessage> : null}

        {charactersQuery.data && (confirmedProjection || (!charactersQuery.isError && !charactersQuery.isFetching)) && !(charactersQuery.error instanceof ApiError && [401, 403, 404].includes(charactersQuery.error.status)) ? (
          <div className="grid min-h-[calc(100vh-180px)] gap-4 lg:grid-cols-[minmax(280px,1fr)_minmax(0,2.2fr)]">
            <aside className="min-h-0 min-w-0">
              <CharactersList
                characters={charactersQuery.data}
                selectedCharacterId={detailMode === "edit" ? selectedCharacter?.id ?? null : null}
                deletePendingCharacterId={deleteMutation.isPending ? deleteMutation.variables ?? null : null}
                scrollKey={draftScope ? catalogScrollKey(draftScope, bookId, "character", "list") : null}
                onEditCharacter={startEdit}
                onDeleteCharacter={handleDeleteCharacter}
              />
            </aside>

            <div className="min-w-0">
              {detailMode === "empty" ? (
                <EmptyState title="Selecione um personagem para visualizar ou editar." className="h-full" />
              ) : (
                <CharacterForm
                  onReady={() => setReadyKey(scrollKey)}
                  key={`${draftScope}:${bookId}:${detailMode === "edit" ? selectedCharacter?.id : "new"}`}
                  bookId={bookId}
                  draftScope={draftScope}
                  character={detailMode === "edit" ? selectNewer(selectedCharacter, charactersQuery.data) : null}
                  isPending={updateMutation.isPending}
                  errorMessage={errorMessage}
                  successMessage={successMessage}
                  onCancelEdit={clearDetail}
                  onSubmit={handleSubmit}
                />
              )}
            </div>
          </div>
        ) : null}
      </div>
      {createOpen && charactersQuery.data && !(charactersQuery.error instanceof ApiError && [401, 403, 404].includes(charactersQuery.error.status)) ? <CharacterForm
        onReady={() => setReadyKey(scrollKey)}
        key={`${draftScope}:${bookId}:new`}
        creationModal
        bookId={bookId}
        draftScope={draftScope}
        character={null}
        isPending={createMutation.isPending}
        errorMessage={createErrorMessage}
        successMessage={null}
        onCancelEdit={closeCreate}
        onSubmit={handleCreate}
      /> : null}
    </section>
  );
}

function getCharacterErrorMessage(error: unknown) {
  if (!error) {
    return null;
  }

  if (error instanceof ApiError) {
    if (error.status === 409) return "Conflito ao salvar. Seu rascunho foi preservado; revise a versão atual antes de tentar novamente.";
    return error.message || "Não foi possível salvar o personagem agora.";
  }

  return "Não foi possível salvar o personagem. Verifique a API e tente novamente.";
}

function selectNewer<T extends { id: string; updatedAt: string }>(selected: T | null, items: T[]): T | null {
  const latest = items.find(item => item.id === selected?.id);
  return latest && selected && Date.parse(latest.updatedAt) > Date.parse(selected.updatedAt) ? latest : selected;
}
