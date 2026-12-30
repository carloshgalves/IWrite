"use client";

/**
 * - `running`: some editor of this tab is still working on it, even one the author has left.
 * - `not-sent`: it stopped before the request left, so the version is certainly not restored.
 * - `restored`: the server confirmed it, but no editor was there to show it.
 * - `refused`: the server answered that it did not apply it.
 * - `unknown`: the request left and no answer says what became of it.
 */
export type RestoreOutcome = "running" | "not-sent" | "restored" | "refused" | "unknown";

/**
 * A restore whose outcome the author has not seen yet. A failed session check discards the whole
 * protected tree, so this cannot live in the editor. It stays in this tab's memory and holds only
 * identifiers: never manuscript text, and nothing that grants or proves access.
 */
export type RestoreNotice = {
  readonly scope: string;
  readonly bookId: string;
  readonly sceneId: string;
  readonly outcome: RestoreOutcome;
  /** The author chose to discard local text, which stays in place until the restore is confirmed. */
  readonly keepsLocalText: boolean;
  /** With `restored`: scene text older than this revision is not the restored one yet. */
  readonly restoredRevision?: number;
};

// One per scene: restoring another scene must not silence this one.
const notices = new Map<string, RestoreNotice>();
const listeners = new Set<() => void>();

function keyOf(scope: string, bookId: string, sceneId: string) { return JSON.stringify([scope, bookId, sceneId]); }
function noticeKey(notice: RestoreNotice) { return keyOf(notice.scope, notice.bookId, notice.sceneId); }
function notify() { listeners.forEach(listener => listener()); }

export function readRestoreNotice(scope: string, bookId: string, sceneId: string): RestoreNotice | null {
  return notices.get(keyOf(scope, bookId, sceneId)) ?? null;
}

export function startRestoreNotice(notice: Omit<RestoreNotice, "outcome" | "restoredRevision">): RestoreNotice {
  const started: RestoreNotice = { ...notice, outcome: "running" };
  notices.set(noticeKey(started), started);
  notify();
  return started;
}

/** Applies only while the given notice stands: one ended by another account never comes back. */
export function settleRestoreNotice(
  notice: RestoreNotice,
  outcome: Exclude<RestoreOutcome, "running">,
  restoredRevision?: number
): void {
  if (notices.get(noticeKey(notice)) !== notice) return;
  notices.set(noticeKey(notice), { ...notice, outcome, restoredRevision });
  notify();
}

/** Removes only the given notice: an older restore must not silence a newer one. */
export function clearRestoreNotice(notice: RestoreNotice | null): void {
  if (!notice || notices.get(noticeKey(notice)) !== notice) return;
  notices.delete(noticeKey(notice));
  notify();
}

/** Another account or workspace ends them. A missing session does not: the same author may return. */
export function adoptRestoreNoticeScope(scope: string | null): void {
  if (!scope) return;
  const ended = Array.from(notices.entries()).filter(([, notice]) => notice.scope !== scope);
  if (!ended.length) return;
  ended.forEach(([key]) => notices.delete(key));
  notify();
}

export function subscribeRestoreNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
