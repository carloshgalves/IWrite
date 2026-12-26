"use client";

import { usePresentedSession } from "@/features/auth/components/session-presentation";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { isSessionValidationCurrent, isSessionValidationPending, sessionValidationGeneration, subscribeSessionValidation } from "@/features/auth/session-validation";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { getBook } from "@/features/books/api/books-api";
import { CharactersPanel } from "@/features/characters/components/characters-panel";
import type { DashboardWorkspaceTab } from "@/features/dashboard/components/dashboard-detail-modal";
import { BookDashboard } from "@/features/dashboard/components/book-dashboard";
import { ItemsPanel } from "@/features/items/components/items-panel";
import { SceneKanbanPanel } from "@/features/kanban/components/scene-kanban-panel";
import { LocationsPanel } from "@/features/locations/components/locations-panel";
import { NotebookPanel } from "@/features/notebook/components/notebook-panel";
import { getOutline } from "@/features/outline/api/outline-api";
import { OutlineSidebar } from "@/features/outline/components/outline-sidebar";
import type { BookOutline } from "@/features/outline/types";
import { SceneEditor, type PlanningPanelOpenIntent } from "@/features/scenes/components/scene-editor";
import { SceneStoryboardPanel } from "@/features/storyboard/components/scene-storyboard-panel";
import { queryKeys } from "@/lib/query/keys";
import { parseWorkspaceMode, workspaceHref, type WorkspaceMode } from "@/features/workspace/workspace-navigation";
import { BookWorkspaceHeader } from "@/features/workspace/components/book-workspace-header";

const OUTLINE_MOTION_MS = 220;

/** Motion is an enhancement: without the API, or with reduced motion, the outline switches at once. */
function canAnimateOutline() {
  return typeof Element.prototype.animate === "function" &&
    !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function visibleRect(element: HTMLElement | null) {
  return element?.getClientRects().length ? element.getBoundingClientRect() : null;
}

function slide(element: HTMLElement, from: [number, number], to: [number, number]) {
  return element.animate(
    [{ transform: `translate(${from[0]}px, ${from[1]}px)` }, { transform: `translate(${to[0]}px, ${to[1]}px)` }],
    { duration: OUTLINE_MOTION_MS, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "both" }
  );
}

const FOCUS_MODE_STORAGE_KEY = "iwrite.focusMode.enabled";

type BookWorkspaceProps = {
  bookId: string;
  initialSceneId?: string;
};

function readStoredFocusMode() {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return window.localStorage.getItem(FOCUS_MODE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writeStoredFocusMode(isEnabled: boolean) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(FOCUS_MODE_STORAGE_KEY, String(isEnabled));
  } catch {
    // localStorage can be blocked; focus mode still works for the current session.
  }
}

function isKeyboardEventFromInteractiveTarget(target: EventTarget | null, allowContentEditable: boolean) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  const tagName = target.tagName.toLowerCase();
  const isFormControl = tagName === "input" || tagName === "textarea" || tagName === "select";
  const isButtonLike = tagName === "button" || tagName === "a";
  const isInModal = Boolean(target.closest('[role="dialog"], [aria-modal="true"]'));

  return isFormControl || isButtonLike || isInModal || (!allowContentEditable && target.isContentEditable);
}

function outlineHasScene(outline: BookOutline, sceneId: string) {
  return outline.sections.some((section) =>
    section.chapters.some((chapter) => chapter.scenes.some((scene) => scene.id === sceneId))
  );
}

/** Find an actually visible character when the browser has no point-to-caret API. */
function visibleTextRange(editor: HTMLElement, y: number): Range | null {
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  let nearest: { text: Text; midpoint: number; distance: number } | null = null;
  while ((node = walker.nextNode())) {
    const text = node as Text;
    if (!text.length) continue;
    const whole = document.createRange();
    whole.selectNodeContents(text);
    for (const rect of Array.from(whole.getClientRects())) {
      const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
      if (!nearest || distance < nearest.distance) nearest = { text, midpoint: (rect.top + rect.bottom) / 2, distance };
    }
  }
  if (nearest) {
    const { text, midpoint } = nearest;
    let low = 0;
    let high = text.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      const probe = document.createRange();
      probe.setStart(text, middle);
      probe.setEnd(text, middle + 1);
      if (probe.getBoundingClientRect().bottom < midpoint) low = middle + 1;
      else high = middle;
    }
    const result = document.createRange();
    result.setStart(text, low);
    result.collapse(true);
    return result;
  }
  return null;
}

export function BookWorkspace({ bookId, initialSceneId }: BookWorkspaceProps) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const queryClient = useQueryClient();
  const session = usePresentedSession();
  const navigationGeneration = useRef(0);
  const expectedSceneNavigations = useRef<{ search: string; href: string }[]>([]);
  const latestSceneNavigation = useRef<{ search: string; href: string } | null>(null);
  const ignoredSceneNavigation = useRef<string | null>(null);
  const mounted = useRef(false);
  const deferredRefreshes = useRef(new Set<() => void>());
  const creationContext = useRef({ bookId, session, allowed: false });
  const [pendingCreatedScene, setPendingCreatedScene] = useState<string | null>(null);
  useEffect(() => {
    const refreshes = deferredRefreshes.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      navigationGeneration.current += 1;
      refreshes.forEach(unsubscribe => unsubscribe());
      refreshes.clear();
    };
  }, []);
  useEffect(() => {
    const onHistoryNavigation = () => {
      expectedSceneNavigations.current = [];
      latestSceneNavigation.current = null;
      navigationGeneration.current += 1;
    };
    window.addEventListener("popstate", onHistoryNavigation);
    return () => window.removeEventListener("popstate", onHistoryNavigation);
  }, []);
  const searchParams = useSearchParams();
  const hasObservedInitialSearchParamsRef = useRef(false);
  const lastClearedInvalidSceneRef = useRef<string | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(initialSceneId ?? null);
  const [mode, setMode] = useState<WorkspaceMode>(() => parseWorkspaceMode(searchParams.get("tab")));
  const [visitedCatalogs, setVisitedCatalogs] = useState<Set<WorkspaceMode>>(() => new Set());
  useEffect(() => {
    if (mode === "characters" || mode === "items" || mode === "locations") {
      setVisitedCatalogs(previous => previous.has(mode) ? previous : new Set([...previous, mode]));
    }
  }, [mode]);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [focusTracking, setFocusTracking] = useState(false);
  const [isOutlineCollapsed, setIsOutlineCollapsed] = useState(false);
  // While it slides out, the outline is already closed for keyboard and assistive technology.
  const [leavingOutline, setLeavingOutline] = useState<{ width: number; height: number } | null>(null);
  const outlinePaneRef = useRef<HTMLDivElement>(null);
  const contentPaneRef = useRef<HTMLDivElement>(null);
  const outlineMotion = useRef<{ outline: DOMRect | null; content: DOMRect } | null>(null);
  const outlineAnimations = useRef<Animation[]>([]);
  const outlineId = useId();
  const outlineControlRef = useRef<HTMLButtonElement>(null);
  const restoreOutlineControlFocus = useRef(false);
  useLayoutEffect(() => {
    if (restoreOutlineControlFocus.current) {
      outlineControlRef.current?.focus();
      restoreOutlineControlFocus.current = false;
    }
  }, [isOutlineCollapsed]);
  const focusRequestedRef = useRef(false);
  const nativeFullscreenOwnedRef = useRef(false);
  const nativeFullscreenPendingRef = useRef(false);
  const workspaceRef = useRef<HTMLElement>(null);
  const scrollAnchorRef = useRef<{ element: HTMLElement; top: number; range: Range | null; rangeTop: number } | null>(null);
  const exitResizeAnchorRef = useRef<typeof scrollAnchorRef.current>(null);
  useEffect(() => {
    if (!focusTracking || isFocusMode) return;
    const timeout = window.setTimeout(() => { exitResizeAnchorRef.current = null; setFocusTracking(false); }, 1500);
    return () => window.clearTimeout(timeout);
  }, [focusTracking, isFocusMode]);
  const captureScrollAnchor = useCallback(() => {
    const element = workspaceRef.current?.querySelector<HTMLElement>('[data-testid="scene-scrollport"]');
    if (!element) return;
    const editor = element.querySelector<HTMLElement>('[data-testid="scene-content-editor"]');
    const viewport = element.getBoundingClientRect();
    const selection = window.getSelection();
    let range = selection?.rangeCount && editor?.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
    const selectedRect = range?.getBoundingClientRect();
    if (!selectedRect || selectedRect.top < viewport.top || selectedRect.top > viewport.bottom) {
      const editorRect = editor?.getBoundingClientRect();
      const x = editorRect ? Math.max(viewport.left, editorRect.left) + Math.min(viewport.right - viewport.left, editorRect.width) / 2 : 0;
      const y = (viewport.top + viewport.bottom) / 2;
      const caret = document.caretPositionFromPoint?.(x, y);
      let visibleRange: Range | null = null;
      if (caret) {
        try {
          visibleRange = document.createRange();
          visibleRange.setStart(caret.offsetNode, caret.offset);
          visibleRange.collapse(true);
        } catch {
          // A layout change may invalidate the browser's reported caret offset.
          visibleRange = null;
        }
      } else {
        visibleRange = document.caretRangeFromPoint?.(x, y) ?? null;
      }
      if ((!visibleRange || !editor?.contains(visibleRange.startContainer)) && editor) {
        visibleRange = visibleTextRange(editor, y);
      }
      range = visibleRange && editor?.contains(visibleRange.startContainer) ? visibleRange : null;
    }
    scrollAnchorRef.current = { element, top: element.scrollTop, range, rangeTop: range?.getBoundingClientRect().top ?? 0 };
  }, []);
  useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current;
    scrollAnchorRef.current = null;
    if (!anchor?.element.isConnected) return;
    const nextTop = anchor.range?.getBoundingClientRect().top;
    anchor.element.scrollTop = nextTop !== undefined && anchor.rangeTop !== 0 && nextTop !== 0
      ? anchor.element.scrollTop + nextTop - anchor.rangeTop : anchor.top;
  }, [isFocusMode, isOutlineCollapsed]);
  // Layout changes once, so the manuscript reflows and is re-anchored once; only transforms move
  // afterwards. Runs after the anchor effect, which must measure the settled geometry.
  useLayoutEffect(() => {
    const before = outlineMotion.current;
    outlineMotion.current = null;
    const outlinePane = outlinePaneRef.current;
    const contentPane = contentPaneRef.current;
    if (!before || !outlinePane || !contentPane) return;
    const content = contentPane.getBoundingClientRect();
    const outline = outlinePane.getBoundingClientRect();
    const offscreen: [number, number] = window.matchMedia("(min-width: 768px)").matches ? [-outline.width, 0] : [0, -outline.height];
    const start: [number, number] = before.outline ? [before.outline.left - outline.left, before.outline.top - outline.top] : offscreen;
    const animations = [
      slide(contentPane, [before.content.left - content.left, before.content.top - content.top], [0, 0]),
      slide(outlinePane, start, isOutlineCollapsed ? offscreen : [0, 0]),
    ];
    outlineAnimations.current = animations;
    const settled = window.setTimeout(() => {
      // Without the final frame's fill, neither pane keeps a transform (or its containing block).
      animations.forEach(animation => animation.cancel());
      setLeavingOutline(null);
    }, OUTLINE_MOTION_MS);
    return () => window.clearTimeout(settled);
  }, [isOutlineCollapsed]);
  useEffect(() => {
    if (!focusTracking || mode !== "scenes") return;
    const element = workspaceRef.current?.querySelector<HTMLElement>('[data-testid="scene-scrollport"]');
    if (!element) return;
    let anchor: typeof scrollAnchorRef.current = null;
    let frame = 0;
    let interactionPending = false;
    function refresh() {
      captureScrollAnchor();
      anchor = scrollAnchorRef.current;
      scrollAnchorRef.current = null;
    }
    function afterInteraction() {
      exitResizeAnchorRef.current = null;
      interactionPending = true;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { refresh(); interactionPending = false; });
    }
    function resize() {
      if (interactionPending) { refresh(); return; }
      const chosen = exitResizeAnchorRef.current ?? anchor;
      exitResizeAnchorRef.current = null;
      const range = chosen?.range;
      if (chosen && range && chosen.element.isConnected && range.startContainer.isConnected) {
        const next = range.getBoundingClientRect().top;
        if (next && chosen.rangeTop) chosen.element.scrollTop += next - chosen.rangeTop;
      }
      refresh();
    }
    refresh();
    element.addEventListener("scroll", refresh, { passive: true });
    window.addEventListener("resize", resize);
    window.addEventListener("wheel", afterInteraction, { passive: true });
    window.addEventListener("touchstart", afterInteraction, { passive: true });
    window.addEventListener("pointerdown", afterInteraction, { passive: true });
    window.addEventListener("keydown", afterInteraction);
    document.addEventListener("selectionchange", refresh);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("scroll", refresh);
      window.removeEventListener("resize", resize);
      window.removeEventListener("wheel", afterInteraction);
      window.removeEventListener("touchstart", afterInteraction);
      window.removeEventListener("pointerdown", afterInteraction);
      window.removeEventListener("keydown", afterInteraction);
      document.removeEventListener("selectionchange", refresh);
    };
  }, [captureScrollAnchor, focusTracking, mode, selectedSceneId]);
  const [planningPanelOpenIntent, setPlanningPanelOpenIntent] = useState<PlanningPanelOpenIntent | null>(null);
  const outlineQuery = useQuery({
    queryKey: queryKeys.outline(bookId),
    queryFn: () => getOutline(bookId),
  });
  const bookQuery = useQuery({
    queryKey: queryKeys.book(bookId),
    queryFn: () => getBook(bookId),
  });

  // A failed refetch can leave old TanStack data in memory. A cached title is not renewed
  // authority: only a currently successful outline projection may label or drive this workspace.
  const outline = outlineQuery.isSuccess ? outlineQuery.data : undefined;
  // Effective access as the backend derived it. Until it arrives, the workspace presents the
  // read-only surface: a control that turns out to be unauthorized is worse than one that appears a
  // moment late, and the server authorizes every request again either way.
  //
  // Only a currently successful projection answers that question. Query data outlives the fetch that
  // produced it, so a refetch that fails leaves the previous capabilities in the cache; acting on
  // them would keep offering an authority the server is no longer confirming.
  const capabilities = bookQuery.isSuccess ? bookQuery.data.capabilities : undefined;
  creationContext.current = { bookId, session, allowed: Boolean(capabilities?.includes("MUTATE_MANUSCRIPT_STRUCTURE")) && !isSessionValidationPending() };
  const canExportManuscript = Boolean(capabilities?.includes("EXPORT_MANUSCRIPT"));
  const canExportNotebook = Boolean(capabilities?.includes("EXPORT_NOTEBOOK"));
  const canRequestSceneAnalysis = Boolean(capabilities?.includes("REQUEST_SCENE_AI_ANALYSIS"));
  const canMutateStructure = Boolean(capabilities?.includes("MUTATE_MANUSCRIPT_STRUCTURE"));
  // Content editability is deliberately not derived here. EDIT_AUTHORED_CONTRIBUTION is contextual, so
  // book scope only makes a user eligible; the authority over a given scene is resolved by the backend
  // and arrives on the scene itself, which is what the editor reads.
  //
  // A failed request, in turn, is not an answer about what this user may do. Loading and failure both
  // withhold the controls, but only one of them is a decision: presenting a transport failure as "you
  // may not change this book" would state an authorization outcome the backend never gave.
  const capabilitiesUnavailable = bookQuery.isError;
  const isScenesFocusMode = mode === "scenes" && isFocusMode;

  const exitNativeFullscreen = useCallback(() => {
    if (typeof document === "undefined" || !nativeFullscreenOwnedRef.current || document.fullscreenElement !== document.documentElement || !document.exitFullscreen) {
      return;
    }

    void document.exitFullscreen().catch(() => undefined);
  }, []);

  const handleEnterFocusMode = useCallback(() => {
    if (mode !== "scenes" || !selectedSceneId) {
      return;
    }

    captureScrollAnchor();
    focusRequestedRef.current = true;
    setFocusTracking(true);
    setIsFocusMode(true);
    writeStoredFocusMode(true);
    const root = document.documentElement;
    if (!document.fullscreenElement && typeof root.requestFullscreen === "function" && typeof document.exitFullscreen === "function") {
      nativeFullscreenPendingRef.current = true;
      void root.requestFullscreen().then(() => {
        nativeFullscreenPendingRef.current = false;
        if (document.fullscreenElement === root) {
          nativeFullscreenOwnedRef.current = true;
          if (!focusRequestedRef.current) exitNativeFullscreen();
        }
      }).catch(() => { nativeFullscreenPendingRef.current = false; });
    }
  }, [captureScrollAnchor, exitNativeFullscreen, mode, selectedSceneId]);

  const handleExitFocusMode = useCallback(() => {
    captureScrollAnchor();
    if (nativeFullscreenOwnedRef.current) exitResizeAnchorRef.current = scrollAnchorRef.current;
    focusRequestedRef.current = false;
    setIsFocusMode(false);
    writeStoredFocusMode(false);
    exitNativeFullscreen();
  }, [captureScrollAnchor, exitNativeFullscreen]);

  function handleToggleOutline() {
    // Read the current visual position first: a quick second toggle continues from there.
    const outline = visibleRect(outlinePaneRef.current);
    const content = contentPaneRef.current?.getBoundingClientRect();
    const animated = canAnimateOutline() && content;
    outlineAnimations.current.forEach(animation => animation.cancel());
    outlineAnimations.current = [];
    outlineMotion.current = animated ? { outline, content } : null;
    setLeavingOutline(animated && !isOutlineCollapsed && outline ? { width: outline.width, height: outline.height } : null);
    captureScrollAnchor();
    setIsOutlineCollapsed(value => !value);
  }

  const isOutlineHidden = isFocusMode || (isOutlineCollapsed && !leavingOutline);
  const outlineControl = (
    <button ref={outlineControlRef} type="button" aria-label={isOutlineCollapsed ? "Expandir estrutura" : "Recolher estrutura"} aria-expanded={!isOutlineCollapsed} aria-controls={outlineId} onClick={event => { restoreOutlineControlFocus.current = document.activeElement === event.currentTarget; handleToggleOutline(); }} className="inline-flex min-h-control-compact w-10 shrink-0 items-center justify-center rounded-editorial-control text-ink-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /><path d={isOutlineCollapsed ? "m13 9 3 3-3 3" : "m16 9-3 3 3 3"} /></svg>
    </button>
  );

  const handleToggleFocusMode = useCallback(() => {
    if (mode !== "scenes" || !selectedSceneId) {
      return;
    }

    if (isFocusMode) {
      handleExitFocusMode();
      return;
    }

    handleEnterFocusMode();
  }, [handleEnterFocusMode, handleExitFocusMode, isFocusMode, mode, selectedSceneId]);

  function handleModeChange(nextMode: WorkspaceMode) {
    if (nextMode === mode) return;
    expectedSceneNavigations.current = [];
    latestSceneNavigation.current = null;
    navigationGeneration.current += 1;
    setMode(nextMode);
    router.push(workspaceHref(bookId, searchParams, nextMode), { scroll: false });
    if (nextMode !== "scenes") {
      handleExitFocusMode();
    }
  }

  const handleSelectScene = useCallback(
    (sceneId: string | null, replaceHistory = false) => {
      navigationGeneration.current += 1;
      setPendingCreatedScene(null);
      setFocusTracking(false);
      setSelectedSceneId(sceneId);
      setMode("scenes");
      const href = workspaceHref(bookId, searchParams, "scenes", sceneId);
      const navigation = { search: new URL(href, window.location.origin).searchParams.toString(), href };
      expectedSceneNavigations.current = expectedSceneNavigations.current.filter(item => item.search !== navigation.search);
      expectedSceneNavigations.current.push(navigation);
      latestSceneNavigation.current = navigation;
      // A user-selected scene is a navigable history entry. Deleting a scene replaces its
      // entry so browser Back cannot resurrect a deep link to a deleted scene.
      if (replaceHistory) {
        router.replace(href, { scroll: false });
      } else {
        router.push(href, { scroll: false });
      }
    },
    [bookId, router, searchParams]
  );

  const handleStartSceneCreation = useCallback(() => {
    const generation = navigationGeneration.current;
    const context = creationContext.current;
    const sessionGeneration = sessionValidationGeneration();
    const sessionSnapshot = queryClient.getQueryData(SESSION_QUERY_KEY);
    return (sceneId: string, refresh: () => Promise<void>) => {
      const current = creationContext.current;
      if (sessionSnapshot !== queryClient.getQueryData(SESSION_QUERY_KEY)) return;
      if (!mounted.current) {
        // A new observer may already have mounted on this cache while creation was pending.
        if (!isSessionValidationPending()) {
          if (isSessionValidationCurrent(sessionGeneration)) void refresh();
        } else {
          const unsubscribe = subscribeSessionValidation(() => {
            if (isSessionValidationPending()) return;
            unsubscribe();
            const sessionState = queryClient.getQueryState(SESSION_QUERY_KEY);
            if (sessionSnapshot === queryClient.getQueryData(SESSION_QUERY_KEY) && (!sessionState || sessionState.status === "success")) void refresh();
          });
        }
        return;
      }
      if (context.bookId !== current.bookId || context.session !== current.session) return;
      if (!current.allowed || !isSessionValidationCurrent(sessionGeneration)) {
        // Reconcile a confirmed mutation after session validation, without selecting its stale response.
        const reconcile = () => {
          if (isSessionValidationPending()) return;
          unsubscribe();
          deferredRefreshes.current.delete(unsubscribe);
          const latest = creationContext.current;
          if (mounted.current && context.bookId === latest.bookId && context.session === latest.session && sessionSnapshot === queryClient.getQueryData(SESSION_QUERY_KEY)) void refresh();
        };
        const unsubscribe = subscribeSessionValidation(reconcile);
        deferredRefreshes.current.add(unsubscribe);
        reconcile();
        return;
      }
      if (generation !== navigationGeneration.current) {
        void refresh();
        return;
      }
      handleSelectScene(sceneId);
      setPendingCreatedScene(sceneId);
      void refresh().finally(() => setPendingCreatedScene((pending) => pending === sceneId ? null : pending));
    };
  }, [handleSelectScene, queryClient]);

  const handleOpenSceneInEditor = useCallback(
    (sceneId: string) => {
      setMode("scenes");
      handleSelectScene(sceneId);
    },
    [handleSelectScene]
  );

  const handleOpenScenePlanning = useCallback(
    (sceneId: string) => {
      setMode("scenes");
      setPlanningPanelOpenIntent((intent) => ({
        sceneId,
        requestId: (intent?.requestId ?? 0) + 1,
      }));
      handleSelectScene(sceneId);
    },
    [handleSelectScene]
  );

  const handleOpenWorkspaceTab = useCallback(
    (tab: DashboardWorkspaceTab) => {
      expectedSceneNavigations.current = [];
      latestSceneNavigation.current = null;
      navigationGeneration.current += 1;
      setMode(tab);
      router.push(workspaceHref(bookId, searchParams, tab), { scroll: false });
      handleExitFocusMode();
    },
    [bookId, router, searchParams, handleExitFocusMode]
  );

  function handleSceneDeleted() {
    handleSelectScene(null, true);
    handleExitFocusMode();
  }

  useEffect(() => {
    if (!hasObservedInitialSearchParamsRef.current) {
      hasObservedInitialSearchParamsRef.current = true;
      return;
    }

    const pending = expectedSceneNavigations.current;
    ignoredSceneNavigation.current = null;
    const index = pending.findIndex(item => item.search === searchParams.toString());
    if (index >= 0) {
      const matched = pending[index];
      const latest = latestSceneNavigation.current;
      pending.splice(index, 1);
      if (latest && matched !== latest) {
        ignoredSceneNavigation.current = searchParams.toString();
        if (!pending.includes(latest)) pending.push(latest);
        routerRef.current.replace(latest.href, { scroll: false });
        return;
      }
    } else {
      expectedSceneNavigations.current = [];
      latestSceneNavigation.current = null;
      navigationGeneration.current += 1;
    }
    const nextSceneId = searchParams.get("sceneId");
    setSelectedSceneId(nextSceneId && nextSceneId.trim() ? nextSceneId : null);
    const nextMode = parseWorkspaceMode(searchParams.get("tab"));
    setMode(nextMode);
    if (nextMode !== "scenes") {
      handleExitFocusMode();
    }
  }, [searchParams, handleExitFocusMode]);

  useEffect(() => {
    if (ignoredSceneNavigation.current === searchParams.toString()) return;
    if (!outline) {
      return;
    }

    const sceneIdFromUrl = searchParams.get("sceneId");
    const currentUrlSceneId = sceneIdFromUrl && sceneIdFromUrl.trim() ? sceneIdFromUrl : null;

    if (!currentUrlSceneId) {
      lastClearedInvalidSceneRef.current = null;
      return;
    }

    if (currentUrlSceneId === pendingCreatedScene && outlineQuery.isFetching) return;

    if (outlineHasScene(outline, currentUrlSceneId)) {
      lastClearedInvalidSceneRef.current = null;
      setSelectedSceneId((previousSceneId) =>
        previousSceneId === currentUrlSceneId ? previousSceneId : currentUrlSceneId
      );
      return;
    }

    setSelectedSceneId(null);
    const invalidSceneKey = `${bookId}:${currentUrlSceneId}`;
    if (lastClearedInvalidSceneRef.current === invalidSceneKey) {
      return;
    }

    lastClearedInvalidSceneRef.current = invalidSceneKey;
    router.replace(workspaceHref(bookId, searchParams, parseWorkspaceMode(searchParams.get("tab")), null), { scroll: false });
  }, [bookId, outline, outlineQuery.isFetching, pendingCreatedScene, router, searchParams]);

  useEffect(() => {
    if (mode === "scenes" && selectedSceneId && readStoredFocusMode()) {
      focusRequestedRef.current = true;
      setFocusTracking(true);
      setIsFocusMode(true);
    }
  }, [mode, selectedSceneId]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    function handleFullscreenChange() {
      if (nativeFullscreenPendingRef.current && document.fullscreenElement === document.documentElement) {
        nativeFullscreenOwnedRef.current = true;
      } else if (nativeFullscreenOwnedRef.current && document.fullscreenElement !== document.documentElement) {
        nativeFullscreenOwnedRef.current = false;
        if (focusRequestedRef.current) {
          captureScrollAnchor();
          exitResizeAnchorRef.current = scrollAnchorRef.current;
          focusRequestedRef.current = false;
          setIsFocusMode(false);
          writeStoredFocusMode(false);
        }
      }
    }

    handleFullscreenChange();
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      focusRequestedRef.current = false;
      exitNativeFullscreen();
    };
  }, [captureScrollAnchor, exitNativeFullscreen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isSessionValidationPending()) return;
      const isFocusShortcut =
        event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey && event.key.toLowerCase() === "f";

      if (isFocusShortcut) {
        if (isKeyboardEventFromInteractiveTarget(event.target, true)) {
          return;
        }
        event.preventDefault();
        handleToggleFocusMode();
        return;
      }

      if (event.key === "Escape" && isScenesFocusMode && !event.isComposing && !event.defaultPrevented &&
          !isKeyboardEventFromInteractiveTarget(event.target, true)) {
        handleExitFocusMode();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleExitFocusMode, handleToggleFocusMode, isScenesFocusMode]);

  return (
    <main ref={workspaceRef} className={`grid min-h-0 flex-1 overflow-hidden bg-surface-canvas text-ink-primary ${isScenesFocusMode ? "fixed inset-0 z-40" : ""} ${
      isScenesFocusMode
        ? capabilitiesUnavailable ? "grid-rows-[auto_minmax(0,1fr)]" : "grid-rows-[minmax(0,1fr)]"
        : capabilitiesUnavailable ? "grid-rows-[auto_auto_minmax(0,1fr)]" : "grid-rows-[auto_minmax(0,1fr)]"
    }`}>
      {isScenesFocusMode ? null : (
        <BookWorkspaceHeader
          bookId={bookId}
          title={outline?.title}
          wordCount={outline?.wordCount}
          isOutlineError={outlineQuery.isError}
          canExportManuscript={canExportManuscript}
          mode={mode}
          onModeChange={handleModeChange}
          outlineControl={mode === "scenes" && isOutlineCollapsed ? outlineControl : undefined}
        />
      )}

      {capabilitiesUnavailable ? (
        <div className="grid gap-2 border-b border-line-subtle bg-surface-panel px-4 py-3 md:flex md:items-center md:justify-between">
          <FeedbackMessage variant="error">
            Não foi possível carregar suas permissões deste livro. As ações de edição ficam indisponíveis até isso ser resolvido.
          </FeedbackMessage>
          <Button type="button" size="sm" variant="ghost" onClick={() => void bookQuery.refetch()}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      <div className={`relative grid min-h-0 min-w-0 grid-cols-1 overflow-hidden ${isScenesFocusMode || (isOutlineCollapsed && mode === "scenes") ? "" : "md:grid-cols-[340px_minmax(0,1fr)]"}`}>
        {mode === "scenes" ? (
          <div ref={outlinePaneRef} hidden={isOutlineHidden} inert={isOutlineCollapsed} style={leavingOutline ?? undefined} className={`${isOutlineHidden ? "hidden" : "grid"} ${leavingOutline ? "absolute left-0 top-0" : "relative"} min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden border-b border-line-subtle bg-surface-panel md:border-b-0 md:border-r`}>
            {!isOutlineCollapsed && <div className="absolute right-1 top-1 z-10">{outlineControl}</div>}
            <div id={outlineId} hidden={isOutlineCollapsed && !leavingOutline} className="min-h-0 min-w-0 overflow-hidden">
            <OutlineSidebar
              bookId={bookId}
              selectedSceneId={selectedSceneId}
              isVisible={!isScenesFocusMode && !isOutlineCollapsed}
              canMutateStructure={canMutateStructure}
              capabilitiesUnavailable={capabilitiesUnavailable}
              onSelectScene={handleSelectScene}
              onStartSceneCreation={handleStartSceneCreation}
            />
            </div>
          </div>
        ) : null}

        <div ref={contentPaneRef} className={`min-h-0 min-w-0 overflow-hidden bg-surface-canvas ${mode !== "scenes" || isScenesFocusMode ? "md:col-span-2" : ""}`}>
          {mode === "overview" ? (
            <BookDashboard
              bookId={bookId}
              onOpenSceneInEditor={handleOpenSceneInEditor}
              onOpenWorkspaceTab={handleOpenWorkspaceTab}
            />
          ) : mode === "storyboard" ? (
            <SceneStoryboardPanel
              outline={outline}
              isLoading={outlineQuery.isLoading}
              isError={outlineQuery.isError}
              onOpenSceneInEditor={handleOpenSceneInEditor}
            />
          ) : mode === "kanban" ? (
            <SceneKanbanPanel
              bookId={bookId}
              outline={outline}
              canMutateStructure={canMutateStructure}
              isLoading={outlineQuery.isLoading}
              isError={outlineQuery.isError}
              onOpenSceneInEditor={handleOpenSceneInEditor}
              onOpenScenePlanning={handleOpenScenePlanning}
            />
          ) : mode === "scenes" ? (
            <SceneEditor
              bookId={bookId}
              sceneId={selectedSceneId}
              canRequestAnalysis={canRequestSceneAnalysis}
              canMutateStructure={canMutateStructure}
              isFocusMode={isScenesFocusMode}
              onEnterFocusMode={handleEnterFocusMode}
              onExitFocusMode={handleExitFocusMode}
              onSceneDeleted={handleSceneDeleted}
              planningPanelOpenIntent={planningPanelOpenIntent}
            />
          ) : mode === "notebook" ? (
            <NotebookPanel bookId={bookId} canExport={canExportNotebook} />
          ) : null}
          {(mode === "characters" || visitedCatalogs.has("characters")) && <div hidden={mode !== "characters"} className="h-full"><CharactersPanel bookId={bookId} /></div>}
          {(mode === "locations" || visitedCatalogs.has("locations")) && <div hidden={mode !== "locations"} className="h-full"><LocationsPanel bookId={bookId} /></div>}
          {(mode === "items" || visitedCatalogs.has("items")) && <div hidden={mode !== "items"} className="h-full"><ItemsPanel bookId={bookId} /></div>}
        </div>
      </div>
    </main>
  );
}
