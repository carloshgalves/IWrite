import { catalogDraftPrefix, draftRetentionMs, writeDraftSnapshot } from "@/features/scenes/drafts/draft-store";

export type CatalogDraft = {
  id: string; scope: string; bookId: string; kind: string; entityId: string; revision: string | null;
  fields: Record<string, string>; updatedAt: number;
};
const key = (d: CatalogDraft) => catalogDraftPrefix + JSON.stringify([d.scope, d.bookId, d.kind, d.entityId, d.id]);
export function saveCatalogDraft(d: CatalogDraft): boolean {
  return writeDraftSnapshot(key(d), JSON.stringify(d));
}
export function removeCatalogDraft(d: CatalogDraft): void {
  try { localStorage.removeItem(key(d)); } catch { /* Storage unavailable. */ }
}
export function listCatalogDrafts(scope: string, bookId: string, kind: string, entityId?: string): CatalogDraft[] {
  try {
    const results: CatalogDraft[] = [];
    for (const k of Object.keys(localStorage).filter(k => k.startsWith(catalogDraftPrefix))) {
      try {
        const d = JSON.parse(localStorage.getItem(k) ?? "null") as CatalogDraft;
        if (!d || typeof d.id !== "string" || typeof d.scope !== "string" || typeof d.bookId !== "string" ||
            typeof d.kind !== "string" || typeof d.entityId !== "string" || !(d.revision === null || typeof d.revision === "string") ||
            !Number.isFinite(d.updatedAt) || Date.now() - d.updatedAt > draftRetentionMs ||
            !d.fields || typeof d.fields !== "object" || Array.isArray(d.fields) ||
            Object.values(d.fields).some(v => typeof v !== "string") || key(d) !== k) {
          localStorage.removeItem(k); continue;
        }
        if (d.scope === scope && d.bookId === bookId && d.kind === kind && (entityId === undefined || d.entityId === entityId)) results.push(d);
      } catch { localStorage.removeItem(k); }
    }
    return results.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch { return []; }
}
