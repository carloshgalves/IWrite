// Shared by online preparation and the static reader. No persisted key or plaintext manuscript.
const RECORD = "iwrite.offline.v2", OWNER = "iwrite.offline-owner.v2", EPOCH = "iwrite.offline-epoch.v2";
const CLOCK = "iwrite.offline-clock.v2";
const MAX_MS = 259200000, MAX_BYTES = 256 * 1024;
export const OFFLINE_CHANGED = "iwrite-offline-changed";
let generation = 0;
const encoder = new TextEncoder(), decoder = new TextDecoder();
const notify = () => window.dispatchEvent(new Event(OFFLINE_CHANGED));
const epoch = () => `${generation}:${localStorage.getItem(EPOCH) ?? ""}`;
const encode = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
const decode = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
export function invalidateOfflineWorkingSet() {
  generation++;
  try { localStorage.setItem(EPOCH, crypto.randomUUID()); } catch { /* Still invalidate this tab. */ }
  try { localStorage.removeItem(RECORD); localStorage.removeItem(OWNER); localStorage.removeItem(CLOCK); } catch { /* Fail closed. */ }
  notify();
}
// Accepted /me namespace, never a credential for any backend operation.
export function adoptOfflineScope(scope) {
  try {
    if (!scope || localStorage.getItem(OWNER) !== scope) invalidateOfflineWorkingSet();
    if (scope) localStorage.setItem(OWNER, scope);
  } catch { /* Preparation reports unavailable storage. */ }
}
export function beginOfflineValidation(scope) {
  try { return { scope, epoch: epoch(), startedAt: Date.now(), startedMono: performance.now() }; }
  catch { return { scope, epoch: null, startedAt: Date.now(), startedMono: performance.now() }; }
}
function current(token) {
  return token.epoch !== null && token.epoch === epoch() && localStorage.getItem(OWNER) === token.scope;
}
export function rejectOfflineValidation(token) {
  try { if (current(token)) invalidateOfflineWorkingSet(); } catch { /* No usable storage. */ }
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
    const now = Date.now(), elapsed = Math.max(now - token.startedAt, performance.now() - token.startedMono);
    if (!current(token) || now < token.startedAt || now >= deadline || elapsed >= duration) return false;
    // Atomic replacement of one scene preserves the previous ciphertext on quota/write failure.
    const id = crypto.randomUUID();
    // Keep the generation captured before HTTP/crypto, including interleaving from another tab
    // between the last current() check and setItem. Never tag an old response with a new epoch.
    localStorage.setItem(RECORD, JSON.stringify({ id, epoch: token.epoch.slice(token.epoch.indexOf(":") + 1),
      scope: token.scope, salt: encode(salt), iv: encode(iv), cipher: encode(new Uint8Array(cipher)),
      clock: { wall: now, elapsed } }));
    if (!current(token) || record()?.id !== id) return false;
    notify(); return true;
  } catch { return false; }
}
const unavailable = reason => ({ scene: null, reason });
function record() {
  const raw = localStorage.getItem(RECORD);
  if (!raw || raw.length > MAX_BYTES * 2) return null;
  const value = JSON.parse(raw);
  return value.scope === localStorage.getItem(OWNER) && value.epoch === (localStorage.getItem(EPOCH) ?? "") ? value : null;
}
export async function openOfflineScene(password) {
  try {
    const value = record(), stamp = epoch();
    if (!value) return unavailable("empty");
    const key = await derive(password, decode(value.salt));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(value.iv) }, key, decode(value.cipher));
    const payload = JSON.parse(decoder.decode(plain));
    if (!valid(payload.scene) || payload.scene.scope !== value.scope || !Number.isFinite(payload.startedAt) ||
      !Number.isFinite(payload.deadline) || payload.deadline > Date.parse(payload.scene.expiresAt) ||
      payload.deadline - payload.startedAt > MAX_MS || payload.deadline <= payload.startedAt) return unavailable("invalid");
    const reading = { ...payload, id: value.id, epoch: stamp, lastWall: value.clock.wall,
      lastMono: performance.now(), elapsed: value.clock.elapsed, reason: "ready" };
    return checkOfflineReading(reading) ? reading : unavailable("expired");
  } catch { return unavailable("locked"); }
}
// Display/resume/timer checks consume a fixed budget; none can move its deadline.
export function checkOfflineReading(reading, checkpoint = true) {
  try {
    if (!reading.scene || epoch() !== reading.epoch) return false;
    const value = record(), now = Date.now(), mono = performance.now();
    const clock = JSON.parse(localStorage.getItem(CLOCK) ?? "null");
    if (value && clock?.id === value.id) {
      value.clock.wall = Math.max(value.clock.wall, clock.wall);
      value.clock.elapsed = Math.max(value.clock.elapsed, clock.elapsed);
    }
    if (!value || value.id !== reading.id || value.scope !== reading.scene.scope ||
      !Number.isFinite(value.clock.wall) || !Number.isFinite(value.clock.elapsed) || value.clock.elapsed < 0 ||
      now < Math.max(value.clock.wall, reading.lastWall, reading.startedAt)) {
      if (value?.id === reading.id) invalidateOfflineWorkingSet();
      return false;
    }
    const deltaMono = Math.max(0, mono - reading.lastMono);
    if (now - reading.lastWall + 2000 < deltaMono) { invalidateOfflineWorkingSet(); return false; }
    const elapsed = Math.max(value.clock.elapsed, reading.elapsed + deltaMono, now - reading.startedAt);
    if (now >= reading.deadline || elapsed >= reading.deadline - reading.startedAt) { invalidateOfflineWorkingSet(); return false; }
    value.clock = { wall: now, elapsed };
    // Checkpoints never rewrite ciphertext: another tab may have prepared a newer scene meanwhile.
    if (checkpoint) localStorage.setItem(CLOCK, JSON.stringify({ id: reading.id, ...value.clock }));
    reading.lastWall = now; reading.lastMono = mono; reading.elapsed = elapsed;
    return true;
  } catch { return false; }
}
