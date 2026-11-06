const unstored = new Map<object, string>();
type MemoryDraft = { fields: Record<string, string>; revision: string | null };
const snapshots = new Map<string, MemoryDraft>();
export function setUnstoredDraft(token: object, kind: string, active: boolean) {
  if (active) unstored.set(token, kind);
  else unstored.delete(token);
}
export function storeUnstoredSnapshot(key: string, draft: MemoryDraft) { snapshots.set(key, draft); }
export function readUnstoredSnapshot(key: string) { return snapshots.get(key); }
export function removeUnstoredSnapshot(key: string) { snapshots.delete(key); }
export function findUnstoredEntity(scope: string, bookId: string, kind: string): string | undefined {
  for (const key of snapshots.keys()) {
    const [s, b, k, id] = JSON.parse(key) as string[];
    if (s === scope && b === bookId && k === kind) return id;
  }
}
export function clearUnstoredDrafts() { snapshots.clear(); unstored.clear(); }
export function confirmLeavingUnstored(kind?: string): boolean {
  if (![...unstored.values()].some(value => !kind || value === kind)) return true;
  return window.confirm("Não foi possível guardar um rascunho neste dispositivo. Sair pode apagar alterações. Deseja continuar?");
}
