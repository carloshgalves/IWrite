const PREFIX = "iwrite.offline.v1:";
const OWNER = "iwrite.offline-owner.v1";
const EPOCH = "iwrite.offline-epoch.v1";
export const OFFLINE_CHANGED = "iwrite-offline-changed";
const DAY_MS = 86400_000;
const MAX_RECORD_BYTES = 1024 * 1024;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;

/** Only a successful resource-scoped server response may create this snapshot. No edit authority. */
export type OfflineScene = {
  scope: string; sceneId: string; bookId: string; title: string; contentText: string;
  contentRevision: number; validatedAt: string; expiresAt: string;
};
type StoredScene = { scene: OfflineScene; savedAt: number; deadline: number };
type Validation = { scope: string; epoch: string | null; startedAt: number };
let memoryEpoch = 0;

function changed() { window.dispatchEvent(new Event(OFFLINE_CHANGED)); }
function epoch() { return `${memoryEpoch}:${localStorage.getItem(EPOCH) ?? ""}`; }
function keys() { return Object.keys(localStorage).filter(key => key.startsWith(PREFIX)); }

export function invalidateOfflineWorkingSet(): void {
  memoryEpoch += 1;
  try {
    localStorage.setItem(EPOCH, crypto.randomUUID());
  } catch { /* In-memory generation still rejects outstanding responses in this tab. */ }
  try {
    localStorage.removeItem(OWNER);
    keys().forEach(key => localStorage.removeItem(key));
  } catch { /* Disabled storage never grants a readable working set. */ }
  changed();
}

/** Called only after the session query has accepted the server's namespace. */
export function adoptOfflineScope(scope: string | null): void {
  try {
    if (!scope || localStorage.getItem(OWNER) !== scope) invalidateOfflineWorkingSet();
    if (scope) localStorage.setItem(OWNER, scope);
  } catch { /* Offline persistence is optional; fail closed. */ }
}

export function beginOfflineValidation(scope: string): Validation {
  try { return { scope, epoch: epoch(), startedAt: Date.now() }; }
  catch { return { scope, epoch: null, startedAt: Date.now() }; }
}

export function rejectOfflineValidation(validation: Validation): void {
  try {
    if (validation.epoch !== null && validation.epoch === epoch() && localStorage.getItem(OWNER) === validation.scope) {
      invalidateOfflineWorkingSet();
    }
  } catch { /* No usable persistence. */ }
}

function validScene(scene: OfflineScene): boolean {
  if (!scene || typeof scene !== "object") return false;
  if (![scene.scope, scene.sceneId, scene.bookId, scene.title, scene.contentText, scene.validatedAt, scene.expiresAt]
    .every(value => typeof value === "string")) return false;
  const duration = Date.parse(scene.expiresAt) - Date.parse(scene.validatedAt);
  return Boolean(scene.scope && scene.sceneId && scene.bookId) && Number.isSafeInteger(scene.contentRevision) &&
    scene.contentRevision >= 0 && duration > 0 && duration <= DAY_MS;
}

export function saveOfflineScene(scene: OfflineScene, validation: Validation): boolean {
  try {
    if (!validScene(scene) || validation.epoch === null || epoch() !== validation.epoch ||
      scene.scope !== validation.scope || localStorage.getItem(OWNER) !== scene.scope) return false;
    // Delay, server clock skew and reading locally cannot move the deadline past request start + 24h.
    const duration = Date.parse(scene.expiresAt) - Date.parse(scene.validatedAt);
    const deadline = Math.min(Date.parse(scene.expiresAt), validation.startedAt + duration);
    const now = Date.now();
    if (now < validation.startedAt || now >= deadline) return false;
    // Project an allowlist rather than persisting arbitrary authenticated response fields.
    const snapshot: OfflineScene = {
      scope: scene.scope, sceneId: scene.sceneId, bookId: scene.bookId, title: scene.title,
      contentText: scene.contentText, contentRevision: scene.contentRevision,
      validatedAt: scene.validatedAt, expiresAt: scene.expiresAt,
    };
    const value = JSON.stringify({ scene: snapshot, savedAt: now, deadline });
    const key = PREFIX + JSON.stringify([scene.scope, scene.bookId, scene.sceneId]);
    if (value.length * 2 > MAX_RECORD_BYTES) return false;
    const used = keys().filter(k => k !== key).reduce((total, k) => total + (localStorage.getItem(k)?.length ?? 0) * 2, 0);
    if (used + value.length * 2 > MAX_TOTAL_BYTES) return false;
    localStorage.setItem(key, value);
    changed();
    return true;
  } catch { return false; }
}

/** Every read checks the persisted deadline. No read writes or renews an authorization. */
export function offlineScope(): string | null {
  try { return localStorage.getItem(OWNER); } catch { return null; }
}

export function readOfflineWorkingSet(expectedScope?: string | null): { scenes: StoredScene[]; expired: boolean } {
  const scenes: StoredScene[] = [];
  let expired = false;
  try {
    const scope = localStorage.getItem(OWNER);
    if (!scope || (expectedScope !== undefined && scope !== expectedScope)) return { scenes, expired };
    for (const key of keys()) {
      try {
        const entry = JSON.parse(localStorage.getItem(key) ?? "null") as StoredScene;
        if (!entry || !validScene(entry.scene) || entry.scene.scope !== scope ||
          key !== PREFIX + JSON.stringify([scope, entry.scene.bookId, entry.scene.sceneId]) ||
          !Number.isFinite(entry.savedAt) || !Number.isFinite(entry.deadline) ||
          entry.deadline > Date.parse(entry.scene.expiresAt) || entry.deadline - entry.savedAt > DAY_MS) continue;
        if (Date.now() < entry.savedAt || Date.now() >= entry.deadline) { expired = true; continue; }
        scenes.push(entry);
      } catch { /* A corrupt record never authorizes a read. */ }
    }
  } catch { return { scenes: [], expired: false }; }
  return { scenes, expired };
}
