// Shared by online preparation and the static reader. No persisted key or plaintext manuscript.
const RECORD = "iwrite.offline.v2", OWNER = "iwrite.offline-owner.v2", EPOCH = "iwrite.offline-epoch.v2";
const CLOCK = "iwrite.offline-clock.v2", FENCE = "iwrite.offline-fence.v2";
const MAX_MS = 259200000, MAX_BYTES = 256 * 1024;
export const OFFLINE_CHANGED = "iwrite-offline-changed";
let generation = 0;
let checkpointKey;
// Plaintext/keys may be discarded on lock; observable document time must survive it.
// Snapshot ids and clock metadata only. This is not a clock across browser restarts.
const documentClocks = new Map();
const encoder = new TextEncoder(), decoder = new TextDecoder();
const notify = () => window.dispatchEvent(new Event(OFFLINE_CHANGED));
const epoch = () => `${generation}:${localStorage.getItem(FENCE) ?? ""}:${localStorage.getItem(EPOCH) ?? ""}`;
const encode = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
const decode = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
const clockKeys = () => Object.keys(localStorage).filter(key => key === CLOCK || key.startsWith(`${CLOCK}:`));
function pruneClocks(keepId) {
  for (const key of clockKeys()) {
    if (JSON.parse(localStorage.getItem(key) ?? "null")?.id !== keepId) localStorage.removeItem(key);
  }
}
function ownerScope() {
  const raw = localStorage.getItem(OWNER);
  // Existing v2 copies stored the namespace alone. New adoptions also identify the write
  // so queued cleanup cannot remove a later accepted session in the same namespace.
  return raw?.startsWith("{") ? JSON.parse(raw).scope : raw;
}
export function suspendOfflineWorkingSet() {
  generation++;
  try { localStorage.setItem(FENCE, crypto.randomUUID()); } catch { /* Still fence this tab. */ }
  notify();
}
export function invalidateOfflineWorkingSet() {
  suspendOfflineWorkingSet();
  try {
    const doomed = localStorage.getItem(RECORD), owner = localStorage.getItem(OWNER);
    const previousEpoch = localStorage.getItem(EPOCH);
    let invalidation = crypto.randomUUID();
    // Fence immediately, even when a writer currently holds the mutex.
    try { localStorage.setItem(EPOCH, invalidation); }
    catch { invalidation = previousEpoch; /* Deletion can still succeed under the mutex. */ }
    notify();
    // No unlocked deletion fallback: without Web Locks new preparations are also denied.
    if (!navigator.locks) return Promise.resolve();
    return navigator.locks.request("iwrite-offline-commit", () => {
      if (localStorage.getItem(EPOCH) !== invalidation || localStorage.getItem(RECORD) !== doomed) return;
      localStorage.removeItem(RECORD); pruneClocks(null);
      if (localStorage.getItem(OWNER) === owner) localStorage.removeItem(OWNER);
      notify();
    }).catch(() => { /* Fenced ciphertext stays inaccessible if cleanup is unavailable. */ });
  } catch { return Promise.resolve(); /* Still fence this tab. */ }
}
// Accepted /me namespace, never a credential for any backend operation.
export function adoptOfflineScope(scope) {
  try {
    if (!scope || ownerScope() !== scope) void invalidateOfflineWorkingSet();
    if (scope) localStorage.setItem(OWNER, JSON.stringify({ scope, adoption: crypto.randomUUID() }));
  } catch { /* Preparation reports unavailable storage. */ }
}
export function beginOfflineValidation(scope) {
  try { return { scope: scope ?? ownerScope(), epoch: epoch(),
    invalidation: localStorage.getItem(EPOCH),
    startedAt: Date.now(), startedMono: performance.now() }; }
  catch { return { scope: scope ?? null, epoch: null, startedAt: Date.now(), startedMono: performance.now() }; }
}
function current(token) {
  return token.epoch !== null && token.epoch === epoch() && ownerScope() === token.scope;
}
export function rejectOfflineValidation(token) {
  // A snapshot replacement says nothing about when the server checked authority.
  // Conservatively revoke all preparations in this identity's invalidation epoch.
  // Only a different identity/epoch can supersede the denial; reauthorization begun
  // after it is applied receives the new epoch. Wall/server timestamps are not order proofs.
  try {
    const corresponds = () => token.epoch !== null && token.scope === ownerScope() &&
      token.invalidation === localStorage.getItem(EPOCH);
    if (!corresponds()) return;
    suspendOfflineWorkingSet();
    // Serialize the final epoch comparison with commits. Suspension has already fenced
    // pending responses, but is intentionally absent from the denial's correspondence test.
    if (!navigator.locks) { void invalidateOfflineWorkingSet(); return; }
    void navigator.locks.request("iwrite-offline-commit", () => {
      if (corresponds()) void invalidateOfflineWorkingSet();
    }).catch(() => { /* No usable storage/lock. */ });
  } catch { /* No usable storage. */ }
}
function valid(scene) {
  if (!scene || typeof scene !== "object") return false;
  const duration = Date.parse(scene.expiresAt) - Date.parse(scene.validatedAt);
  return [scene.scope, scene.bookId, scene.sceneId].every(v => typeof v === "string" && v.length > 0) &&
    typeof scene.title === "string" && typeof scene.contentText === "string" &&
    Number.isSafeInteger(scene.contentRevision) && scene.contentRevision >= 0 &&
    Array.isArray(scene.capabilities) && scene.capabilities.length === 1 && scene.capabilities[0] === "READ_MANUSCRIPT" &&
    duration > 0 && duration <= MAX_MS;
}
async function derive(password, salt) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
// Only opaque snapshot ids and elapsed budget cross this channel, never content or keys.
async function workerClock(type, id, elapsed, duration) {
  let channel, timer, finished = false;
  try {
    return await new Promise((resolve) => {
      const finish = value => { if (!finished) { finished = true; resolve(value); } };
      timer = setTimeout(() => finish({ status: "timeout" }), 3000);
      if (!navigator.serviceWorker) { finish({ status: "unavailable" }); return; }
      navigator.serviceWorker.getRegistration("/").then(registration => {
        if (finished) return;
        if (!registration?.active) { finish({ status: "unavailable" }); return; }
        channel = new MessageChannel();
        channel.port1.onmessage = event => {
          const reply = event.data;
          if (reply === null) finish({ status: "absent" });
          else if (reply?.invalid === true) finish({ status: "invalid" });
          else if (Number.isFinite(reply?.elapsed) && reply.elapsed >= 0 &&
            (reply.invalid === undefined || reply.invalid === false)) finish({ status: "anchored", elapsed: reply.elapsed });
          else finish({ status: "error" });
        };
        channel.port1.onmessageerror = () => finish({ status: "error" });
        registration.active.postMessage({ type, id, elapsed, duration }, [channel.port2]);
      }).catch(() => finish({ status: "error" }));
    });
  } catch { return { status: "error" }; }
  finally { finished = true; clearTimeout(timer); channel?.port1.close(); channel?.port2.close(); }
}
export async function saveOfflineScene(scene, token, password) {
  try {
    if (!valid(scene) || !current(token) || scene.scope !== token.scope || password.length < 16) return false;
    const duration = Date.parse(scene.expiresAt) - Date.parse(scene.validatedAt);
    const deadline = Math.min(Date.parse(scene.expiresAt), token.startedAt + duration);
    const snapshot = { scope: scene.scope, sceneId: scene.sceneId, bookId: scene.bookId,
      title: scene.title, contentText: scene.contentText, contentRevision: scene.contentRevision,
      capabilities: ["READ_MANUSCRIPT"], validatedAt: scene.validatedAt, expiresAt: scene.expiresAt };
    const plain = encoder.encode(JSON.stringify({ scene: snapshot, startedAt: token.startedAt, deadline }));
    if (plain.byteLength > MAX_BYTES) return false;
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await derive(password, salt);
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
    // Every ciphertext writer uses the same origin-wide mutex. Invalidation fences immediately;
    // a later preparation cannot commit until this turn ends, even if another tab invalidates
    // between current(token) and setItem. No unlocked fallback on unsupported browsers.
    if (!navigator.locks) return false;
    return await navigator.locks.request("iwrite-offline-commit", async () => {
      const now = Date.now(), elapsed = Math.max(now - token.startedAt, performance.now() - token.startedMono);
      if (!current(token) || now < token.startedAt || now >= deadline || elapsed >= duration) return false;
      const id = crypto.randomUUID();
      let committed = false;
      try {
        const continuity = await workerClock("OFFLINE_CLOCK_SEED", id, elapsed, deadline - token.startedAt);
        // The worker may process or reply long after the seed was sent. Consume all
        // observed time before committing, and use this same sample for both anchors.
        const commitWall = Date.now(), commitMono = performance.now();
        const commitElapsed = Math.max(elapsed, continuity?.elapsed ?? 0,
          commitWall - token.startedAt, commitMono - token.startedMono);
        if (!Number.isFinite(continuity?.elapsed) || !current(token) || commitWall < now ||
          commitWall >= deadline || commitElapsed >= deadline - token.startedAt) return false;
        // One atomic storage replacement preserves the previous ciphertext on quota/write failure.
        localStorage.setItem(RECORD, JSON.stringify({ id, epoch: token.epoch.slice(token.epoch.lastIndexOf(":") + 1),
          scope: token.scope, salt: encode(salt), iv: encode(iv), cipher: encode(new Uint8Array(cipher)),
          clock: { wall: commitWall, elapsed: commitElapsed } }));
        if (!current(token) || record()?.id !== id) return false;
        committed = true;
        // Confirmation is sent only after the atomic write and identity checks.
        // Lost confirmations retain extra evidence; they cannot remove protection.
        void workerClock("OFFLINE_CLOCK_COMMIT", id);
        pruneClocks(id);
        documentClocks.set(id, { wall: commitWall, mono: commitMono, elapsed: commitElapsed });
        notify(); return true;
      } finally {
        if (!committed) void workerClock("OFFLINE_CLOCK_ABORT", id);
      }
    });
  } catch { return false; }
}
const unavailable = reason => ({ scene: null, reason });
function record() {
  const raw = localStorage.getItem(RECORD);
  if (!raw || raw.length > MAX_BYTES * 2) return null;
  const value = JSON.parse(raw);
  return value.scope === ownerScope() && value.epoch === (localStorage.getItem(EPOCH) ?? "") ? value : null;
}
async function invalidateOfflineSnapshot(value) {
  let cleanup;
  const invalidate = () => {
    const stored = record();
    // Expiry belongs to the observed snapshot and invalidation epoch. Publish fences
    // only after comparing both under the same mutex as authorized replacements.
    if (stored?.id === value.id && stored.epoch === value.epoch) cleanup = invalidateOfflineWorkingSet();
  };
  try {
    if (navigator.locks) await navigator.locks.request("iwrite-offline-commit", invalidate);
    else invalidate();
  } catch { /* The caller already denies this reading; no unlocked invalidation fallback. */ }
  // Cleanup also takes the mutex; await it only after releasing this turn.
  await cleanup;
}
export async function openOfflineScene(password) {
  try {
    // A denial queued behind an in-flight commit must take effect before a new unlock.
    // Existing readers are hidden by its immediate suspension fence.
    if (navigator.locks) await navigator.locks.request("iwrite-offline-commit", () => {});
    const value = record(), stamp = epoch();
    if (!value) return unavailable("empty");
    const key = await derive(password, decode(value.salt));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(value.iv) }, key, decode(value.cipher));
    const payload = JSON.parse(decoder.decode(plain));
    if (!valid(payload.scene) || payload.scene.scope !== value.scope || !Number.isFinite(payload.startedAt) ||
      !Number.isFinite(payload.deadline) || payload.deadline > Date.parse(payload.scene.expiresAt) ||
      payload.deadline - payload.startedAt > MAX_MS || payload.deadline <= payload.startedAt) return unavailable("invalid");
    const lastMono = performance.now();
    const continuity = await workerClock("OFFLINE_CLOCK_READ", value.id);
    // Option B (#304): explicit absence or no active worker permits the original
    // deadline/high-water checks after restart. A timeout/error cannot establish
    // absence: the live worker may have denied this snapshot and lost its reply.
    // Fence that snapshot before returning, so worker loss cannot
    // later turn an indeterminate result into permission. Host clock/storage
    // restoration while the browser is closed remains an offline limitation.
    if (["invalid", "timeout", "error"].includes(continuity.status)) {
      // Suspension changes the display fence, not this snapshot's authorization.
      // Compare snapshot/invalidation identity under the commit mutex so observed
      // expiry survives suspension without revoking a newer authorized replacement.
      await invalidateOfflineSnapshot(value);
      return unavailable(continuity.status === "invalid" ? "expired" : "locked");
    }
    const reading = { ...payload, id: value.id, epoch: stamp, lastWall: value.clock.wall,
      lastMono, elapsed: Math.max(value.clock.elapsed, Number.isFinite(continuity?.elapsed) ? continuity.elapsed : 0), reason: "ready" };
    return checkOfflineReading(reading) ? reading : unavailable("expired");
  } catch { return unavailable("locked"); }
}
// Display/resume/timer checks consume a fixed budget; none can move its deadline.
export function checkOfflineReading(reading, checkpoint = true) {
  try {
    if (!reading.scene || epoch() !== reading.epoch) return false;
    const value = record(), now = Date.now(), mono = performance.now();
    const anchor = documentClocks.get(reading.id);
    // One writer per document key: a paused tab cannot overwrite another tab's
    // greater observation. Also read the legacy shared key for existing snapshots.
    for (const key of clockKeys()) {
      const clock = JSON.parse(localStorage.getItem(key) ?? "null");
      if (value && clock?.id === value.id) {
        value.clock.wall = Math.max(value.clock.wall, clock.wall);
        value.clock.elapsed = Math.max(value.clock.elapsed, clock.elapsed);
      }
    }
    if (!value || value.id !== reading.id || value.scope !== reading.scene.scope ||
      !Number.isFinite(value.clock.wall) || !Number.isFinite(value.clock.elapsed) || value.clock.elapsed < 0 ||
      now < Math.max(value.clock.wall, reading.lastWall, reading.startedAt)) {
      if (value?.id === reading.id) void invalidateOfflineSnapshot(value);
      return false;
    }
    const deltaMono = Math.max(0, mono - reading.lastMono);
    const documentDelta = anchor ? mono - anchor.mono : 0;
    if (now - reading.lastWall + 2000 < deltaMono ||
      (anchor && (documentDelta < 0 || now < anchor.wall || now - anchor.wall + 2000 < documentDelta))) {
      void invalidateOfflineSnapshot(value); return false;
    }
    const elapsed = Math.max(value.clock.elapsed, reading.elapsed + deltaMono,
      anchor ? anchor.elapsed + documentDelta : 0, now - reading.startedAt);
    if (now >= reading.deadline || elapsed >= reading.deadline - reading.startedAt) { void invalidateOfflineSnapshot(value); return false; }
    value.clock = { wall: now, elapsed };
    // Checkpoints never rewrite ciphertext: another tab may have prepared a newer scene meanwhile.
    if (checkpoint) {
      checkpointKey ??= `${CLOCK}:${crypto.randomUUID()}`;
      localStorage.setItem(checkpointKey, JSON.stringify({ id: reading.id, ...value.clock }));
    }
    reading.lastWall = now; reading.lastMono = mono; reading.elapsed = elapsed;
    documentClocks.set(reading.id, { wall: now, mono, elapsed });
    return true;
  } catch { return false; }
}
