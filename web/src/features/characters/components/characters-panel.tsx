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

type DetailMode = "empty" | "create" | "edit";

export function CharactersPanel({ bookId }: CharactersPanelProps) {
  const draftScope = useQueryClient().getQueryData<AuthenticatedSession>(SESSION_QUERY_KEY)?.draftScope;
  const charactersQuery = useCharacters(bookId);
  const createMutation = useCreateCharacter(bookId);
  const updateMutation = useUpdateCharacter(bookId);
  const deleteMutation = useDeleteCharacter(bookId);
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterResponse | null>(null);
  const [detailMode, setDetailMode] = useState<DetailMode>("empty");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [confirmedProjection, setConfirmedProjection] = useState(false);
  useEffect(() => {
    if (draftScope && charactersQuery.error instanceof ApiError && [401, 403, 404].includes(charactersQuery.error.status)) {
      clearCatalogScrollPositions(draftScope, bookId, "character");
    }
  }, [draftScope, bookId, charactersQuery.error]);
  useEffect(() => {
    if (charactersQuery.data && !charactersQuery.isError && !charactersQuery.isFetching) setConfirmedProjection(true);
  }, [charactersQuery.data, charactersQuery.isError, charactersQuery.isFetching]);
  const formId = detailMode === "edit" ? selectedCharacter?.id ?? null : detailMode === "create" ? "new" : null;
  const scrollKey = draftScope && formId ? catalogScrollKey(draftScope, bookId, "character", formId) : null;
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const scroll = useScrollRestoration<HTMLElement>(scrollKey, Boolean(scrollKey && readyKey === scrollKey && charactersQuery.data && !(charactersQuery.error instanceof ApiError && [401, 403, 404].includes(charactersQuery.error.status))));
  const generation = useRef(0);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !draftScope || !charactersQuery.data || charactersQuery.isError || charactersQuery.isFetching) return;
    restored.current = true;
    const active = readActiveCatalogForm(draftScope, bookId, "character");
    if (active === "new") { setDetailMode("create"); return; }
    const activeEntity = charactersQuery.data.find(item => item.id === active);
    if (activeEntity) { setSelectedCharacter(activeEntity); setDetailMode("edit"); return; }
    const memoryId = findUnstoredEntity(draftScope, bookId, "character");
    if (memoryId === "new") { setDetailMode("create"); return; }
    const memoryEntity = charactersQuery.data.find(item => item.id === memoryId);
    if (memoryEntity) { setSelectedCharacter(memoryEntity); setDetailMode("edit"); return; }
    const drafts = listCatalogDrafts(draftScope, bookId, "character");
    for (const draft of drafts) {
      if (draft.entityId === "new") { setDetailMode("create"); return; }
      const entity = charactersQuery.data.find(item => item.id === draft.entityId);
      if (entity) { setSelectedCharacter(entity); setDetailMode("edit"); return; }
    }
  }, [draftScope, bookId, charactersQuery.data, charactersQuery.isError, charactersQuery.isFetching]);

  const activeMutation = detailMode === "edit" ? updateMutation : createMutation;
  const errorMessage = useMemo(() => getCharacterErrorMessage(activeMutation.error), [activeMutation.error]);
  const deleteErrorMessage = useMemo(() => getCharacterErrorMessage(deleteMutation.error), [deleteMutation.error]);

  function startCreate() {
    if (!confirmLeavingUnstored("character")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", "new");
    setSelectedCharacter(null);
    setDetailMode("create");
    setSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();
  }

  function startEdit(character: CharacterResponse) {
    if (!confirmLeavingUnstored("character")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", character.id);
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
    setSelectedCharacter(null);
    setDetailMode("empty");
    setSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();
  }

  function handleSubmit(payload: CharacterRequest, onSaved: () => void) {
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

    createMutation.mutate(payload, {
      onSuccess: (character) => {
        onSaved();
        if (requestGeneration !== generation.current) return;
        if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", character.id);
        setSelectedCharacter(character);
        setDetailMode("edit");
        setSuccessMessage("Personagem criado com sucesso.");
      },
    });
  }

  function handleDeleteCharacter(character: CharacterResponse) {
    if (!confirmLeavingUnstored("character")) return;
    const confirmed = window.confirm(`Excluir o personagem "${character.name}"? Esta ação não pode ser desfeita.`);
    if (!confirmed) {
      return;
    }

    setSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();

    deleteMutation.mutate(character.id, {
      onSuccess: () => {
        if (selectedCharacter?.id === character.id) {
          generation.current += 1;
          if (draftScope) setActiveCatalogForm(draftScope, bookId, "character", null);
          setSelectedCharacter(null);
          setDetailMode("empty");
        }
        setSuccessMessage("Personagem excluído com sucesso.");
      },
    });
  }

  return (
    <section ref={scroll.ref} onScroll={scroll.onScroll} className="h-full overflow-y-auto bg-zinc-50 p-4 md:p-6">
      <div className="mx-auto grid max-w-6xl gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-zinc-950">Personagens</h1>
            <p className="mt-1 text-sm text-zinc-500">Organize o elenco narrativo deste livro.</p>
          </div>

          <Button type="button" variant="secondary" onClick={startCreate}>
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
          <div className="grid min-h-[calc(100vh-180px)] gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
            <aside className="min-h-0 min-w-0 lg:max-w-[340px]">
              <CharactersList
                characters={charactersQuery.data}
                selectedCharacterId={detailMode === "edit" ? selectedCharacter?.id ?? null : null}
                deletePendingCharacterId={deleteMutation.variables ?? null}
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
                  isPending={activeMutation.isPending}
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
    </section>
  );
}

function getCharacterErrorMessage(error: unknown) {
  if (!error) {
    return null;
  }

  if (error instanceof ApiError) {
    return error.message || "Não foi possível salvar o personagem agora.";
  }

  return "Não foi possível salvar o personagem. Verifique a API e tente novamente.";
}

function selectNewer<T extends { id: string; updatedAt: string }>(selected: T | null, items: T[]): T | null {
  const latest = items.find(item => item.id === selected?.id);
  return latest && selected && Date.parse(latest.updatedAt) > Date.parse(selected.updatedAt) ? latest : selected;
}
