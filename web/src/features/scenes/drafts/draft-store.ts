import { clearUnstoredDrafts } from "@/features/catalog/unstored-drafts";
import type { UpdateSceneContentRequest } from "@/features/scenes/types";
const PREFIX = "iwrite.draft.v1:";
const CATALOG_PREFIX = "iwrite.catalog-draft.v1:";
const OWNER = "iwrite.draft-owner.v1";
const EPOCH = "iwrite.draft-epoch.v1";
const LEAVING = "iwrite.draft-leaving.v1";
const RETENTION_MS = 7 * 86400_000;
const MAX_RECORD_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
export type LocalDraft = {
  id: string; scope: string; bookId: string; sceneId: string; baseRevision: number;
  contentJson: string; contentText: string; updatedAt: number;
  /** Immutable request survives a lost acknowledgement and reload. */
  pending: UpdateSceneContentRequest | null;
};
const keyFor = (d: LocalDraft) => PREFIX + JSON.stringify([d.scope, d.bookId, d.sceneId, d.id]);
let memoryEpoch = 0;
const bytes = (value: string) => value.length * 2;
export function draftEpoch(): string {
  try { return `${memoryEpoch}:${localStorage.getItem(EPOCH) ?? ""}`; } catch { return "unavailable"; }
}
const isDraftKey = (key: string) => key.startsWith(PREFIX) || key.startsWith(CATALOG_PREFIX);
/** Leaving on purpose, or another identity: nothing of the previous owner may stay on the device. */
export function clearDrafts(): void {
  clearUnstoredDrafts();
  memoryEpoch += 1;
  try { localStorage.setItem(EPOCH, crypto.randomUUID()); } catch { /* Cleanup must still run at quota. */ }
  try {
    Object.keys(localStorage).filter(isDraftKey).forEach(k => localStorage.removeItem(k));
    localStorage.removeItem(OWNER);
    localStorage.removeItem(LEAVING);
  } catch { /* Storage disabled. Recovery also remains unavailable. */ }
}
/**
 * The session ended without its owner asking to leave: expiry, revocation or a server restart. The
 * stored copies wait for that same account, and {@link adoptDraftScope} removes them if another one
 * signs in. Only this tab stops writing: advancing the shared epoch would silence another tab that
 * already holds the owner's next session.
 */
export function suspendDrafts(): void {
  clearUnstoredDrafts();
  memoryEpoch += 1;
}
/** Records the intention to leave, so losing the logout's answer cannot turn it into an expiry. */
export function markLeaving(): void {
  try { localStorage.setItem(LEAVING, "1"); } catch { /* The confirmed logout still clears. */ }
}
export function adoptDraftScope(scope: string | null): void {
  try {
    removeExpiredDrafts();
    const owner = localStorage.getItem(OWNER);
    if (!scope) {
      if (owner && !localStorage.getItem(LEAVING)) suspendDrafts();
      else clearDrafts();
      return;
    }
    if (owner !== scope) clearDrafts();
    localStorage.setItem(OWNER, scope);
    localStorage.removeItem(LEAVING);
  } catch { /* The editor reports unavailable persistence. */ }
}
/** Without this, copies of someone who never signs in again would outlive the retention promised. */
function removeExpiredDrafts(): void {
  for (const key of Object.keys(localStorage).filter(isDraftKey)) {
    try {
      const { updatedAt } = JSON.parse(localStorage.getItem(key) ?? "null") as { updatedAt: number };
      if (Date.now() - updatedAt <= RETENTION_MS) continue;
    } catch { /* Unreadable, so unrecoverable. */ }
    localStorage.removeItem(key);
  }
}
/** Shared bounded storage for scene and catalog snapshots. */
export function writeDraftSnapshot(key: string, value: string, previousKey?: string | null): boolean {
  try {
    if (bytes(value) > MAX_RECORD_BYTES) return false;
    const used = Object.keys(localStorage).filter(k => isDraftKey(k) && k !== key && k !== previousKey)
      .reduce((total, k) => total + bytes(localStorage.getItem(k) ?? ""), 0);
    if (used + bytes(value) > MAX_TOTAL_BYTES) return false;
    localStorage.setItem(key, value);
    localStorage.removeItem(LEAVING);
    if (previousKey && previousKey !== key) localStorage.removeItem(previousKey);
    return true;
  } catch { return false; }
}
export const catalogDraftPrefix = CATALOG_PREFIX;
export const draftRetentionMs = RETENTION_MS;
export function writeDraft(draft: LocalDraft, previous?: LocalDraft | null): boolean {
  const key = keyFor(draft);
  const previousKey = previous?.scope === draft.scope && previous.bookId === draft.bookId && previous.sceneId === draft.sceneId
    ? keyFor(previous) : null;
  return writeDraftSnapshot(key, JSON.stringify(draft), previousKey);
}
export function removeDraft(draft: LocalDraft): void {
  try { localStorage.removeItem(keyFor(draft)); } catch { /* Storage disabled. */ }
}
function validPending(pending: LocalDraft["pending"]): boolean {
  return pending === null || (typeof pending === "object" && pending !== null &&
    typeof pending.contentJson === "string" && typeof pending.contentText === "string" &&
    typeof pending.operationId === "string" && pending.operationId.length > 0 &&
    Number.isInteger(pending.expectedContentRevision) && pending.expectedContentRevision >= 0 &&
    (pending.source === "AUTO_SAVE" || pending.source === "MANUAL_SAVE"));
}
export function listDrafts(scope: string, bookId: string, sceneId: string): LocalDraft[] {
  try {
    const found: LocalDraft[] = [];
    for (const key of Object.keys(localStorage).filter(k => k.startsWith(PREFIX))) {
      try {
        const d = JSON.parse(localStorage.getItem(key) ?? "null") as LocalDraft;
        if (!d || !validPending(d.pending) || keyFor(d) !== key || typeof d.contentJson !== "string" || typeof d.contentText !== "string" ||
            !Number.isInteger(d.baseRevision) || d.baseRevision < 0 || !Number.isFinite(d.updatedAt) ||
            Date.now() - d.updatedAt > RETENTION_MS) {
          localStorage.removeItem(key); continue;
        }
        if (d.scope === scope && d.bookId === bookId && d.sceneId === sceneId) found.push(d);
      } catch { localStorage.removeItem(key); }
    }
    return found.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch { return []; }
}
export function clearSceneDrafts(scope: string, bookId: string, sceneId: string): void {
  listDrafts(scope, bookId, sceneId).forEach(removeDraft);
}
