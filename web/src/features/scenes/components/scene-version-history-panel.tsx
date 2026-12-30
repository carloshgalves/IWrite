import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { isSessionValidationPending, subscribeSessionValidation } from "@/features/auth/session-validation";
import { getSceneVersion, listSceneVersions } from "@/features/scenes/api/scenes-api";
import type { SceneVersionSource } from "@/features/scenes/types";
import { ApiError } from "@/lib/api/client";
import { queryKeys } from "@/lib/query/keys";

export type SceneVersionRestoreMode = "RESTORE" | "SAVE_AND_RESTORE" | "DISCARD_AND_RESTORE";

/** What became of an earlier restore of this scene, or that it is still running. */
export type SceneRestoreNoticeMessage = { variant: "info" | "success" | "error"; text: string };

type SceneVersionHistoryPanelProps = {
  sceneId: string;
  hasUnsavedContent: boolean;
  contentSaveInFlight: boolean;
  restoreDisabled: boolean;
  restorePending: boolean;
  restoreError: string | null;
  restoreNotice?: SceneRestoreNoticeMessage | null;
  onClose: () => void;
  onRestoreVersion: (versionId: string, mode: SceneVersionRestoreMode) => Promise<void>;
};

const sourceLabels: Record<SceneVersionSource, string> = {
  AUTO_SAVE: "Antes do salvamento automático",
  MANUAL_SAVE: "Salvamento manual",
  RESTORE_SAFETY: "Antes da restauração",
  DELETE_SAFETY: "Antes da exclusão",
};

function isAuthorizationFailure(error: unknown) {
  // Inaccessible scenes and books use 404 to keep access non-enumerable.
  return error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404);
}

export function SceneVersionHistoryPanel({
  sceneId,
  hasUnsavedContent,
  contentSaveInFlight,
  restoreDisabled,
  restorePending,
  restoreError,
  restoreNotice = null,
  onClose,
  onRestoreVersion,
}: SceneVersionHistoryPanelProps) {
  const defaultRetry = useQueryClient().getDefaultOptions().queries?.retry ?? 3;
  function retryHistoryQuery(failureCount: number, error: Error) {
    // Surface denial immediately, preserving the client's other retry behavior.
    if (isAuthorizationFailure(error)) return false;
    if (typeof defaultRetry === "function") return defaultRetry(failureCount, error);
    return defaultRetry === true || failureCount < (defaultRetry === false ? 0 : defaultRetry);
  }
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [restorePromptOpen, setRestorePromptOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [historyDenied, setHistoryDenied] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const promptId = useId();
  const restoreId = useId();
  const cancelId = useId();
  const closeId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let focused: HTMLElement | null = dialog.querySelector("button");
    // Like the catalog dialog, suspend the native top layer while a session/book
    // guard hides its ancestors. A modal must never escape access reconciliation.
    const ancestors: HTMLElement[] = [];
    for (let parent = dialog.parentElement; parent; parent = parent.parentElement) ancestors.push(parent);
    function syncVisibility() {
      if (!dialog) return;
      const suspended = ancestors.some(element => element.hidden || element.hasAttribute("inert"));
      if (suspended && dialog.open) {
        if (dialog.contains(document.activeElement)) focused = document.activeElement as HTMLElement;
        dialog.close();
      } else if (!suspended && !dialog.open) {
        dialog.showModal();
        focused?.focus({ preventScroll: true });
      }
    }
    const observer = new MutationObserver(syncVisibility);
    ancestors.forEach(element => observer.observe(element, { attributes: true, attributeFilter: ["hidden", "inert"] }));
    syncVisibility();
    return () => {
      observer.disconnect();
      dialog.close();
      if (previous?.isConnected && !previous.closest("[hidden], [inert]")) previous.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (restorePromptOpen) document.getElementById(cancelId)?.focus({ preventScroll: true });
  }, [restorePromptOpen, cancelId]);
  useEffect(() => {
    if (restorePromptOpen && !submitting && !restorePending && dialogRef.current?.open &&
        (document.activeElement === document.body || document.activeElement === dialogRef.current)) {
      document.getElementById(cancelId)?.focus({ preventScroll: true });
    }
  }, [hasUnsavedContent, restorePromptOpen, submitting, restorePending, cancelId]);
  const versionsQuery = useInfiniteQuery({
    queryKey: queryKeys.sceneVersions(sceneId),
    queryFn: ({ pageParam }) => listSceneVersions(sceneId, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasNext ? lastPage.page + 1 : undefined),
    refetchOnMount: "always",
    retry: retryHistoryQuery,
  });
  const detailQuery = useQuery({
    queryKey: selectedVersionId ? queryKeys.sceneVersion(sceneId, selectedVersionId) : ["scenes", sceneId, "versions", "empty"],
    queryFn: () => getSceneVersion(sceneId, selectedVersionId as string),
    enabled: Boolean(selectedVersionId),
    staleTime: 0,
    refetchOnMount: "always",
    retry: retryHistoryQuery,
  });
  const authorizationFailed = [versionsQuery, detailQuery].some(
    query => query.isFetchedAfterMount && isAuthorizationFailure(query.error)
  );
  // A denial applies to this whole history session, including other cached keys.
  // Only closing/reopening and completing fresh requests can recover access.
  const historyBlocked = historyDenied || authorizationFailed;
  useEffect(() => {
    if (authorizationFailed) setHistoryDenied(true);
  }, [authorizationFailed]);
  // A session check cancels reads in flight and refetches only the ones that prove access. Resume
  // the ones this opening still depends on, or the dialog stays blank with nothing to press.
  const validationPending = useSyncExternalStore(subscribeSessionValidation, isSessionValidationPending, () => false);
  const canResume = !validationPending && !historyBlocked;
  const listInterrupted = canResume && !versionsQuery.isFetchedAfterMount && versionsQuery.fetchStatus === "idle";
  const detailInterrupted = canResume && Boolean(selectedVersionId) &&
    !detailQuery.isFetchedAfterMount && detailQuery.fetchStatus === "idle";
  const { refetch: refetchVersions } = versionsQuery;
  const { refetch: refetchDetail } = detailQuery;
  useEffect(() => {
    if (listInterrupted) void refetchVersions({ cancelRefetch: false });
  }, [listInterrupted, refetchVersions]);
  useEffect(() => {
    if (detailInterrupted) void refetchDetail({ cancelRefetch: false });
  }, [detailInterrupted, refetchDetail]);
  // A failed older page says nothing about the pages this session already loaded.
  const olderPageFailed = !historyBlocked && versionsQuery.isFetchNextPageError;
  const canList = !historyBlocked && versionsQuery.isFetchedAfterMount && (versionsQuery.isSuccess || olderPageFailed);
  const versions = useMemo(() => canList && versionsQuery.data ? versionsQuery.data.pages.flatMap((page) => page.items) : [], [versionsQuery.data, canList]);
  const canPreview = canList && detailQuery.isSuccess && detailQuery.isFetchedAfterMount && detailQuery.data?.id === selectedVersionId;
  const canRestore = Boolean(selectedVersionId && canPreview &&
    !restoreDisabled && !restorePending && !submitting);

  useEffect(() => {
    if (!selectedVersionId && versions[0]) {
      setSelectedVersionId(versions[0].id);
    }
  }, [selectedVersionId, versions]);

  function handleRestore() {
    if (!selectedVersionId || !canRestore) {
      return;
    }

    setRestorePromptOpen(true);
  }

  function closeRestorePrompt() {
    setRestorePromptOpen(false);
    const origin = document.getElementById(restoreId) as HTMLButtonElement | null;
    (origin && !origin.disabled ? origin : document.getElementById(closeId))?.focus({ preventScroll: true });
  }

  async function confirmRestore(mode: SceneVersionRestoreMode) {
    if (!selectedVersionId || !canRestore || submittingRef.current ||
        (mode === "RESTORE" && hasUnsavedContent)) {
      return;
    }

    if (mode === "DISCARD_AND_RESTORE" && contentSaveInFlight) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onRestoreVersion(selectedVersionId, mode);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  /** Browsers may close a dialog without a cancelable event, as Chromium does on a repeated Escape. */
  function handleNativeClose() {
    const dialog = dialogRef.current;
    // A guard hiding the ancestors also closes it, and reopens it once access is confirmed.
    if (!dialog || dialog.open || dialog.closest("[hidden], [inert]")) return;
    if (restorePending || submittingRef.current) dialog.showModal();
    else onClose();
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const dialog = event.currentTarget;
    if (!dialog.open) return;
    // showModal makes the background inert, but native Tab can leave for browser
    // chrome. Wrap only the boundaries; keep interior traversal native. Read the
    // current DOM because preview readiness and restore choices change tab stops.
    // This panel's tab stops are buttons and explicitly focusable scroll regions.
    const stops = Array.from(dialog.querySelectorAll<HTMLElement>("button, [tabindex]"))
      .filter(element => element.tabIndex >= 0 && !element.matches(":disabled") && !element.closest("[hidden], [inert]"));
    const first = stops[0];
    const last = stops.at(-1);
    const boundary = event.shiftKey ? first : last;
    const destination = event.shiftKey ? last : first;
    if (destination && document.activeElement === boundary) {
      event.preventDefault();
      destination.focus();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onKeyDown={handleDialogKeyDown}
      onClose={handleNativeClose}
      onCancel={event => { event.preventDefault(); if (restorePending || submittingRef.current) return; if (restorePromptOpen) closeRestorePrompt(); else onClose(); }}
      className="fixed inset-4 m-auto h-[min(48rem,calc(100dvh-2rem))] max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-5xl overflow-hidden rounded-editorial-panel border border-line-subtle bg-surface-panel p-0 font-ui text-ink-primary shadow-editorial-raised backdrop:bg-[color-mix(in_srgb,var(--text-primary)_40%,transparent)]"
    >
      <section className="grid h-full min-w-0 grid-rows-[auto_minmax(0,1fr)]">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-4 py-4 md:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="font-editorial text-lg font-semibold text-ink-primary">Histórico da cena</h2>
            <p id={descriptionId} className="text-xs text-ink-muted">Versões recuperáveis do conteúdo textual.</p>
          </div>
          <Button id={closeId} type="button" variant="ghost" size="sm" onClick={onClose} disabled={restorePending || submitting}>
            Fechar
          </Button>
        </header>

        <div className="grid min-h-0 min-w-0 gap-4 overflow-y-auto p-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:p-5">
          <div role="region" aria-label="Versões da cena" tabIndex={0} className="max-h-64 min-h-0 min-w-0 overflow-y-auto rounded-editorial-control border border-line-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus md:max-h-none">
            {!historyBlocked && versionsQuery.isFetching && !canList ? <LoadingState label="Carregando histórico..." /> : null}
            {(versionsQuery.isError && !olderPageFailed && !versionsQuery.isFetching) || historyBlocked ? <ErrorState message="Não foi possível carregar o histórico." /> : null}
            {historyBlocked ? <p className="p-4 text-sm text-ink-muted">Feche e abra o histórico para verificar o acesso novamente.</p> : null}
            {versions.length === 0 && canList ? (
              <p className="p-4 text-sm text-ink-muted">Nenhuma versão salva ainda.</p>
            ) : null}
            {versions.map((version) => (
              <button
                key={version.id}
                type="button"
                aria-current={selectedVersionId === version.id ? "true" : undefined}
                disabled={restorePending || submitting}
                onClick={() => {
                  setSelectedVersionId(version.id);
                  setRestorePromptOpen(false);
                }}
                className={`block min-h-control w-full min-w-0 break-words border-b border-line-subtle p-3 text-left transition duration-editorial-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus motion-reduce:transition-none last:border-b-0 disabled:cursor-wait ${
                  selectedVersionId === version.id ? "bg-selection" : "bg-surface-panel hover:bg-surface-subtle"
                }`}
              >
                <p className="text-xs font-medium text-ink-muted">{sourceLabels[version.source]}</p>
                <p className="mt-1 text-sm font-semibold text-ink-primary">{new Date(version.createdAt).toLocaleString()}</p>
                <p className="mt-1 text-xs text-ink-muted">{version.wordCount} palavras</p>
                <p className="mt-2 max-h-16 overflow-hidden text-xs leading-5 text-ink-muted [overflow-wrap:anywhere]">
                  {version.contentTextPreview || "Sem texto de prévia."}
                </p>
              </button>
            ))}
            {canList && versionsQuery.hasNextPage ? (
              <div className="grid gap-2 border-t border-line-subtle p-3">
                {olderPageFailed && !versionsQuery.isFetchingNextPage ? (
                  <FeedbackMessage variant="error">Não foi possível carregar as versões anteriores.</FeedbackMessage>
                ) : null}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  onClick={() => void versionsQuery.fetchNextPage()}
                  disabled={versionsQuery.isFetchingNextPage}
                >
                  {versionsQuery.isFetchingNextPage ? "Carregando..." : "Carregar versões anteriores"}
                </Button>
              </div>
            ) : null}
          </div>

          <section className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto_auto] gap-3">
            <div>
              <h3 className="font-editorial text-base font-semibold text-ink-primary">Prévia</h3>
              <p className="text-xs text-ink-muted">A restauração substitui o conteúdo atual da cena.</p>
            </div>
            <div role="region" aria-label="Prévia da versão" tabIndex={0} aria-busy={detailQuery.isFetching} className="max-h-80 min-h-[16rem] min-w-0 overflow-y-auto whitespace-pre-wrap rounded-editorial-control border border-line-subtle bg-surface-canvas p-4 text-sm leading-7 text-ink-primary [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus md:max-h-none md:min-h-0">
              {!historyBlocked && detailQuery.isFetching && !canPreview ? "Carregando prévia..." : null}
              {detailQuery.isError && !detailQuery.isFetching ? "Não foi possível carregar esta versão." : null}
              {canPreview ? detailQuery.data.contentText || "Esta versão não tem texto simples." : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-h-6 min-w-0 break-words">
                {restoreError ? <FeedbackMessage variant="error">{restoreError}</FeedbackMessage>
                  : restoreNotice ? <FeedbackMessage variant={restoreNotice.variant}>{restoreNotice.text}</FeedbackMessage> : null}
                {restorePending ? <p role="status" aria-label="Estado da restauração" className="text-sm text-ink-muted">Restaurando...</p> : null}
              </div>
              <Button
                id={restoreId}
                type="button"
                onClick={handleRestore}
                disabled={!canRestore}
              >
                {restorePending ? "Restaurando..." : "Restaurar versão"}
              </Button>
            </div>
            {restorePromptOpen ? (
              <div role="group" aria-labelledby={promptId} className="min-w-0 rounded-editorial-control border border-status-warning-border bg-status-warning-surface p-3 text-status-warning-text">
                <p id={promptId} className="text-sm font-semibold">{hasUnsavedContent ? "Existem alterações locais não salvas." : "Restaurar esta versão?"}</p>
                <p className="mt-1 text-xs leading-5">
                  {hasUnsavedContent ? "Escolha como tratar o conteúdo atual antes de restaurar a versão selecionada." : "O conteúdo atual será preservado no histórico antes da troca."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {hasUnsavedContent ? <><Button type="button" size="sm" onClick={() => void confirmRestore("SAVE_AND_RESTORE")} disabled={!canRestore}>
                    Salvar alterações e restaurar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="border-status-error-border text-status-error-text hover:bg-status-error-surface"
                    onClick={() => void confirmRestore("DISCARD_AND_RESTORE")}
                    disabled={!canRestore || contentSaveInFlight}
                    title={
                      contentSaveInFlight
                        ? "Há um salvamento em andamento. Aguarde a conclusão antes de descartar alterações locais."
                        : undefined
                    }
                  >
                    Descartar alterações locais e restaurar
                  </Button>
                  {contentSaveInFlight ? (
                    <p className="basis-full text-xs leading-5">
                      Há um salvamento em andamento. Aguarde a conclusão antes de descartar alterações locais.
                    </p>
                  ) : null}</> : <Button type="button" size="sm" onClick={() => void confirmRestore("RESTORE")} disabled={!canRestore}>Confirmar restauração</Button>}
                  <Button
                    id={cancelId}
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={closeRestorePrompt}
                    disabled={restorePending || submitting}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </section>
    </dialog>
  );
}
