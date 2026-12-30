"use client";

import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isSessionValidationCurrent, isSessionValidationPending, onceSessionValidated, sessionValidationGeneration, subscribeSessionValidation } from "@/features/auth/session-validation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { SceneLocalPlaceholder } from "@/features/workspace/components/workspace-local-placeholder";
import { deleteScene, getScene, restoreSceneVersion, updateScene, updateSceneContent } from "@/features/scenes/api/scenes-api";
import {
  SceneAiAnalysisPanel,
  type SceneContentSyncState,
} from "@/features/scenes/components/scene-ai-analysis-panel";
import { AiAvailability } from "@/features/scenes/components/ai-availability";
import { SceneContentEditor } from "@/features/scenes/components/scene-content-editor";
import { SceneEditorHeader, type ContentSaveStatus } from "@/features/scenes/components/scene-editor-header";
import { SceneEmptyState } from "@/features/scenes/components/scene-empty-state";
import { SceneMetadataForm } from "@/features/scenes/components/scene-metadata-form";
import { ScenePlanningPanel } from "@/features/scenes/components/scene-planning-panel";
import { SceneVersionHistoryPanel, type SceneRestoreNoticeMessage, type SceneVersionRestoreMode } from "@/features/scenes/components/scene-version-history-panel";
import { applySceneMutationResponse, updateSceneProjection } from "@/features/scenes/cache/apply-scene-mutation-response";
import type { Scene, SceneStatus, SceneVersionSource } from "@/features/scenes/types";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import type { AuthenticatedSession } from "@/features/auth/api/auth-api";
import { ApiError } from "@/lib/api/client";
import { clearSceneDrafts, draftEpoch, listDrafts, removeDraft, writeDraft, type LocalDraft } from "@/features/scenes/drafts/draft-store";
import { clearRestoreNotice, readRestoreNotice, settleRestoreNotice, startRestoreNotice, subscribeRestoreNotice, type RestoreNotice, type RestoreOutcome } from "@/features/scenes/restore-notice";
import { waitWithinRestoreTimeout } from "@/features/scenes/restore-timeout";
import { DraftRecoveryPanel } from "@/features/scenes/drafts/draft-recovery-panel";
import { PrepareOfflineScene } from "@/features/offline/prepare-offline-scene";
import type { Book } from "@/features/books/types";
import { trackEvent } from "@/lib/analytics/analytics";
import { queryKeys } from "@/lib/query/keys";
import { useSceneScrollRestoration } from "@/features/workspace/scene-scroll";

const SCENE_STATUSES: SceneStatus[] = ["IDEA", "PLANNED", "DRAFT", "WRITTEN", "REVISED", "FINAL"];
const METADATA_FORM_ID = "scene-metadata-form";
const PLANNING_FORM_ID = "scene-planning-form";
const CONTENT_AUTOSAVE_DELAY_MS = 1200;
const PLANNING_PANEL_STORAGE_KEY = "iwrite.scenePlanningPanelOpen";
// Both need the author to look at the scene first; where to look depends on what the new read shows.
const RESTORE_TIMED_OUT = "O servidor não respondeu a tempo, e o resultado não pôde ser confirmado.";
const RESTORE_CONFLICT = "A cena mudou no servidor, e a versão não foi restaurada.";

type SceneEditorProps = {
  bookId: string;
  sceneId: string | null;
  /**
   * MUTATE_MANUSCRIPT_STRUCTURE for this book. Scene metadata and deletion are structure mutations,
   * so without it the header and the metadata form are read-only.
   */
  canMutateStructure: boolean;
  canRequestAnalysis?: boolean;
  isFocusMode?: boolean;
  onEnterFocusMode?: () => void;
  onExitFocusMode?: () => void;
  onSceneDeleted: () => void;
  planningPanelOpenIntent?: PlanningPanelOpenIntent | null;
};

type SaveContentVariables = {
  targetSceneId: string;
  contentJson: string;
  contentText: string;
  source: SceneVersionSource;
  expectedContentRevision: number;
  operationId: string;
};

type RestoreVersionVariables = {
  targetSceneId: string;
  versionId: string;
  expectedContentRevision: number;
  operationId: string;
};

// Validate the coherent content snapshot before TanStack marks a mutation successful.
// A transport success with an incomplete response must not confirm text or delete its draft.
function requireContentMutationResponse(response: Scene, sceneId: string, expectedRevision: number): Scene {
  if (!response || response.id !== sceneId ||
      !Number.isSafeInteger(response.contentRevision) || response.contentRevision < expectedRevision ||
      !(response.contentJson === null || typeof response.contentJson === "string") ||
      !(response.contentText === null || typeof response.contentText === "string") ||
      !Number.isSafeInteger(response.wordCount) || response.wordCount < 0) {
    throw new Error("Não foi possível confirmar o conteúdo retornado pelo servidor.");
  }
  return response;
}

type PersistedContentSnapshot = {
  sceneId: string;
  contentJson: string;
  contentText: string;
  contentRevision: number;
  wordCount: number;
  updatedAt: string;
  sourceScene: Scene;
};

export type PlanningPanelOpenIntent = {
  sceneId: string;
  requestId: number;
};

export function SceneEditor({
  bookId,
  sceneId,
  canMutateStructure,
  canRequestAnalysis = false,
  isFocusMode = false,
  onEnterFocusMode,
  onExitFocusMode,
  onSceneDeleted,
  planningPanelOpenIntent = null,
}: SceneEditorProps) {
  const queryClient = useQueryClient();
  const draftScope = queryClient.getQueryData<AuthenticatedSession>(SESSION_QUERY_KEY)?.draftScope;
  const activeDraftRef = useRef<LocalDraft | null>(null);
  const recoveredSourceRef = useRef<LocalDraft | null>(null);
  const draftEpochRef = useRef(draftEpoch());
  const [recoverableDrafts, setRecoverableDrafts] = useState<LocalDraft[]>([]);
  const [localStorageFailed, setLocalStorageFailed] = useState(false);
  const activeSceneIdRef = useRef<string | null>(sceneId);
  const loadedSceneIdRef = useRef<string | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const validationPending = useSyncExternalStore(subscribeSessionValidation, isSessionValidationPending, () => false);
  const wasValidationPending = useRef(false);
  const resumeAutosaveRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (wasValidationPending.current && !validationPending) resumeAutosaveRef.current();
    wasValidationPending.current = validationPending;
  }, [validationPending]);
  const autosaveGenerationRef = useRef(0);
  const contentSavePendingRef = useRef(false);
  const contentSavePromiseRef = useRef<Promise<Scene | null> | null>(null);
  const currentContentJsonRef = useRef("");
  const currentContentTextRef = useRef("");
  const lastSavedContentJsonRef = useRef("");
  const lastSavedContentTextRef = useRef("");
  const contentRevisionRef = useRef(0);
  const pendingRemoteContentRef = useRef<PersistedContentSnapshot | null>(null);
  const consumedPlanningOpenRequestIdRef = useRef<number | null>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [status, setStatus] = useState<SceneStatus>("IDEA");
  const acceptedMetadataRef = useRef<{ title: string; summary: string; status: SceneStatus } | null>(null);
  const [contentJson, setContentJson] = useState("");
  const [contentText, setContentText] = useState("");
  const [lastSavedContentJson, setLastSavedContentJson] = useState("");
  const [lastSavedContentText, setLastSavedContentText] = useState("");
  const [acceptedContentRevision, setAcceptedContentRevision] = useState<number | null>(null);
  const [pendingRemoteContentRevision, setPendingRemoteContentRevision] = useState<number | null>(null);
  const [loadedSceneId, setLoadedSceneId] = useState<string | null>(null);
  const [isPlanningPanelOpen, setIsPlanningPanelOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [editorContentVersion, setEditorContentVersion] = useState(0);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreWorkflowPending, setRestoreWorkflowPending] = useState(false);
  const restoreWorkflowRef = useRef<symbol | null>(null);
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const sceneRestoreNotice = useSyncExternalStore(
    subscribeRestoreNotice,
    () => sceneId ? readRestoreNotice(draftScope ?? "", bookId, sceneId) : null,
    () => null
  );
  // While this editor still runs the restore, its own progress and result are what the author sees.
  const restoreNotice = restoreWorkflowPending ? null : sceneRestoreNotice;
  const restoreRunningElsewhere = restoreNotice?.outcome === "running";
  const shellScroll = useSceneScrollRestoration<HTMLElement>(
    bookId,
    sceneId,
    "scene-shell",
    loadedSceneId === sceneId && acceptedContentRevision !== null ? sceneId : null
  );

  const sceneQuery = useQuery({
    queryKey: sceneId ? queryKeys.scene(sceneId) : ["scenes", "empty"],
    queryFn: () => getScene(sceneId as string),
    enabled: Boolean(sceneId),
  });

  /**
   * The effective authority over this scene's canonical text, as the backend resolved it with the same
   * rule its save applies. Deriving it here from book-scoped eligibility would duplicate the server's
   * resource-scoped decision in the browser and offer an editor for a save that is always refused.
   *
   * Only a currently successful projection answers: a failed refetch keeps the previous `data` in the
   * cache, and that stale grant is no longer something the server has confirmed. Read-only until the
   * loaded scene is this scene: a control that turns out to be unauthorized is worse than one that
   * appears a moment late, and the server authorizes every request again anyway.
   */
  const projectedScene = sceneQuery.isSuccess ? sceneQuery.data : undefined;
  const canEditContent = projectedScene?.id === sceneId && projectedScene.canEditContent === true;

  /**
   * Content, revision and authority do not share a clock, so every writer of this cache applies the
   * same rule: a mutation response reconciles the text it just wrote and may narrow the authority,
   * never widen one a newer projection has withdrawn.
   */
  const applyMutationResponse = useCallback(
    (savedScene: Scene) => applySceneMutationResponse(queryClient, savedScene),
    [queryClient]
  );

  const metadataMutation = useMutation({
    mutationFn: () =>
      updateScene(sceneId as string, {
        title: title.trim(),
        summary: summary.trim(),
        status,
      }),
    onSuccess: (scene) => {
      applyMutationResponse(scene);
      void queryClient.invalidateQueries({ queryKey: queryKeys.outline(bookId) });
    },
  });
  const resetMetadataMutation = metadataMutation.reset;

  const contentMutation = useMutation({
    mutationFn: async ({ targetSceneId, contentJson, contentText, source, expectedContentRevision, operationId }: SaveContentVariables) =>
      requireContentMutationResponse(await updateSceneContent(targetSceneId, {
        contentText,
        contentJson,
        source,
        expectedContentRevision,
        operationId,
      }), targetSceneId, expectedContentRevision),
  });
  const resetContentMutation = contentMutation.reset;

  const restoreMutation = useMutation({
    mutationFn: async ({ targetSceneId, versionId, expectedContentRevision, operationId }: RestoreVersionVariables) =>
      requireContentMutationResponse(await restoreSceneVersion(targetSceneId, versionId, {
        expectedContentRevision,
        operationId,
      }), targetSceneId, expectedContentRevision),
  });
  const resetRestoreMutation = restoreMutation.reset;

  const deleteMutation = useMutation({
    mutationFn: () => deleteScene(sceneId as string),
    onSuccess: () => {
      if (sceneId) {
        queryClient.removeQueries({ queryKey: queryKeys.scene(sceneId) });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.outline(bookId) });
      onSceneDeleted();
    },
  });

  const clearPendingAutosave = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  }, []);

  const cancelQueuedAutosaves = useCallback(() => {
    autosaveGenerationRef.current += 1;
    clearPendingAutosave();
  }, [clearPendingAutosave]);

  /**
   * The authority as currently projected, read from the same query the surface reads. A save dispatched
   * from a timer must ask again here instead of trusting the closure that scheduled it or the last
   * render: the withdrawal can land after the timer was armed and before React re-renders.
   */
  const hasCurrentContentAuthority = useCallback(
    (targetSceneId: string) => {
      const queryState = queryClient.getQueryState<Scene>(queryKeys.scene(targetSceneId));
      return queryState?.status === "success" && queryState.data?.id === targetSceneId && queryState.data.canEditContent === true;
    },
    [queryClient]
  );

  const hasPendingNewerRemoteContent = useCallback((targetSceneId: string) => {
    const pendingSnapshot = pendingRemoteContentRef.current;
    return Boolean(
      pendingSnapshot &&
      pendingSnapshot.sceneId === targetSceneId &&
      pendingSnapshot.contentRevision > contentRevisionRef.current
    );
  }, []);

  const acceptContentRevision = useCallback((contentRevision: number) => {
    if (loadedSceneIdRef.current === activeSceneIdRef.current && contentRevision < contentRevisionRef.current) {
      return false;
    }

    contentRevisionRef.current = contentRevision;
    setAcceptedContentRevision(contentRevision);
    return true;
  }, []);

  const clearPendingRemoteContent = useCallback(() => {
    pendingRemoteContentRef.current = null;
    setPendingRemoteContentRevision(null);
  }, []);

  const reconcilePendingRemoteContent = useCallback(() => {
    const pendingSnapshot = pendingRemoteContentRef.current;
    if (!pendingSnapshot || pendingSnapshot.sceneId !== activeSceneIdRef.current) {
      return false;
    }

    if (pendingSnapshot.contentRevision <= contentRevisionRef.current) {
      clearPendingRemoteContent();
      return false;
    }

    if (contentSavePendingRef.current || contentSavePromiseRef.current !== null) {
      setPendingRemoteContentRevision(pendingSnapshot.contentRevision);
      return false;
    }

    const pendingMatchesVisibleContent =
      pendingSnapshot.contentJson === currentContentJsonRef.current &&
      pendingSnapshot.contentText === currentContentTextRef.current;
    const localContentIsClean =
      currentContentJsonRef.current === lastSavedContentJsonRef.current &&
      currentContentTextRef.current === lastSavedContentTextRef.current;

    if (!pendingMatchesVisibleContent && !localContentIsClean) {
      setPendingRemoteContentRevision(pendingSnapshot.contentRevision);
      return false;
    }

    cancelQueuedAutosaves();
    if (pendingMatchesVisibleContent) {
      if (activeDraftRef.current) removeDraft(activeDraftRef.current);
      activeDraftRef.current = null;
      setLocalStorageFailed(false);
      lastSavedContentJsonRef.current = pendingSnapshot.contentJson;
      lastSavedContentTextRef.current = pendingSnapshot.contentText;
      setLastSavedContentJson(pendingSnapshot.contentJson);
      setLastSavedContentText(pendingSnapshot.contentText);
    } else {
      currentContentJsonRef.current = pendingSnapshot.contentJson;
      currentContentTextRef.current = pendingSnapshot.contentText;
      lastSavedContentJsonRef.current = pendingSnapshot.contentJson;
      lastSavedContentTextRef.current = pendingSnapshot.contentText;
      setContentJson(pendingSnapshot.contentJson);
      setContentText(pendingSnapshot.contentText);
      setLastSavedContentJson(pendingSnapshot.contentJson);
      setLastSavedContentText(pendingSnapshot.contentText);
      setEditorContentVersion((version) => version + 1);
    }

    acceptContentRevision(pendingSnapshot.contentRevision);
    // Reconciling text is not a permission refresh, so this write obeys the same rule every other
    // writer of the shared cache does: while the projection is not currently successful it is
    // refused, instead of returning the query to success on a grant nothing has confirmed since.
    // The revision the surface accepted above is kept either way, so refusing the write costs the
    // ordering nothing and the next successful fetch carries the same text back.
    updateSceneProjection(queryClient, pendingSnapshot.sceneId, (cachedScene) => {
      const sceneToUpdate = cachedScene ?? pendingSnapshot.sourceScene;
      if (sceneToUpdate.id !== pendingSnapshot.sceneId || sceneToUpdate.contentRevision > pendingSnapshot.contentRevision) {
        return sceneToUpdate;
      }

      return {
        ...sceneToUpdate,
        contentJson: pendingSnapshot.contentJson,
        contentText: pendingSnapshot.contentText,
        contentRevision: pendingSnapshot.contentRevision,
        wordCount: pendingSnapshot.wordCount,
        updatedAt: pendingSnapshot.updatedAt,
      };
    });
    resetContentMutation();
    clearPendingRemoteContent();
    return true;
  }, [acceptContentRevision, cancelQueuedAutosaves, clearPendingRemoteContent, queryClient, resetContentMutation]);

  useEffect(() => {
    contentSavePendingRef.current = contentMutation.isPending;
    if (!contentMutation.isPending) {
      reconcilePendingRemoteContent();
    }
  }, [contentMutation.isPending, reconcilePendingRemoteContent]);

  useEffect(() => {
    const storedValue = window.localStorage.getItem(PLANNING_PANEL_STORAGE_KEY);
    if (storedValue === "true") {
      setIsPlanningPanelOpen(true);
    }
    if (storedValue === "false") {
      setIsPlanningPanelOpen(false);
    }
  }, []);

  useEffect(() => {
    if (!sceneId || !planningPanelOpenIntent) {
      return;
    }

    if (planningPanelOpenIntent.sceneId !== sceneId) {
      return;
    }

    if (consumedPlanningOpenRequestIdRef.current === planningPanelOpenIntent.requestId) {
      return;
    }

    consumedPlanningOpenRequestIdRef.current = planningPanelOpenIntent.requestId;
    setIsPlanningPanelOpen(true);
  }, [planningPanelOpenIntent, sceneId]);

  useEffect(() => clearPendingAutosave, [clearPendingAutosave]);

  useEffect(() => {
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      if (activeDraftRef.current || recoverableDrafts.length) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [recoverableDrafts.length]);

  useEffect(() => {
    // Not 401: that ends the session, not this account's access to the scene.
    const denied = sceneQuery.error instanceof ApiError && [403, 404].includes(sceneQuery.error.status);
    if (draftScope && sceneId && (denied || (projectedScene?.id === sceneId && !projectedScene.canEditContent))) {
      clearSceneDrafts(draftScope, bookId, sceneId);
      activeDraftRef.current = null;
      setRecoverableDrafts([]);
    }
  }, [draftScope, bookId, sceneId, projectedScene, sceneQuery.error]);

  /**
   * Losing the projected authority invalidates whatever was scheduled under it. A timer armed while
   * the user could still write would otherwise outlive the permission and dispatch the save anyway.
   */
  useEffect(() => {
    if (!canEditContent) {
      cancelQueuedAutosaves();
    }
  }, [canEditContent, cancelQueuedAutosaves]);

  useEffect(() => {
    cancelQueuedAutosaves();
    activeDraftRef.current = null;
    recoveredSourceRef.current = null;
    draftEpochRef.current = draftEpoch();
    setRecoverableDrafts([]);
    setLocalStorageFailed(false);
    activeSceneIdRef.current = sceneId;
    loadedSceneIdRef.current = null;
    contentSavePromiseRef.current = null;
    currentContentJsonRef.current = "";
    currentContentTextRef.current = "";
    lastSavedContentJsonRef.current = "";
    lastSavedContentTextRef.current = "";
    contentRevisionRef.current = 0;
    pendingRemoteContentRef.current = null;
    resetMetadataMutation();
    resetContentMutation();
    resetRestoreMutation();
    setRestoreError(null);
    restoreWorkflowRef.current = null;
    setRestoreWorkflowPending(false);
    setTitle("");
    setSummary("");
    setStatus("IDEA");
    acceptedMetadataRef.current = null;
    setContentJson("");
    setContentText("");
    setLastSavedContentJson("");
    setLastSavedContentText("");
    setAcceptedContentRevision(null);
    setPendingRemoteContentRevision(null);
    setLoadedSceneId(null);
    setIsHistoryOpen(false);
    setEditorContentVersion((version) => version + 1);
  }, [cancelQueuedAutosaves, resetContentMutation, resetMetadataMutation, resetRestoreMutation, sceneId]);

  useEffect(() => {
    const queriedScene = sceneQuery.data;
    if (!queriedScene || queriedScene.id !== sceneId) {
      return;
    }

    const previousMetadata = acceptedMetadataRef.current;
    const nextMetadata = { title: queriedScene.title, summary: queriedScene.summary ?? "", status: queriedScene.status };
    // A refetch of content or authority must not overwrite unsaved metadata fields. Clean fields
    // still follow the server, and each field is reconciled independently.
    setTitle(previous => !previousMetadata || previous === previousMetadata.title ? nextMetadata.title : previous);
    setSummary(previous => !previousMetadata || previous === previousMetadata.summary ? nextMetadata.summary : previous);
    setStatus(previous => !previousMetadata || previous === previousMetadata.status ? nextMetadata.status : previous);
    acceptedMetadataRef.current = nextMetadata;

    const incomingSnapshot: PersistedContentSnapshot = {
      sceneId: queriedScene.id,
      contentJson: queriedScene.contentJson ?? "",
      contentText: queriedScene.contentText ?? "",
      contentRevision: queriedScene.contentRevision,
      wordCount: queriedScene.wordCount,
      updatedAt: queriedScene.updatedAt,
      sourceScene: queriedScene,
    };
    const isInitialContentHydration = loadedSceneIdRef.current !== queriedScene.id;

    if (!isInitialContentHydration) {
      if (incomingSnapshot.contentRevision <= contentRevisionRef.current) {
        return;
      }

      const highestObservedSnapshot = pendingRemoteContentRef.current;
      const snapshotToTrack =
        !highestObservedSnapshot || incomingSnapshot.contentRevision > highestObservedSnapshot.contentRevision
          ? incomingSnapshot
          : highestObservedSnapshot;
      pendingRemoteContentRef.current = snapshotToTrack;
      setPendingRemoteContentRevision(snapshotToTrack.contentRevision);
      cancelQueuedAutosaves();
      reconcilePendingRemoteContent();
      return;
    }

    if (draftScope && queriedScene.canEditContent && sceneQuery.isSuccess) {
      setRecoverableDrafts(listDrafts(draftScope, bookId, queriedScene.id));
    }
    clearPendingRemoteContent();
    setContentJson(incomingSnapshot.contentJson);
    setContentText(incomingSnapshot.contentText);
    setLastSavedContentJson(incomingSnapshot.contentJson);
    setLastSavedContentText(incomingSnapshot.contentText);
    currentContentJsonRef.current = incomingSnapshot.contentJson;
    currentContentTextRef.current = incomingSnapshot.contentText;
    lastSavedContentJsonRef.current = incomingSnapshot.contentJson;
    lastSavedContentTextRef.current = incomingSnapshot.contentText;
    acceptContentRevision(incomingSnapshot.contentRevision);
    loadedSceneIdRef.current = queriedScene.id;
    setLoadedSceneId(queriedScene.id);
  }, [acceptContentRevision, cancelQueuedAutosaves, clearPendingRemoteContent, reconcilePendingRemoteContent, sceneId, sceneQuery.data, sceneQuery.isSuccess, draftScope, bookId]);

  function persistLocalDraft(json: string, text: string, pending = activeDraftRef.current?.pending ?? null) {
    if (!draftScope) {
      setLocalStorageFailed(true);
      return;
    }
    if (!sceneId || !hasCurrentContentAuthority(sceneId) || draftEpochRef.current !== draftEpoch()) return;
    if (!pending && json === lastSavedContentJsonRef.current && text === lastSavedContentTextRef.current) {
      if (activeDraftRef.current) removeDraft(activeDraftRef.current);
      activeDraftRef.current = null;
      setLocalStorageFailed(false);
      return;
    }
    const draft: LocalDraft = {
      // Every stored snapshot gets a new key. A recovering tab may remove an acknowledged old
      // snapshot without racing a new edit that its original tab is currently persisting.
      id: crypto.randomUUID(), scope: draftScope, bookId, sceneId,
      baseRevision: contentRevisionRef.current, contentJson: json, contentText: text,
      updatedAt: Date.now(), pending,
    };
    const previous = activeDraftRef.current;
    const stored = writeDraft(draft, previous);
    activeDraftRef.current = draft;
    setLocalStorageFailed(!stored);
  }

  function recoverDraft(draft: LocalDraft) {
    if (!canEditContent || draftEpochRef.current !== draftEpoch()) return;
    cancelQueuedAutosaves();
    recoveredSourceRef.current = draft;
    const recovered = { ...draft, id: crypto.randomUUID() };
    activeDraftRef.current = recovered;
    setLocalStorageFailed(!writeDraft(recovered));
    setRecoverableDrafts(previous => previous.filter(item => item.id !== draft.id));
    currentContentJsonRef.current = draft.contentJson;
    currentContentTextRef.current = draft.contentText;
    setContentJson(draft.contentJson);
    setContentText(draft.contentText);
    // Preserve the revision from which this draft originated, even across reload.
    contentRevisionRef.current = draft.baseRevision;
    setAcceptedContentRevision(draft.baseRevision);
    if (sceneQuery.data && sceneQuery.data.contentRevision > draft.baseRevision) {
      pendingRemoteContentRef.current = {
        sceneId: sceneQuery.data.id, contentJson: sceneQuery.data.contentJson ?? "",
        contentText: sceneQuery.data.contentText ?? "", contentRevision: sceneQuery.data.contentRevision,
        wordCount: sceneQuery.data.wordCount, updatedAt: sceneQuery.data.updatedAt, sourceScene: sceneQuery.data,
      };
      setPendingRemoteContentRevision(sceneQuery.data.contentRevision);
    }
    setEditorContentVersion(version => version + 1);
    resetContentMutation();
  }

  async function handleRebaseDraft() {
    const sessionGeneration = sessionValidationGeneration();
    if (!isSessionValidationCurrent(sessionGeneration)) return;
    const targetSceneId = activeSceneIdRef.current;
    cancelQueuedAutosaves();
    // Revalidate access and revision at the explicit conflict resolution action too.
    const result = await sceneQuery.refetch();
    if (!isSessionValidationCurrent(sessionGeneration) || !result.isSuccess || result.data.id !== targetSceneId || activeSceneIdRef.current !== targetSceneId || !result.data.canEditContent || draftEpochRef.current !== draftEpoch()) return;
    acceptContentRevision(result.data.contentRevision);
    lastSavedContentJsonRef.current = result.data.contentJson ?? "";
    lastSavedContentTextRef.current = result.data.contentText ?? "";
    setLastSavedContentJson(lastSavedContentJsonRef.current);
    setLastSavedContentText(lastSavedContentTextRef.current);
    clearPendingRemoteContent();
    persistLocalDraft(currentContentJsonRef.current, currentContentTextRef.current, null);
    resetContentMutation();
  }

  function handleMetadataSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sceneId || !canMutateStructure || !title.trim()) {
      return;
    }

    metadataMutation.mutate();
  }

  async function saveSceneContent(
    targetSceneId: string,
    nextContentJson: string,
    nextContentText: string,
    source: SceneVersionSource
  ): Promise<Scene | null> {
    if (!isSessionValidationCurrent(sessionValidationGeneration())) return null;
    if (!targetSceneId || targetSceneId !== activeSceneIdRef.current) {
      return null;
    }

    if (draftEpochRef.current !== draftEpoch() || recoverableDrafts.length) return null;
    const pending = activeDraftRef.current?.pending;
    if (hasPendingNewerRemoteContent(targetSceneId) && !pending) return null;
    const request = pending ?? {
      contentJson: nextContentJson, contentText: nextContentText, source,
      expectedContentRevision: contentRevisionRef.current, operationId: crypto.randomUUID(),
    };
    persistLocalDraft(currentContentJsonRef.current, currentContentTextRef.current, request);
    const requestEpoch = draftEpochRef.current;
    const sessionGeneration = sessionValidationGeneration();
    const savePromise = contentMutation.mutateAsync({ targetSceneId, ...request,
      contentJson: request.contentJson ?? "", contentText: request.contentText ?? "", source: request.source ?? source,
    });
    contentSavePromiseRef.current = savePromise;

    try {
      const savedScene = await savePromise;
      if (requestEpoch !== draftEpoch() || !isSessionValidationCurrent(sessionGeneration)) return null;
      trackEvent({ name: "scene_saved", data: { source: request.source === "AUTO_SAVE" ? "AUTO_SAVE" : "MANUAL_SAVE" } });
      applyMutationResponse(savedScene);
      void queryClient.invalidateQueries({ queryKey: queryKeys.outline(bookId) });

      if (activeSceneIdRef.current !== targetSceneId || savedScene.id !== targetSceneId) {
        return savedScene;
      }

      const savedContentJson = savedScene.contentJson ?? "";
      const savedContentText = savedScene.contentText ?? "";
      if (!acceptContentRevision(savedScene.contentRevision)) {
        return savedScene;
      }
      const currentContentMatchesSavedRequest =
        currentContentJsonRef.current === request.contentJson && currentContentTextRef.current === request.contentText;

      if (currentContentMatchesSavedRequest) {
        currentContentJsonRef.current = savedContentJson;
        currentContentTextRef.current = savedContentText;
        setContentJson(savedContentJson);
        setContentText(savedContentText);
      }

      lastSavedContentJsonRef.current = savedContentJson;
      lastSavedContentTextRef.current = savedContentText;
      setLastSavedContentJson(savedContentJson);
      setLastSavedContentText(savedContentText);
      const recoveredSource = recoveredSourceRef.current;
      if (recoveredSource && draftScope) {
        // A recovered copy can belong to a still-open tab. Delete it only if its current stored
        // text is exactly what the server just confirmed, never merely because we recovered it.
        const sourceNow = listDrafts(draftScope, bookId, targetSceneId).find(draft => draft.id === recoveredSource.id);
        if (sourceNow?.contentJson === savedContentJson && sourceNow.contentText === savedContentText) {
          removeDraft(sourceNow);
          recoveredSourceRef.current = null;
        }
      }
      if (currentContentMatchesSavedRequest) {
        if (activeDraftRef.current) removeDraft(activeDraftRef.current);
        activeDraftRef.current = null;
        setLocalStorageFailed(false);
      } else {
        persistLocalDraft(currentContentJsonRef.current, currentContentTextRef.current, null);
      }
      return savedScene;
    } catch (error) {
      // Logout/relogin may already have created a new draft in this same account and scene.
      // A denial of the old request must not delete that copy or refetch under the new session.
      if (requestEpoch !== draftEpoch() || !isSessionValidationCurrent(sessionGeneration)) return null;
      if (error instanceof ApiError && [403, 404].includes(error.status) && draftScope) {
        clearSceneDrafts(draftScope, bookId, targetSceneId);
        if (activeSceneIdRef.current === targetSceneId) {
          activeDraftRef.current = null;
          setRecoverableDrafts([]);
          void sceneQuery.refetch();
        }
      } else if (error instanceof ApiError && error.status === 409) {
        // Refetch compares revisions; it never replaces the dirty local text.
        void sceneQuery.refetch();
      }
      return null;
    } finally {
      if (contentSavePromiseRef.current === savePromise) {
        contentSavePromiseRef.current = null;
      }
      if (requestEpoch === draftEpoch() && isSessionValidationCurrent(sessionGeneration)) reconcilePendingRemoteContent();
    }
  }

  function handleSaveContent(targetSceneId: string) {
    // Toolbar, header and Ctrl/Cmd+S converge here. A keyboard shortcut can repeat while
    // a save is still pending, even before React disables the visible buttons. Never start
    // concurrent manual saves against the same content revision.
    if (
      recoverableDrafts.length > 0 ||
      !canEditContent ||
      !hasCurrentContentAuthority(targetSceneId) ||
      contentMutation.isPending ||
      contentSavePendingRef.current ||
      contentSavePromiseRef.current !== null
    ) {
      return;
    }

    cancelQueuedAutosaves();
    void saveSceneContent(targetSceneId, currentContentJsonRef.current, currentContentTextRef.current, "MANUAL_SAVE");
  }

  function scheduleAutosave(targetSceneId: string, nextContentJson: string, nextContentText: string) {
    if (
      recoverableDrafts.length > 0 ||
      !canEditContent ||
      !targetSceneId ||
      targetSceneId !== activeSceneIdRef.current ||
      loadedSceneIdRef.current !== targetSceneId ||
      hasPendingNewerRemoteContent(targetSceneId)
    ) {
      return;
    }

    clearPendingAutosave();

    if (nextContentJson === lastSavedContentJsonRef.current && nextContentText === lastSavedContentTextRef.current) {
      return;
    }

    const scheduledGeneration = autosaveGenerationRef.current;
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;

      if (isSessionValidationPending()) return;

      if (scheduledGeneration !== autosaveGenerationRef.current) {
        return;
      }

      // The authority is proved again here, not read from the closure that scheduled the save.
      if (!hasCurrentContentAuthority(targetSceneId)) {
        return;
      }

      if (targetSceneId !== activeSceneIdRef.current || loadedSceneIdRef.current !== targetSceneId) {
        return;
      }

      if (hasPendingNewerRemoteContent(targetSceneId)) {
        return;
      }

      if (nextContentJson === lastSavedContentJsonRef.current && nextContentText === lastSavedContentTextRef.current) {
        return;
      }

      if (contentSavePendingRef.current || contentSavePromiseRef.current !== null) {
        scheduleAutosave(targetSceneId, nextContentJson, nextContentText);
        return;
      }

      void saveSceneContent(targetSceneId, nextContentJson, nextContentText, "AUTO_SAVE");
    }, CONTENT_AUTOSAVE_DELAY_MS);
  }

  resumeAutosaveRef.current = () => {
    const activeSceneId = activeSceneIdRef.current;
    if (activeSceneId && hasCurrentContentAuthority(activeSceneId)) {
      scheduleAutosave(activeSceneId, currentContentJsonRef.current, currentContentTextRef.current);
    }
  };

  async function awaitInFlightContentSave() {
    const savePromise = contentSavePromiseRef.current;
    if (!savePromise) {
      return true;
    }

    const savedScene = await savePromise;
    return savedScene !== null;
  }

  async function handleRestoreVersion(versionId: string, mode: SceneVersionRestoreMode) {
    const sessionGeneration = sessionValidationGeneration();
    if (!isSessionValidationCurrent(sessionGeneration)) return;
    const targetSceneId = activeSceneIdRef.current;
    if (!targetSceneId) {
      return;
    }

    setRestoreError(null);

    if (mode === "DISCARD_AND_RESTORE" && contentSavePromiseRef.current) {
      setRestoreError("Há um salvamento em andamento. Aguarde a conclusão antes de descartar alterações locais.");
      return;
    }

    const workflow = Symbol("restore-workflow");
    restoreWorkflowRef.current = workflow;
    // Leaving the editor ends the workflow like choosing another scene does: nothing more is sent,
    // and no outcome counts as shown.
    const ownsWorkflow = () => mountedRef.current && restoreWorkflowRef.current === workflow && activeSceneIdRef.current === targetSceneId;
    const canApplyWorkflow = () => ownsWorkflow() && isSessionValidationCurrent(sessionGeneration);
    // Recorded before anything can be interrupted: this editor may not exist when the answer comes.
    const notice = startRestoreNotice({
      scope: draftScope ?? "", bookId, sceneId: targetSceneId, keepsLocalText: mode === "DISCARD_AND_RESTORE",
    });
    let unseenOutcome: Exclude<RestoreOutcome, "running"> = "not-sent";
    let restoredRevision: number | undefined;
    setRestoreWorkflowPending(true);
    cancelQueuedAutosaves();

    try {
      const inFlightSaveSucceeded = await waitWithinRestoreTimeout(awaitInFlightContentSave());
      if (!canApplyWorkflow()) return;
      if (!inFlightSaveSucceeded) {
        setRestoreError("Não foi possível confirmar o conteúdo atual. Recarregue a cena e tente novamente.");
        return;
      }

      let expectedContentRevision = contentRevisionRef.current;
      if (mode === "SAVE_AND_RESTORE") {
        const savedScene = await waitWithinRestoreTimeout(saveSceneContent(
          targetSceneId,
          currentContentJsonRef.current,
          currentContentTextRef.current,
          "MANUAL_SAVE"
        ));
        if (!canApplyWorkflow()) return;
        if (!savedScene ||
            currentContentJsonRef.current !== (savedScene.contentJson ?? "") ||
            currentContentTextRef.current !== (savedScene.contentText ?? "")) {
          setRestoreError("Não foi possível salvar as alterações locais antes de restaurar.");
          return;
        }
        expectedContentRevision = savedScene.contentRevision;
      }

      const contentBeforeRestore = currentContentJsonRef.current;
      const textBeforeRestore = currentContentTextRef.current;
      unseenOutcome = "unknown";
      const restoredScene = await restoreMutation.mutateAsync({
        targetSceneId,
        versionId,
        expectedContentRevision,
        operationId: crypto.randomUUID(),
      });
      // An answer that crossed a session check does not prove which session it belongs to.
      if (isSessionValidationCurrent(sessionGeneration)) {
        unseenOutcome = "restored";
        restoredRevision = restoredScene.contentRevision;
      }
      if (!canApplyWorkflow()) return;
      if (currentContentJsonRef.current !== contentBeforeRestore || currentContentTextRef.current !== textBeforeRestore) {
        setRestoreError("O conteúdo local mudou durante a restauração. Ele foi preservado; compare com a cena no servidor antes de continuar.");
        return;
      }
      // A refetch may have observed a newer revision while the dirty editor deferred
      // reconciliation, or may have updated the cache before its effect has run.
      const cachedScene = queryClient.getQueryData<Scene>(queryKeys.scene(targetSceneId));
      const newestObservedRevision = Math.max(
        contentRevisionRef.current,
        pendingRemoteContentRef.current?.contentRevision ?? 0,
        cachedScene?.id === targetSceneId ? cachedScene.contentRevision : 0
      );
      if (restoredScene.contentRevision < newestObservedRevision) {
        setRestoreError("Não foi possível confirmar a revisão restaurada. Recarregue a cena e tente novamente.");
        return;
      }
      handleVersionRestored(restoredScene);
    } catch (error) {
      // A save that failed before the request left says nothing about the restore.
      if (unseenOutcome === "unknown" && isRestoreRefusal(error)) unseenOutcome = "refused";
      if (canApplyWorkflow()) {
        if (["TimeoutError", "AbortError"].includes(String((error as { name?: unknown } | null)?.name))) {
          // The server may still apply it, or already did.
          setRestoreError(RESTORE_TIMED_OUT);
          void queryClient.invalidateQueries({ queryKey: queryKeys.scene(targetSceneId), exact: true });
          refreshRestoredSceneReaders(targetSceneId);
        } else if (error instanceof ApiError && error.status === 409) {
          // Without the newer revision, every new attempt would be refused as well. Local text keeps
          // the old one on purpose, until the author has compared both.
          setRestoreError(RESTORE_CONFLICT);
          void queryClient.invalidateQueries({ queryKey: queryKeys.scene(targetSceneId), exact: true });
        } else {
          setRestoreError("Não foi possível restaurar. Recarregue a cena e tente novamente.");
        }
      }
    } finally {
      if (canApplyWorkflow()) {
        clearRestoreNotice(notice);
      } else {
        // Nobody saw the outcome: the notice stays until the author acknowledges it. The server may
        // hold newer text than any editor or cache of this scene.
        if (unseenOutcome !== "not-sent") {
          onceSessionValidated(() => {
            // Another account may have signed in since: this answer must not start reads for it.
            if ((queryClient.getQueryData<AuthenticatedSession>(SESSION_QUERY_KEY)?.draftScope ?? "") !== notice.scope) return;
            void queryClient.invalidateQueries({ queryKey: queryKeys.scene(targetSceneId), exact: true });
            refreshRestoredSceneReaders(targetSceneId);
          });
        }
        settleRestoreNotice(notice, unseenOutcome, restoredRevision);
      }
      // Reconciliation can preserve this mounted scene while invalidating the response.
      // Release only this operation's busy state, independently of session generation.
      if (ownsWorkflow()) {
        restoreWorkflowRef.current = null;
        setRestoreWorkflowPending(false);
      }
    }
  }

  function refreshRestoredSceneReaders(restoredSceneId: string) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.sceneVersions(restoredSceneId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.outline(bookId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.bookDashboard(bookId) });
  }

  function handleVersionRestored(restoredScene: Scene) {
    if (restoredScene.id !== activeSceneIdRef.current) {
      return;
    }

    const restoredContentJson = restoredScene.contentJson ?? "";
    const restoredContentText = restoredScene.contentText ?? "";
    if (!acceptContentRevision(restoredScene.contentRevision)) {
      return;
    }
    if (activeDraftRef.current) removeDraft(activeDraftRef.current);
    activeDraftRef.current = null;
    setLocalStorageFailed(false);
    clearPendingRemoteContent();
    currentContentJsonRef.current = restoredContentJson;
    currentContentTextRef.current = restoredContentText;
    lastSavedContentJsonRef.current = restoredContentJson;
    lastSavedContentTextRef.current = restoredContentText;
    setContentJson(restoredContentJson);
    setContentText(restoredContentText);
    setLastSavedContentJson(restoredContentJson);
    setLastSavedContentText(restoredContentText);
    setEditorContentVersion((version) => version + 1);
    setIsHistoryOpen(false);
    setRestoreError(null);
    applyMutationResponse(restoredScene);
    refreshRestoredSceneReaders(restoredScene.id);
  }

  function handleDeleteScene(sceneTitle: string) {
    if (!sceneId || !canMutateStructure) {
      return;
    }

    const confirmed = window.confirm(`Excluir a cena "${sceneTitle}"? Esta ação não pode ser desfeita nesta etapa.`);
    if (confirmed) {
      deleteMutation.mutate();
    }
  }

  function handlePlanningPanelOpenChange(isOpen: boolean) {
    setIsPlanningPanelOpen(isOpen);
    window.localStorage.setItem(PLANNING_PANEL_STORAGE_KEY, String(isOpen));
  }

  function withFocusExit(content: ReactNode) {
    return isFocusMode ? <div className="h-full overflow-y-auto"><div className="flex justify-end p-3"><Button type="button" onClick={onExitFocusMode}>Sair do foco</Button></div>{content}</div> : content;
  }

  if (!sceneId) {
    return withFocusExit(
      <SceneEmptyState
        title="Selecione uma cena"
        description="Selecione uma cena no esboço ou crie uma nova cena para começar a escrever."
      />
    );
  }

  // First load and permission errors replace only the scene pane, never the entire workspace.
  // Refetches with a currently valid projection leave the mounted editor intact (caret, drafts,
  // scroll); an error must withhold cached scene content until the server confirms access again.
  if (sceneQuery.isLoading) {
    return withFocusExit(<SceneLocalPlaceholder state="loading" />);
  }

  if (sceneQuery.isError) {
    return withFocusExit(<SceneLocalPlaceholder state="error" onRetry={() => void sceneQuery.refetch()} />);
  }

  const scene = sceneQuery.data?.id === sceneId ? sceneQuery.data : null;

  if (!scene) {
    return withFocusExit(sceneQuery.isFetching
      ? <SceneLocalPlaceholder state="loading" />
      : <SceneLocalPlaceholder state="empty" onRetry={() => void sceneQuery.refetch()} />);
  }

  const activeContentMutationSceneId = contentMutation.variables?.targetSceneId;
  const hasUnsavedContent = contentJson !== lastSavedContentJson || contentText !== lastSavedContentText;
  const hasAcceptedSavedContent = lastSavedContentText.trim().length > 0;
  const contentSyncState: SceneContentSyncState =
    loadedSceneId !== scene.id || acceptedContentRevision === null
      ? "loading"
      : contentMutation.isPending && activeContentMutationSceneId === scene.id
        ? "saving"
        : contentMutation.isError && activeContentMutationSceneId === scene.id
          ? "error"
          : pendingRemoteContentRevision !== null
            ? "outdated"
            : hasUnsavedContent || recoverableDrafts.length > 0
              ? "dirty"
              : hasAcceptedSavedContent
                ? "saved"
                : "empty";

  if (contentSyncState === "loading" || acceptedContentRevision === null) {
    return withFocusExit(<SceneLocalPlaceholder state="loading" label="Preparando editor..." />);
  }

  const contentSaveStatus: ContentSaveStatus =
    contentSyncState === "dirty" || contentSyncState === "outdated"
      ? "editing"
      : contentSyncState === "empty"
        ? "saved"
        : contentSyncState;

  const restoreErrorMessage = restoreError === RESTORE_TIMED_OUT || restoreError === RESTORE_CONFLICT
    ? `${restoreError} ${pendingRemoteContentRevision !== null
        ? "Seu texto local foi mantido. Feche o histórico e use Comparar versões antes de tentar novamente."
        : "Confira o texto da cena antes de tentar novamente."}`
    : restoreError;
  const restoreNoticeMessage = restoreNotice
    ? getRestoreNoticeMessage(restoreNotice, {
        hasLocalText: hasUnsavedContent || recoverableDrafts.length > 0,
        // Only then does the recovery panel put the server text next to the local one.
        canCompare: pendingRemoteContentRevision !== null || recoverableDrafts.length > 0,
        serverRevision: Math.max(acceptedContentRevision, pendingRemoteContentRevision ?? 0),
      })
    : null;

  return (
    <section data-testid="scene-scrollport" role="region" aria-label="Área de leitura da cena" tabIndex={0} ref={shellScroll.ref} onScroll={shellScroll.onScroll} className={`h-full min-h-0 overflow-y-auto overscroll-y-contain [overflow-anchor:none] bg-surface-canvas ${isFocusMode ? "px-2 md:px-4 lg:px-6" : "px-4 md:px-6 lg:px-8"}`}>
      <Card
        className={`mx-auto grid min-h-full min-w-0 border-line-subtle bg-surface-panel ${isFocusMode ? "my-2 md:my-4 lg:my-6" : "my-4 md:my-6 lg:my-8"} ${
          isFocusMode
            ? "max-w-6xl grid-rows-[auto_auto_auto] shadow-editorial-panel"
            : "max-w-7xl grid-rows-[auto_auto_auto_auto_auto] shadow-editorial-raised"
        }`}
      >
        <SceneEditorHeader
          scene={scene}
          metadataFormId={METADATA_FORM_ID}
          title={title}
          canMutateStructure={canMutateStructure}
          canEditContent={canEditContent}
          contentSaveStatus={contentSaveStatus}
          metadataPending={metadataMutation.isPending}
          contentPending={contentMutation.isPending}
          deletePending={deleteMutation.isPending}
          deleteError={deleteMutation.isError}
          isFocusMode={isFocusMode}
          onEnterFocusMode={onEnterFocusMode}
          onExitFocusMode={onExitFocusMode}
          onSaveContent={() => handleSaveContent(scene.id)}
          onOpenHistory={() => {
            setRestoreError(null);
            setIsHistoryOpen(true);
          }}
          onDeleteScene={handleDeleteScene}
        />

        {restoreNoticeMessage && !isHistoryOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-4 py-3 md:px-7">
            <FeedbackMessage variant={restoreNoticeMessage.variant} className="min-w-0 flex-1 basis-72">{restoreNoticeMessage.text}</FeedbackMessage>
            {restoreRunningElsewhere ? null : (
              <Button type="button" size="sm" variant="secondary" onClick={event => {
                // The button leaves with the notice: keep the keyboard position in the scene.
                event.currentTarget.closest("section")?.focus({ preventScroll: true });
                clearRestoreNotice(restoreNotice);
              }}>Entendi</Button>
            )}
          </div>
        ) : null}

        {queryClient.getQueryData<Book>(queryKeys.book(bookId))?.relationship === "OWNER" ?
          <PrepareOfflineScene key={scene.id} sceneId={scene.id} bookId={bookId} scope={draftScope} /> : null}

        <SceneMetadataForm
          formId={METADATA_FORM_ID}
          readOnly={!canMutateStructure}
          title={title}
          summary={summary}
          status={status}
          statuses={SCENE_STATUSES}
          isSuccess={metadataMutation.isSuccess}
          isError={metadataMutation.isError}
          onSubmit={handleMetadataSubmit}
          onTitleChange={(nextTitle) => {
            metadataMutation.reset();
            setTitle(nextTitle);
          }}
          onSummaryChange={(nextSummary) => {
            metadataMutation.reset();
            setSummary(nextSummary);
          }}
          onStatusChange={(nextStatus) => {
            metadataMutation.reset();
            setStatus(nextStatus);
          }}
        />

        <section className={`border-b border-line-subtle bg-surface-panel px-4 py-3 md:px-7 ${isFocusMode ? "hidden" : ""}`}>
          <div className="rounded-editorial-panel border border-line-subtle bg-surface-heading">
            <div className="flex flex-wrap items-center gap-3 px-3 py-3">
              <button
                type="button"
                aria-expanded={isPlanningPanelOpen}
                aria-label={isPlanningPanelOpen ? "Recolher planejamento da cena" : "Expandir planejamento da cena"}
                onClick={() => handlePlanningPanelOpenChange(!isPlanningPanelOpen)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-editorial-control text-left transition hover:text-ink-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-editorial-control border border-line-subtle bg-surface-panel text-ink-muted transition ${
                    isPlanningPanelOpen ? "rotate-90" : ""
                  }`}
                >
                  <span className="h-2.5 w-2.5 rotate-45 border-r-2 border-t-2 border-current" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink-primary">Planejamento da cena</span>
                  <span className="mt-0.5 block truncate text-xs text-ink-muted">{getPlanningSummary(scene)}</span>
                </span>
              </button>

              {isPlanningPanelOpen ? (
                <Button type="submit" form={PLANNING_FORM_ID} size="sm">
                  Salvar planejamento
                </Button>
              ) : null}
            </div>

            {isPlanningPanelOpen ? (
              <div className="border-t border-line-subtle bg-surface-canvas">
                <ScenePlanningPanel formId={PLANNING_FORM_ID} bookId={bookId} scene={scene} />
              </div>
            ) : null}
          </div>
        </section>

        <div className={isFocusMode ? "hidden" : ""}>
          {canRequestAnalysis ? <AiAvailability>{(confirmed, canSubmit) => <SceneAiAnalysisPanel
            sceneId={scene.id}
            contentRevision={acceptedContentRevision}
            contentSyncState={contentSyncState}
            capabilityConfirmed={confirmed}
            canSubmitAnalysis={canSubmit}
          />}</AiAvailability> : null}
        </div>

        <div className="min-w-0 rounded-b-editorial-panel bg-surface-panel">
          {canEditContent ? <DraftRecoveryPanel
            drafts={recoverableDrafts}
            localText={contentText}
            remoteText={pendingRemoteContentRef.current?.contentText ?? scene.contentText ?? ""}
            conflict={pendingRemoteContentRevision !== null}
            dirty={hasUnsavedContent || recoverableDrafts.length > 0}
            storageFailed={localStorageFailed}
            onRecover={recoverDraft}
            onDiscard={(draft) => { removeDraft(draft); setRecoverableDrafts(items => items.filter(item => item.id !== draft.id)); }}
            onUseLocal={() => void handleRebaseDraft()}
          /> : null}
          <SceneContentEditor
            contentKey={`${scene.id}:${editorContentVersion}`}
            sourceSceneId={scene.id}
            contentJson={contentJson}
            contentText={contentText}
            readOnly={!canEditContent || recoverableDrafts.length > 0}
            wordCount={scene.wordCount}
            isSuccess={contentMutation.isSuccess && !hasUnsavedContent && recoverableDrafts.length === 0}
            isError={contentMutation.isError}
            saveStatus={contentSaveStatus}
            isFocusMode={isFocusMode}
            onEscapeFocusMode={onExitFocusMode}
            onSaveContent={() => handleSaveContent(scene.id)}
            onContentChange={(sourceSceneId, nextContentJson, nextContentText) => {
              if (sourceSceneId !== activeSceneIdRef.current || !hasCurrentContentAuthority(sourceSceneId) || recoverableDrafts.length) {
                return;
              }

              if (!contentMutation.isPending) {
                contentMutation.reset();
              }
              // Synchronous persistence precedes React state and the debounce, including while saving.
              persistLocalDraft(nextContentJson, nextContentText);
              currentContentJsonRef.current = nextContentJson;
              currentContentTextRef.current = nextContentText;
              setContentJson(nextContentJson);
              setContentText(nextContentText);
              scheduleAutosave(sourceSceneId, nextContentJson, nextContentText);
              reconcilePendingRemoteContent();
            }}
          />
        </div>
      </Card>
      {isHistoryOpen ? (
        <SceneVersionHistoryPanel
          sceneId={scene.id}
          hasUnsavedContent={hasUnsavedContent}
          contentSaveInFlight={contentMutation.isPending && activeContentMutationSceneId === scene.id}
          restoreDisabled={restoreWorkflowPending || restoreRunningElsewhere}
          restorePending={restoreWorkflowPending}
          restoreError={restoreErrorMessage}
          restoreNotice={restoreNoticeMessage}
          onClose={() => {
            if (!restoreRunningElsewhere) clearRestoreNotice(restoreNotice);
            setIsHistoryOpen(false);
          }}
          onRestoreVersion={handleRestoreVersion}
        />
      ) : null}
    </section>
  );
}

/** Answers that prove the server applied nothing. Any other failure leaves the outcome unknown. */
function isRestoreRefusal(error: unknown) {
  return error instanceof ApiError && [400, 401, 403, 404, 409, 422].includes(error.status);
}

function getRestoreNoticeMessage(
  notice: RestoreNotice,
  { hasLocalText, canCompare, serverRevision }: { hasLocalText: boolean; canCompare: boolean; serverRevision: number }
): SceneRestoreNoticeMessage {
  // Text typed while waiting counts too, once it conflicts with the server.
  const keptLocalText = hasLocalText && (notice.keepsLocalText || canCompare);
  switch (notice.outcome) {
    case "running":
      return { variant: "info", text: "Uma restauração desta cena ainda está em andamento. Aguarde o resultado." };
    case "not-sent":
      return { variant: "error", text: "A versão não foi restaurada, porque a operação foi interrompida antes do envio. Tente novamente." };
    case "refused":
      return { variant: "error", text: "O servidor recusou a restauração, e a versão não foi restaurada. Confira o texto da cena antes de tentar novamente." };
    case "restored":
      if (serverRevision < (notice.restoredRevision ?? 0)) {
        return { variant: "info", text: "A versão foi restaurada no servidor. Atualizando o texto da cena..." };
      }
      return {
        variant: "success",
        text: keptLocalText && canCompare
          ? "A versão foi restaurada depois que você saiu desta cena. Seu texto local foi mantido. Compare-o com o texto no servidor."
          : "A versão foi restaurada depois que você saiu desta cena.",
      };
    case "unknown": {
      // The response was lost, not refused: the server may have applied it.
      const lost = "A restauração foi interrompida, e o resultado não pôde ser confirmado.";
      if (!keptLocalText) return { variant: "error", text: `${lost} Confira o texto da cena antes de tentar novamente.` };
      return {
        variant: "error",
        text: canCompare
          ? `${lost} Seu texto local foi mantido. Compare-o com o texto no servidor antes de tentar novamente.`
          : `${lost} Seu texto local foi mantido e pode ser salvo automaticamente. Para trocá-lo, restaure a versão novamente.`,
      };
    }
  }
}

function getPlanningSummary(scene: Scene) {
  const summaryParts = [
    scene.povCharacter ? `POV: ${scene.povCharacter.name}` : null,
    scene.mainLocation ? `Local: ${scene.mainLocation.name}` : null,
    scene.participantCharacters.length > 0
      ? `${scene.participantCharacters.length} ${scene.participantCharacters.length === 1 ? "participante" : "participantes"}`
      : null,
    scene.items.length > 0 ? `${scene.items.length} ${scene.items.length === 1 ? "item" : "itens"}` : null,
  ].filter(Boolean);

  return summaryParts.length > 0 ? summaryParts.join(" · ") : "Nenhum planejamento preenchido.";
}
