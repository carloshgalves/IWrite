"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type UIEvent } from "react";

const shortViewportQuery = "(max-height: 350px)";
function subscribeShortViewport(callback: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(shortViewportQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
function isShortViewport() { return typeof window.matchMedia === "function" && window.matchMedia(shortViewportQuery).matches; }
function serverViewport() { return false; }

/** Track the same breakpoint that transfers catalog dialog scrolling to the form. */
export function useShortCatalogViewport() {
  return useSyncExternalStore(subscribeShortViewport, isShortViewport, serverViewport);
}

type ScrollSurface = "scene-shell" | "scene-content";
const PREFIX = "iwrite.sceneScroll.v1:";
const CATALOG_PREFIX = "iwrite.catalogScroll.v1:";
const ACTIVE_PREFIX = "iwrite.catalogScrollActive.v1:";
const MAX_SCROLL = 10_000_000;

function key(bookId: string, sceneId: string, surface: ScrollSurface): string {
  return `${PREFIX}${encodeURIComponent(bookId)}:${encodeURIComponent(sceneId)}:${surface}`;
}

/** Only a numeric position is kept per browser tab. Never store manuscript text or server data. */
export function readSceneScroll(bookId: string, sceneId: string, surface: ScrollSurface): number {
  try {
    const raw = window.sessionStorage.getItem(key(bookId, sceneId, surface));
    if (raw === null) return 0;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 && value <= MAX_SCROLL ? value : 0;
  } catch {
    return 0; // storage disabled
  }
}

export function writeSceneScroll(bookId: string, sceneId: string, surface: ScrollSurface, scrollTop: number): void {
  if (!Number.isFinite(scrollTop) || scrollTop < 0) return;
  try {
    window.sessionStorage.setItem(key(bookId, sceneId, surface), String(Math.min(Math.round(scrollTop), MAX_SCROLL)));
  } catch {
    // A denied/quota-limited storage API must never interfere with writing or reading.
  }
}

/** Invoked on login, logout, expired session and cross-tab identity announcements. */
export function clearSceneScrollPositions(): void {
  if (typeof window === "undefined") return;
  try {
    const storage = window.sessionStorage;
    for (let i = storage.length - 1; i >= 0; i--) {
      const entry = storage.key(i);
      if (entry && (entry.startsWith(PREFIX) || entry.startsWith(CATALOG_PREFIX) || entry.startsWith(ACTIVE_PREFIX))) storage.removeItem(entry);
    }
  } catch {
    // Session data can be unavailable in private contexts. There is no privileged data here.
  }
}

/** Catalog keys contain only scope, book, kind and form identity; values are numeric offsets. */
export function catalogScrollKey(scope: string, bookId: string, kind: string, formId: string): string {
  return CATALOG_PREFIX + JSON.stringify([scope, bookId, kind, formId]);
}

function activePrefix(scope: string, bookId: string, kind: string): string {
  return ACTIVE_PREFIX + JSON.stringify([scope, bookId, kind]).slice(0, -1) + ",";
}

export function setActiveCatalogForm(scope: string, bookId: string, kind: string, formId: string | null): void {
  try {
    const prefix = activePrefix(scope, bookId, kind);
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const entry = sessionStorage.key(i);
      if (entry?.startsWith(prefix)) sessionStorage.removeItem(entry);
    }
    if (formId !== null) sessionStorage.setItem(prefix + JSON.stringify(formId) + "]", "1");
  } catch { /* Storage is optional. */ }
}

export function readActiveCatalogForm(scope: string, bookId: string, kind: string): string | null {
  try {
    const prefix = activePrefix(scope, bookId, kind);
    for (let i = 0; i < sessionStorage.length; i++) {
      const entry = sessionStorage.key(i);
      if (!entry?.startsWith(prefix) || sessionStorage.getItem(entry) !== "1") continue;
      const parts: unknown = JSON.parse(entry.slice(ACTIVE_PREFIX.length));
      if (Array.isArray(parts) && parts.length === 4 && typeof parts[3] === "string") return parts[3];
    }
  } catch { /* Storage is optional or corrupt. */ }
  return null;
}

/** Keep only the accepted session's catalog keys, including after a full page reload. */
export function adoptCatalogScrollScope(scope: string | null): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const entry = sessionStorage.key(i);
      if (!entry) continue;
      const prefix = entry.startsWith(CATALOG_PREFIX) ? CATALOG_PREFIX : entry.startsWith(ACTIVE_PREFIX) ? ACTIVE_PREFIX : null;
      if (!prefix) continue;
      try {
        const parts: unknown = JSON.parse(entry.slice(prefix.length));
        if (!Array.isArray(parts) || parts[0] !== scope) sessionStorage.removeItem(entry);
      } catch { sessionStorage.removeItem(entry); }
    }
  } catch { /* Storage is optional. */ }
}

export function clearCatalogScrollPositions(scope: string, bookId: string, kind: string): void {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const entry = sessionStorage.key(i);
      if (!entry) continue;
      const prefix = entry.startsWith(CATALOG_PREFIX) ? CATALOG_PREFIX : entry.startsWith(ACTIVE_PREFIX) ? ACTIVE_PREFIX : null;
      if (!prefix) continue;
      try {
        const parts: unknown = JSON.parse(entry.slice(prefix.length));
        if (Array.isArray(parts) && parts[0] === scope && parts[1] === bookId && parts[2] === kind) sessionStorage.removeItem(entry);
      } catch { /* Ignore malformed keys. */ }
    }
  } catch { /* Storage is optional. */ }
}

function readPosition(storageKey: string): number {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (raw === null) return 0;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 && value <= MAX_SCROLL ? value : 0;
  } catch { return 0; }
}
function writePosition(storageKey: string, position: number): void {
  if (!Number.isFinite(position) || position < 0) return;
  try { sessionStorage.setItem(storageKey, String(Math.min(Math.round(position), MAX_SCROLL))); } catch { /* Storage is optional. */ }
}

/** Restore only after the relevant authorized surface has mounted, without moving focus. */
export function useScrollRestoration<T extends HTMLElement>(storageKey: string | null, ready: boolean | string | null, surface?: boolean) {
  const ref = useRef<T | null>(null);
  const pending = useRef<{ stop: () => void; lastApplied: number } | null>(null);

  const interruptedKey = useRef<string | null>(null);
  const observedKey = useRef<string | null>(null);
  const observedSurface = useRef(surface);
  useLayoutEffect(() => {
    if (observedKey.current !== storageKey || observedSurface.current !== surface) {
      observedKey.current = storageKey;
      observedSurface.current = surface;
      interruptedKey.current = null;
    }
    if (!storageKey || !ref.current) return;
    const element = ref.current;
    function interrupt() { interruptedKey.current = storageKey; pending.current?.stop(); }
    function interruptKey(event: KeyboardEvent) {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) interrupt();
    }
    element.addEventListener("wheel", interrupt, { passive: true });
    element.addEventListener("touchstart", interrupt, { passive: true });
    element.addEventListener("pointerdown", interrupt, { passive: true });
    element.addEventListener("keydown", interruptKey);
    return () => {
      element.removeEventListener("wheel", interrupt);
      element.removeEventListener("touchstart", interrupt);
      element.removeEventListener("pointerdown", interrupt);
      element.removeEventListener("keydown", interruptKey);
    };
  }, [storageKey, ready, surface]);

  useLayoutEffect(() => {
    if (!storageKey || !ready || interruptedKey.current === storageKey) return;
    const element = ref.current;
    if (!element) return;
    const position = readPosition(storageKey);
    let stopped = false;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    function stop() {
      stopped = true;
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      pending.current = null;
    }
    function restore() {
      if (stopped || !element) return;
      element.scrollTop = position;
      if (pending.current) pending.current.lastApplied = element.scrollTop;
      if (element.scrollTop >= position - 1) stop();
    }
    pending.current = { stop, lastApplied: element.scrollTop };
    restore();
    if (!stopped && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(restore);
      resizeObserver.observe(element);
    }
    if (!stopped && typeof MutationObserver !== "undefined") {
      mutationObserver = new MutationObserver(restore);
      mutationObserver.observe(element, { subtree: true, childList: true });
    }
    const timeout = window.setTimeout(stop, 1_500);
    return () => {
      stop();
      window.clearTimeout(timeout);
    };
  }, [storageKey, ready, surface]);

  function onScroll(event: UIEvent<T>) {
    if (!storageKey || event.currentTarget !== ref.current) return;
    // CSS can switch the scroll container before matchMedia causes React to
    // move the ref. Ignore the old container's browser-generated reset.
    if (surface !== undefined && getComputedStyle(event.currentTarget).overflowY === "visible") return;
    const position = event.currentTarget.scrollTop;
    if (!ready) {
      if (interruptedKey.current === storageKey) writePosition(storageKey, position);
      return;
    }
    if (pending.current) {
      if (Math.abs(position - pending.current.lastApplied) < 1) return;
      pending.current.stop();
    }
    writePosition(storageKey, position);
  }
  function save() {
    if (storageKey && ready && ref.current) writePosition(storageKey, ref.current.scrollTop);
  }
  return { ref, onScroll, save };
}

export function useSceneScrollRestoration<T extends HTMLElement>(bookId: string, sceneId: string | null, surface: ScrollSurface, readyToken: string | null) {
  return useScrollRestoration<T>(sceneId ? key(bookId, sceneId, surface) : null, sceneId ? readyToken : null);
}
