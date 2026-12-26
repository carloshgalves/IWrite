"use client";

import { hashKey, useQueryClient, type Query, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  markReconciliationStart,
  purgeAuthenticatedCaches,
} from "@/features/auth/session-cache";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { clearSceneScrollPositions } from "@/features/workspace/scene-scroll";
import { beginOfflineValidation, rejectOfflineValidation, suspendOfflineWorkingSet } from "@/features/offline/working-set";
import { beginSessionValidation, endSessionValidation, UnboundSessionResponseError } from "@/features/auth/session-validation";
import type { AuthenticatedSession } from "@/features/auth/api/auth-api";

const CHANNEL_NAME = "iwrite-session-sync";
const STORAGE_KEY = "iwrite-session-sync";
/** A broadcast and a focus/visibility event landing within this window are one real-world event,
 *  not two — the broadcast path already runs the strictest possible reaction. */
const DEDUPE_WINDOW_MS = 300;

/** Identifies this tab's own BroadcastChannel messages, nothing else about it. A `BroadcastChannel`
 *  only exempts the exact instance that sent a message from receiving it back — a second instance in
 *  the very same tab (which is what the listener below is) gets it like any other tab would. Without
 *  this, a tab announcing its own login/logout would immediately react to itself: wipe the cache it
 *  just populated and ask /api/auth/me again for no reason. One random token per page load, never a
 *  user, tenant, or session identifier. */
const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** A monotonically distinct suffix for every storage write. `storage` events only fire in other tabs
 *  when the value actually *changes* — writing the same constant TAB_ID on every call (the original
 *  bug) means only the very first announcement in a tab's lifetime ever produces an event, and every
 *  later login/logout from that same tab silently writes the value it already wrote before. A
 *  counter is enough on its own (it never repeats within a tab's lifetime), but `crypto.randomUUID`
 *  is preferred where available so the value carries no positional information either. */
let storageNonceCounter = 0;
function randomNonce(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  storageNonceCounter += 1;
  return `${Date.now()}-${storageNonceCounter}-${Math.random().toString(36).slice(2)}`;
}

/** Tells every other same-origin tab "go check your session again" — nothing else. No email, no
 *  user or tenant id, no cookie or CSRF token: the event is opaque by design, so there is nothing in
 *  it worth intercepting, and nothing for a receiving tab to retransmit. */
export function announceSessionChanged(): void {
  if (typeof window === "undefined") return;
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(TAB_ID);
    channel.close();
    return;
  }
  try {
    // Only OTHER tabs receive a `storage` event for this write — the tab that wrote it never does,
    // which is exactly the property that keeps this from looping. The `TAB_ID:` prefix is only there
    // so a receiving tab can still recognize (and, in principle, ignore) its own writes; the nonce
    // after it exists purely to make every single write a distinct value so the event actually fires
    // — this never depends on a prior removeItem, and never touches any other key.
    window.localStorage.setItem(STORAGE_KEY, `${TAB_ID}:${randomNonce()}`);
  } catch {
    // Storage disabled (private browsing, quota exceeded) — no cross-tab signal, same degraded
    // posture as a browser with neither BroadcastChannel nor a working `storage` event.
  }
}

async function refetchSession(client: QueryClient) {
  await client.refetchQueries({ queryKey: SESSION_QUERY_KEY, exact: true }, { throwOnError: true });
}

/** The opaque namespace partitions accounts and workspaces; it does not confer Book access. */
function sameSession(a: AuthenticatedSession | null | undefined, b: AuthenticatedSession | null | undefined) {
  return Boolean(a?.draftScope && b?.draftScope && a.draftScope === b.draftScope &&
    a.activeWorkspace.role === b.activeWorkspace.role);
}

// Only server projections carrying effective Book/Scene authority can validate a mounted surface.
function isAuthorityQuery(key: readonly unknown[]) {
  return (key[0] === "books" && key.length <= 2) ||
    (key[0] === "scenes" && key.length === 2 && key[1] !== "empty") ||
    (key[0] === "dashboard" && key[1] === "me");
}

function authorityProjection(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(authorityProjection);
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if ("capabilities" in item || "canEditContent" in item) {
    return { id: item.id, role: item.role, relationship: item.relationship,
      capabilities: item.capabilities, contextualCapabilities: item.contextualCapabilities,
      canEditContent: item.canEditContent };
  }
  return null;
}

async function drainMutations(queryClient: QueryClient): Promise<void> {
  if (!queryClient.isMutating()) return;
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => { unsubscribe(); reject(new Error("Pending mutation")); }, 15000);
    const unsubscribe = queryClient.getMutationCache().subscribe(() => {
      if (!queryClient.isMutating()) { clearTimeout(timeout); unsubscribe(); resolve(); }
    });
    if (!queryClient.isMutating()) { clearTimeout(timeout); unsubscribe(); resolve(); }
  });
}

/** The offline copy already belongs to the identity that replaced this tab's: the login that brought
 *  it in discarded the older one. Noticing the switch late is no evidence against the newer copy. */
function offlineCopyIsOfNewIdentity(scope: string | null | undefined, previous: AuthenticatedSession | null | undefined,
  current: AuthenticatedSession | null | undefined) {
  return Boolean(current?.draftScope && scope === current.draftScope && previous?.draftScope !== current.draftScope);
}

async function reconcile(queryClient: QueryClient, requiredAuthorities: Map<string, Query>): Promise<boolean> {
  const validation = beginOfflineValidation();
  const previous = queryClient.getQueryData<AuthenticatedSession | null>(SESSION_QUERY_KEY);
  queryClient.getQueryCache().findAll({ predicate: query => query.isActive() && isAuthorityQuery(query.queryKey) })
    .forEach(query => requiredAuthorities.set(query.queryHash, query));
  // A history navigation while the tab is shielded must not activate a stale, unobserved cache.
  queryClient.removeQueries({ type: "inactive", predicate: query =>
    query.getObserversCount() === 0 && hashKey(query.queryKey) !== hashKey(SESSION_QUERY_KEY) });
  // Pending mutations stay tracked through their local callbacks even when a stale success purges.
  await queryClient.cancelQueries();
  await drainMutations(queryClient);
  await refetchSession(queryClient);
  const current = queryClient.getQueryData<AuthenticatedSession | null>(SESSION_QUERY_KEY);
  if (!sameSession(previous, current)) {
    if (!offlineCopyIsOfNewIdentity(validation.scope, previous, current)) rejectOfflineValidation(validation);
    requiredAuthorities.clear();
    purgeAuthenticatedCaches(queryClient, true);
    clearSceneScrollPositions();
    return false;
  }

  const checked = new Set<string>();
  let changed = false;
  for (;;) {
    // A route or selection can change while requests are in flight, including through browser
    // history. Validate newly observed Book/Scene authority before releasing the shield.
    queryClient.getQueryCache().findAll({ predicate: query => query.isActive() && isAuthorityQuery(query.queryKey) })
      .forEach(query => requiredAuthorities.set(query.queryHash, query));
    const pending = Array.from(requiredAuthorities.values()).filter(query => !checked.has(query.queryHash));
    if (!pending.length) break;
    const before = pending.map(query => JSON.stringify(authorityProjection(query.state.data)));
    // Calling fetch directly propagates denial and transport errors, unlike refetchQueries' default.
    await Promise.all(pending.map(query => query.fetch()));
    pending.forEach((query, index) => {
      checked.add(query.queryHash);
      if (before[index] !== JSON.stringify(authorityProjection(query.state.data))) changed = true;
    });
  }
  // The cookie can change while authority requests are in flight. Confirm the identity again
  // before accepting any of their projections; a cross-tab signal may have been missed.
  await refetchSession(queryClient);
  const confirmed = queryClient.getQueryData<AuthenticatedSession | null>(SESSION_QUERY_KEY);
  if (!sameSession(current, confirmed)) {
    if (!offlineCopyIsOfNewIdentity(validation.scope, current, confirmed)) rejectOfflineValidation(validation);
    requiredAuthorities.clear();
    purgeAuthenticatedCaches(queryClient, true);
    clearSceneScrollPositions();
    return false;
  }
  rejectOfflineValidation(validation);
  if (changed) {
    purgeAuthenticatedCaches(queryClient, true);
    clearSceneScrollPositions();
    requiredAuthorities.clear();
    return false;
  }
  // Unobserved entries have not been reauthorized and must not become visible later from staleTime.
  queryClient.removeQueries({ type: "inactive", predicate: query =>
    query.getObserversCount() === 0 && hashKey(query.queryKey) !== hashKey(SESSION_QUERY_KEY) });
  requiredAuthorities.clear();
  return true;
}

/**
 * Mounted once at the app root (inside SessionGuard). Reacts to another tab's login/logout
 * (BroadcastChannel, or a `storage` event when it is unavailable) and to this tab regaining focus,
 * in both cases by asking /api/auth/me again rather than trusting anything carried in the trigger.
 * Returns whether that check is in flight, so the caller can block the protected UI meanwhile.
 */
export function useSessionReconciliation(pathname: string) {
  const queryClient = useQueryClient();
  const [isReconciling, setIsReconciling] = useState(false);
  const [validationFailed, setValidationFailed] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [shieldRevision, setShieldRevision] = useState(0);
  const retryRef = useRef<() => void>(() => undefined);

  // Refs, not state: these coordinate overlapping async triggers within one effect's lifetime and
  // must never themselves cause a render.
  const runningRef = useRef(false);
  const rerunPendingRef = useRef(false);
  const lastRunRef = useRef(0);
  const unmountedRef = useRef(false);
  const validationTokenRef = useRef<symbol | null>(null);
  const awayRef = useRef(false);
  const requiredAuthoritiesRef = useRef(new Map<string, Query>());
  const failedPathRef = useRef(pathname);
  const currentPathRef = useRef(pathname);

  useEffect(() => {
    // A failed Book no longer gates a different route once the old protected tree was discarded.
    currentPathRef.current = pathname;
    if (validationFailed && failedPathRef.current !== pathname) {
      requiredAuthoritiesRef.current.clear();
      failedPathRef.current = pathname;
    }
  }, [pathname, validationFailed]);

  useEffect(() => {
    unmountedRef.current = false;

    function shieldProtectedTree() {
      // This is synchronous: the browser may paint a resumed tab before React commits an update.
      document.documentElement.classList.add("session-shield");
      document.querySelectorAll<HTMLElement>("[data-session-protected]").forEach(element => {
        element.setAttribute("inert", "");
        element.setAttribute("aria-hidden", "true");
      });
      if (!validationTokenRef.current) {
        failedPathRef.current = currentPathRef.current;
        markReconciliationStart(queryClient);
        const priorSession = queryClient.getQueryData<AuthenticatedSession | null>(SESSION_QUERY_KEY);
        validationTokenRef.current = beginSessionValidation(priorSession?.draftScope ?? null);
        // A response started under the old cookie must not revoke or repopulate the next identity.
        void queryClient.cancelQueries();
      }
      setIsReconciling(true);
    }

    async function runReconciliation() {
      suspendOfflineWorkingSet();
      shieldProtectedTree();
      if (runningRef.current) {
        // A second (or third) trigger arrived mid-check — e.g. a fast logout-then-login in another
        // tab, or focus and visibilitychange landing back to back. Its answer might already be stale
        // by the time the current check resolves, so one more pass is queued instead of trusting
        // whichever fetch happens to land first.
        rerunPendingRef.current = true;
        return;
      }
      runningRef.current = true;
      setValidationFailed(false);
      let accepted = false;
      try {
        do {
          rerunPendingRef.current = false;
          const preserved = await reconcile(queryClient, requiredAuthoritiesRef.current);
          if (!preserved && !unmountedRef.current) setEpoch(value => value + 1);
        } while (rerunPendingRef.current);
        accepted = true;
      } catch (error) {
        if (error instanceof UnboundSessionResponseError && error.status === 401) {
          // An anonymous denial may be an expired session or a response for an old cookie. Ask the
          // server again before ending anything; never let the old response revoke a newer account.
          try { await refetchSession(queryClient); } catch { /* Authority remains unknown. */ }
        }
        purgeAuthenticatedCaches(queryClient, true);
        clearSceneScrollPositions();
        const ended = queryClient.getQueryData(SESSION_QUERY_KEY) === null;
        const current = queryClient.getQueryData<AuthenticatedSession | null>(SESSION_QUERY_KEY);
        const switched = error instanceof UnboundSessionResponseError && error.status === 401 &&
          Boolean(current?.draftScope && current.draftScope !== error.expectedScope);
        if (ended || switched) {
          requiredAuthoritiesRef.current.clear();
          accepted = true;
        }
        if (!unmountedRef.current) {
          setEpoch(value => value + 1);
          // A protected request may have observed 401 during validation and ended the session.
          setValidationFailed(!ended && !switched);
        }
      } finally {
        lastRunRef.current = Date.now();
        runningRef.current = false;
        if (accepted && !awayRef.current && validationTokenRef.current) {
          endSessionValidation(validationTokenRef.current);
          validationTokenRef.current = null;
        }
        if (!unmountedRef.current) {
          if (!awayRef.current) setIsReconciling(false);
          setShieldRevision(value => value + 1);
        }
      }
    }
    retryRef.current = () => { void runReconciliation(); };

    let channel: BroadcastChannel | undefined;
    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY || event.newValue == null) return;
      // Every value is "<TAB_ID>:<nonce>" now (see announceSessionChanged) — only the prefix before
      // the first colon identifies the emitter, so a fresh nonce on every publication from another
      // tab still reaches here, while this tab's own writes are still recognized and skipped.
      const emitterTabId = event.newValue.split(":", 1)[0];
      if (emitterTabId === TAB_ID) return;
      clearSceneScrollPositions();
      void runReconciliation();
    }

    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data === TAB_ID) return;
        clearSceneScrollPositions();
        void runReconciliation();
      };
    } else {
      window.addEventListener("storage", onStorage);
    }

    function onFocusLike() {
      if (!navigator.onLine || document.visibilityState === "hidden") return;
      const returning = awayRef.current;
      awayRef.current = false;
      // A broadcast/storage trigger is never deduped this way — every distinct remote announcement
      // still runs its own reconciliation (or queues one, above). Only focus and visibilitychange,
      // which routinely fire back to back, synchronously, for the same real-world event, are
      // collapsed into one. lastRunRef is stamped right here, before runReconciliation() is even
      // called — not only in its own finally block once the run completes — precisely so that the
      // second of the pair (fired moments later in the same tick) sees a fresh stamp and returns
      // here instead of reaching runReconciliation() at all. Reaching it would not start a second
      // concurrent run (runningRef already guards that), but it would queue a real rerun for when
      // the first one finishes — correct for a genuinely new remote event arriving mid-check, wrong
      // for what is really one user action reported twice.
      if (!returning && (runningRef.current || !validationTokenRef.current) && Date.now() - lastRunRef.current < DEDUPE_WINDOW_MS) return;
      lastRunRef.current = Date.now();
      void runReconciliation();
    }
    window.addEventListener("focus", onFocusLike);
    const onBlur = () => { awayRef.current = true; shieldProtectedTree(); suspendOfflineWorkingSet(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") onBlur();
      else onFocusLike();
    };
    window.addEventListener("blur", onBlur);
    const onOnline = () => { void runReconciliation(); };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      unmountedRef.current = true;
      if (validationTokenRef.current) endSessionValidation(validationTokenRef.current);
      validationTokenRef.current = null;
      retryRef.current = () => undefined;
      channel?.close();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocusLike);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [queryClient]);

  return { isReconciling, validationFailed, epoch, shieldRevision, retry: () => retryRef.current() };
}
