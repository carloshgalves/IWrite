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
import { Icon } from "@/components/ui/icon";
import { PageHeading } from "@/components/ui/page-heading";
import {
  useCreateLocation,
  useDeleteLocation,
  useLocations,
  useUpdateLocation,
} from "@/features/locations/api/locations-hooks";
import { LocationForm } from "@/features/locations/components/location-form";
import { LocationsList } from "@/features/locations/components/locations-list";
import type { LocationRequest, LocationResponse } from "@/features/locations/types";
import { ApiError } from "@/lib/api/client";

type LocationsPanelProps = {
  bookId: string;
};

type DetailMode = "empty" | "create" | "edit";

export function LocationsPanel({ bookId }: LocationsPanelProps) {
  const draftScope = useQueryClient().getQueryData<AuthenticatedSession>(SESSION_QUERY_KEY)?.draftScope;
  const locationsQuery = useLocations(bookId);
  const createMutation = useCreateLocation(bookId);
  const updateMutation = useUpdateLocation(bookId);
  const deleteMutation = useDeleteLocation(bookId);
  const [selectedLocation, setSelectedLocation] = useState<LocationResponse | null>(null);
  const [detailMode, setDetailMode] = useState<DetailMode>("empty");
  const currentDetail = useRef({ selectedLocation, detailMode });
  currentDetail.current = { selectedLocation, detailMode };
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [deleteSuccessMessage, setDeleteSuccessMessage] = useState<string | null>(null);
  const [confirmedProjection, setConfirmedProjection] = useState(false);
  useEffect(() => {
    if (draftScope && locationsQuery.error instanceof ApiError && [401, 403, 404].includes(locationsQuery.error.status)) {
      clearCatalogScrollPositions(draftScope, bookId, "location");
      clearCatalogScrollPositions(draftScope, bookId, "location-selection");
    }
  }, [draftScope, bookId, locationsQuery.error]);
  useEffect(() => {
    if (locationsQuery.data && !locationsQuery.isError && !locationsQuery.isFetching) setConfirmedProjection(true);
  }, [locationsQuery.data, locationsQuery.isError, locationsQuery.isFetching]);
  const formId = detailMode === "edit" ? selectedLocation?.id ?? null : detailMode === "create" ? "new" : null;
  const scrollKey = draftScope && formId ? catalogScrollKey(draftScope, bookId, "location", formId) : null;
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const scroll = useScrollRestoration<HTMLElement>(scrollKey, Boolean(scrollKey && readyKey === scrollKey && locationsQuery.data && !(locationsQuery.error instanceof ApiError && [401, 403, 404].includes(locationsQuery.error.status))));
  const generation = useRef(0);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !draftScope || !locationsQuery.data || locationsQuery.isError || locationsQuery.isFetching) return;
    restored.current = true;
    const selectedId = readActiveCatalogForm(draftScope, bookId, "location-selection");
    const previousSelection = locationsQuery.data.find(entry => entry.id === selectedId);
    if (previousSelection) setSelectedLocation(previousSelection);
    else if (selectedId) setActiveCatalogForm(draftScope, bookId, "location-selection", null);
    const active = readActiveCatalogForm(draftScope, bookId, "location");
    if (active === "new") { setDetailMode("create"); return; }
    const activeEntity = locationsQuery.data.find(item => item.id === active);
    if (activeEntity) { setSelectedLocation(activeEntity); setDetailMode("edit"); setActiveCatalogForm(draftScope, bookId, "location-selection", activeEntity.id); return; }
    const memoryId = findUnstoredEntity(draftScope, bookId, "location");
    if (memoryId === "new") { setDetailMode("create"); return; }
    const memoryEntity = locationsQuery.data.find(item => item.id === memoryId);
    if (memoryEntity) { setSelectedLocation(memoryEntity); setDetailMode("edit"); setActiveCatalogForm(draftScope, bookId, "location-selection", memoryEntity.id); return; }
    const drafts = listCatalogDrafts(draftScope, bookId, "location");
    for (const draft of drafts) {
      if (draft.entityId === "new") { setDetailMode("create"); return; }
      const entity = locationsQuery.data.find(item => item.id === draft.entityId);
      if (entity) { setSelectedLocation(entity); setDetailMode("edit"); setActiveCatalogForm(draftScope, bookId, "location-selection", entity.id); return; }
    }
  }, [draftScope, bookId, locationsQuery.data, locationsQuery.isError, locationsQuery.isFetching]);

  const activeMutation = detailMode === "edit" ? updateMutation : createMutation;
  const errorMessage = useMemo(() => getLocationErrorMessage(activeMutation.error), [activeMutation.error]);
  const deleteErrorMessage = useMemo(() => getLocationErrorMessage(deleteMutation.error), [deleteMutation.error]);

  function startCreate() {
    if (!confirmLeavingUnstored("location")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "location", "new");
    setDetailMode("create");
    setSuccessMessage(null);
    setDeleteSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    if (!deleteMutation.isPending) deleteMutation.reset();
  }

  function startEdit(location: LocationResponse) {
    if (deleteMutation.isPending && deleteMutation.variables === location.id) return;
    if (!confirmLeavingUnstored("location")) return;
    generation.current += 1;
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "location", location.id);
    if (draftScope) setActiveCatalogForm(draftScope, bookId, "location-selection", location.id);
    setSelectedLocation(location);
    setDetailMode("edit");
    setSuccessMessage(null);
    setDeleteSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    if (!deleteMutation.isPending) deleteMutation.reset();
  }

  function clearDetail() {
    if (!confirmLeavingUnstored("location")) return;
    generation.current += 1;
    if (detailMode === "create") {
      if (draftScope) setActiveCatalogForm(draftScope, bookId, "location", selectedLocation?.id ?? null);
      setDetailMode(selectedLocation ? "edit" : "empty");
    } else {
      if (draftScope) { setActiveCatalogForm(draftScope, bookId, "location", null); setActiveCatalogForm(draftScope, bookId, "location-selection", null); }
      setSelectedLocation(null);
      setDetailMode("empty");
    }
    setSuccessMessage(null);
    setDeleteSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    if (!deleteMutation.isPending) deleteMutation.reset();
  }

  function handleSubmit(payload: LocationRequest, onSaved: () => void) {
    if (createMutation.isPending || updateMutation.isPending) return;
    if (detailMode === "edit" && deleteMutation.isPending && deleteMutation.variables === selectedLocation?.id) return;
    const requestGeneration = generation.current;
    setSuccessMessage(null);
    setDeleteSuccessMessage(null);

    if (detailMode === "edit" && selectedLocation) {
      updateMutation.mutate(
        { locationId: selectedLocation.id, payload },
        {
          onSuccess: (location) => {
            onSaved();
            if (requestGeneration !== generation.current) return;
            setSelectedLocation(location);
            setSuccessMessage("Localização atualizada com sucesso.");
          },
        },
      );
      return;
    }

    createMutation.mutate(payload, {
      onSuccess: (location) => {
        onSaved();
        if (requestGeneration !== generation.current) return;
        if (draftScope) { setActiveCatalogForm(draftScope, bookId, "location", location.id); setActiveCatalogForm(draftScope, bookId, "location-selection", location.id); }
        setSelectedLocation(location);
        setDetailMode("edit");
        setSuccessMessage("Localização criada com sucesso.");
      },
    });
  }

  function handleDeleteLocation(location: LocationResponse) {
    if (deleteMutation.isPending || updateMutation.isPending || createMutation.isPending) return;
    if (!confirmLeavingUnstored("location")) return;
    const confirmed = window.confirm(`Excluir a localização "${location.name}"? Esta ação não pode ser desfeita.`);
    if (!confirmed) {
      return;
    }

    setSuccessMessage(null);
    setDeleteSuccessMessage(null);
    createMutation.reset();
    updateMutation.reset();
    deleteMutation.reset();

    const requestGeneration = generation.current;
    deleteMutation.mutate(location.id, {
      onSuccess: () => {
        const showSuccess = requestGeneration === generation.current;
        const current = currentDetail.current;
        if (current.selectedLocation?.id === location.id) {
          generation.current += 1;
          if (draftScope) {
            if (current.detailMode !== "create") setActiveCatalogForm(draftScope, bookId, "location", null);
            setActiveCatalogForm(draftScope, bookId, "location-selection", null);
          }
          setSelectedLocation(null);
          if (current.detailMode !== "create") setDetailMode("empty");
        }
        if (showSuccess) setDeleteSuccessMessage("Localização excluída com sucesso.");
      },
    });
  }

  return (
    <section ref={scroll.ref} onScroll={scroll.onScroll} className="h-full overflow-y-auto bg-surface-canvas p-4 text-ink-primary md:p-6">
      <div className="mx-auto grid max-w-6xl gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading icon="locations" title="Localizações" description="Organize os cenários e espaços narrativos deste livro." />

          <Button type="button" onClick={startCreate} disabled={!locationsQuery.data || updateMutation.isPending || deleteMutation.isPending || (locationsQuery.error instanceof ApiError && [401, 403, 404].includes(locationsQuery.error.status))}>
            <Icon name="plus" />Nova localização
          </Button>
        </header>

        {locationsQuery.isLoading ? <LoadingState label="Carregando localizações..." /> : null}

        {locationsQuery.isError ? (
          <ErrorState message="Não foi possível carregar as localizações. Verifique o backend e tente novamente." />
        ) : null}

        {successMessage || deleteSuccessMessage ? <FeedbackMessage variant="success">{successMessage || deleteSuccessMessage}</FeedbackMessage> : null}
        {deleteErrorMessage ? <ErrorState message={deleteErrorMessage} /> : null}

        {locationsQuery.data && (confirmedProjection || (!locationsQuery.isError && !locationsQuery.isFetching)) && !(locationsQuery.error instanceof ApiError && [401, 403, 404].includes(locationsQuery.error.status)) ? (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(280px,1fr)_minmax(0,2.2fr)]">
            <aside className="min-h-0 min-w-0">
              <LocationsList
                locations={locationsQuery.data}
                selectedLocationId={selectedLocation?.id ?? null}
                deletePendingLocationId={deleteMutation.isPending ? deleteMutation.variables ?? null : null}
                scrollKey={draftScope ? catalogScrollKey(draftScope, bookId, "location", "list") : null}
                onEditLocation={startEdit}
                onDeleteLocation={handleDeleteLocation}
              />
            </aside>

            <div className="min-w-0">
              {!selectedLocation ? (
                <EmptyState title="Selecione uma localização para visualizar ou editar." className="h-full" />
              ) : (
                <fieldset disabled={deleteMutation.isPending && deleteMutation.variables === selectedLocation.id} className="min-w-0">
                <LocationForm
                  onReady={() => setReadyKey(scrollKey)}
                  key={`${draftScope}:${bookId}:${selectedLocation?.id}`}
                  bookId={bookId}
                  draftScope={draftScope}
                  location={selectNewer(selectedLocation, locationsQuery.data)}
                  isPending={updateMutation.isPending}
                  errorMessage={getLocationErrorMessage(updateMutation.error)}
                  successMessage={successMessage}
                  onCancelEdit={clearDetail}
                  onSubmit={handleSubmit}
                />
                </fieldset>
              )}
            </div>
          </div>
        ) : null}
      </div>
      {detailMode === "create" && locationsQuery.data && !(locationsQuery.error instanceof ApiError && [401, 403, 404].includes(locationsQuery.error.status)) ? <LocationForm
        key={`${draftScope}:${bookId}:new`}
        creationModal
        bookId={bookId}
        draftScope={draftScope}
        location={null}
        isPending={createMutation.isPending}
        errorMessage={errorMessage}
        successMessage={null}
        onCancelEdit={clearDetail}
        onSubmit={handleSubmit}
      /> : null}
    </section>
  );
}

function getLocationErrorMessage(error: unknown) {
  if (!error) {
    return null;
  }

  if (error instanceof ApiError) {
    return error.message || "Não foi possível salvar a localização agora.";
  }

  return "Não foi possível salvar a localização. Verifique a API e tente novamente.";
}

function selectNewer<T extends { id: string; updatedAt: string }>(selected: T | null, items: T[]): T | null {
  const latest = items.find(item => item.id === selected?.id);
  return latest && selected && Date.parse(latest.updatedAt) > Date.parse(selected.updatedAt) ? latest : selected;
}
