// A tab must not start a protected write while its cookie and authority are being checked.
// In-flight writes are drained separately before the check can release the UI.
const validations = new Map<symbol, string | null>();
let generation = 0;
const listeners = new Set<() => void>();
function notify() { listeners.forEach(listener => listener()); }

export function beginSessionValidation(scope: string | null = null): symbol {
  const token = Symbol("session-validation");
  validations.set(token, scope);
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
export function validationRequestScope(): { scope: string; generation: number } | undefined {
  if (!validations.size) return undefined;
  const scopes = new Set(validations.values());
  if (scopes.size !== 1 || !scopes.values().next().value) {
    throw new Error("Não foi possível confirmar a identidade da sessão.");
  }
  return { scope: scopes.values().next().value as string, generation };
}
export class UnboundSessionResponseError extends Error {
  constructor(readonly status: number, readonly expectedScope: string) {
    super("A identidade da sessão mudou durante a verificação.");
  }
}
export function assertValidationResponseScope(expected: { scope: string; generation: number }, actual: string | null, status: number): void {
  if (expected.generation !== generation || actual !== expected.scope) {
    throw new UnboundSessionResponseError(status, expected.scope);
  }
}
export function subscribeSessionValidation(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/** Runs now, or once the check in progress has accepted a session. The caller confirms which one. */
export function onceSessionValidated(run: () => void): void {
  if (!isSessionValidationPending()) return run();
  const unsubscribe = subscribeSessionValidation(() => {
    if (isSessionValidationPending()) return;
    unsubscribe();
    run();
  });
}
