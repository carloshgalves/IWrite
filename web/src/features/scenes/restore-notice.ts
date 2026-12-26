"use client";

/**
 * A restore whose outcome the author has not seen yet. A failed session check discards the whole
 * protected tree, so this cannot live in the editor. It stays in this tab's memory and holds only
 * identifiers: never manuscript text, and nothing that grants or proves access.
 */
export type RestoreNotice = {
  readonly scope: string;
  readonly bookId: string;
  readonly sceneId: string;
  /** Before the request leaves, the version is certainly not restored; afterwards it is unknown. */
  readonly requested: boolean;
  /** The author chose to discard local text, which stays in place until the restore is confirmed. */
  readonly keepsLocalText: boolean;
};

let current: RestoreNotice | null = null;
const listeners = new Set<() => void>();

function set(next: RestoreNotice | null): void {
  if (current === next) return;
  current = next;
  listeners.forEach(listener => listener());
}

export function readRestoreNotice(): RestoreNotice | null { return current; }

export function recordRestoreNotice(notice: RestoreNotice): RestoreNotice {
  set(notice);
  return notice;
}

/** Removes only the given notice: an older restore must not silence a newer one. */
export function clearRestoreNotice(notice: RestoreNotice | null): void {
  if (notice && current === notice) set(null);
}

/** Another account or workspace ends it. A missing session does not: the same author may return. */
export function adoptRestoreNoticeScope(scope: string | null): void {
  if (scope && current && current.scope !== scope) set(null);
}

export function subscribeRestoreNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
