// A tab must not start a protected write while its cookie and authority are being checked.
// In-flight writes are drained separately before the check can release the UI.
const validations = new Set<symbol>();
let generation = 0;
const listeners = new Set<() => void>();
function notify() { listeners.forEach(listener => listener()); }

export function beginSessionValidation(): symbol {
  const token = Symbol("session-validation");
  validations.add(token);
  generation += 1;
  notify();
  return token;
}

export function endSessionValidation(token: symbol): void {
  validations.delete(token);
  notify();
}

export function assertSessionValidated(): void {
  if (validations.size) throw new Error("A sessão está sendo verificada. Tente novamente.");
}

export function sessionValidationGeneration(): number { return generation; }
export function isSessionValidationCurrent(snapshot: number): boolean {
  return snapshot === generation && validations.size === 0;
}
export function isSessionValidationPending(): boolean { return validations.size > 0; }
export function subscribeSessionValidation(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
