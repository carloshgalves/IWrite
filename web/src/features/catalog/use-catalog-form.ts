"use client";

import { useEffect, useRef, useState, type SetStateAction } from "react";
import { confirmLeavingUnstored, setUnstoredDraft, storeUnstoredSnapshot, readUnstoredSnapshot, removeUnstoredSnapshot } from "./unstored-drafts";
import { draftEpoch } from "@/features/scenes/drafts/draft-store";
import { listCatalogDrafts, removeCatalogDraft, saveCatalogDraft, type CatalogDraft } from "./catalog-drafts";

type Entity = { id: string; updatedAt: string };
type Context = { scope?: string; bookId?: string; kind: string };

export function useCatalogForm<T extends Record<string, string>, E extends Entity>(entity: E | null, empty: T, toForm: (entity: E) => T, saved: boolean, context: Context) {
  const server = entity ? toForm(entity) : empty;
  const entityId = entity?.id ?? "new";
  const memoryKey = JSON.stringify([context.scope, context.bookId, context.kind, entityId]);
  const [form, setState] = useState<T>(server);
  const [storageFailed, setStorageFailed] = useState(false);
  const [drafts, setDrafts] = useState<CatalogDraft[]>([]);
  const [conflict, setConflict] = useState(false);
  const base = useRef({ id: entity?.id ?? null, revision: entity?.updatedAt ?? null, form: server });
  const current = useRef(form);
  const source = useRef<CatalogDraft | null>(null);
  const writer = useRef<string | null>(null);
  const epoch = useRef(draftEpoch());
  const savedRef = useRef(saved);
  const unstoredToken = useRef({});
  useEffect(() => () => setUnstoredDraft(unstoredToken.current, context.kind, false), [context.kind]);
  const dirty = JSON.stringify(form) !== JSON.stringify(base.current.form) || Boolean(source.current);

  useEffect(() => {
    if (!context.scope || !context.bookId || epoch.current !== draftEpoch()) return;
    const memory = readUnstoredSnapshot(memoryKey);
    if (memory && Object.keys(empty).every(k => typeof memory.fields[k] === "string")) {
      base.current.revision = memory.revision;
      current.current = memory.fields as T;
      setConflict(Boolean(entity && memory.revision !== entity.updatedAt));
      setState(current.current);
      setUnstoredDraft(unstoredToken.current, context.kind, true);
      setStorageFailed(true);
      return;
    }
    const found = listCatalogDrafts(context.scope, context.bookId, context.kind, entityId);
    setDrafts(found);
    const draft = found[0];
    if (!draft || !Object.keys(empty).every(k => typeof draft.fields[k] === "string") || Object.keys(draft.fields).length !== Object.keys(empty).length) return;
    source.current = draft;
    base.current.revision = draft.revision;
    current.current = draft.fields as T;
    setState(current.current);
    setConflict(Boolean(entity && draft.revision !== entity.updatedAt));
  // The parent keys the form by session, book, kind and entity.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function recoverDraft(draft: CatalogDraft) {
    if (epoch.current !== draftEpoch() || (storageFailed && !confirmLeavingUnstored(context.kind))) return;
    if (!Object.keys(empty).every(k => typeof draft.fields[k] === "string") || Object.keys(draft.fields).length !== Object.keys(empty).length) return;
    source.current = draft;
    writer.current = null;
    base.current.revision = draft.revision;
    current.current = draft.fields as T;
    setState(current.current);
    setConflict(Boolean(entity && draft.revision !== entity.updatedAt));
  }

  function discardDraft(draft: CatalogDraft) {
    if (epoch.current !== draftEpoch()) return;
    if (!context.scope || !context.bookId) return;
    const now = listCatalogDrafts(context.scope, context.bookId, context.kind, entityId).find(item => item.id === draft.id);
    if (!now || JSON.stringify(now) !== JSON.stringify(draft)) {
      setDrafts(listCatalogDrafts(context.scope, context.bookId, context.kind, entityId));
      return;
    }
    removeCatalogDraft(draft);
    setDrafts(previous => previous.filter(item => item.id !== draft.id));
    if (source.current?.id === draft.id) discard();
  }

  useEffect(() => {
    if (!storageFailed) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [storageFailed]);

  function captureSave() {
    const submittedEpoch = epoch.current;
    const submittedMemory = readUnstoredSnapshot(memoryKey);
    const candidates = context.scope && context.bookId ? listCatalogDrafts(context.scope, context.bookId, context.kind, entityId)
      .filter(d => d.id === writer.current || d.id === source.current?.id) : [];
    return () => {
      if (submittedEpoch !== draftEpoch() || !context.scope || !context.bookId) return;
      if (submittedMemory && JSON.stringify(readUnstoredSnapshot(memoryKey)) === JSON.stringify(submittedMemory)) removeUnstoredSnapshot(memoryKey);
      const currentDrafts = listCatalogDrafts(context.scope, context.bookId, context.kind, entityId);
      for (const candidate of candidates) {
        const now = currentDrafts.find(d => d.id === candidate.id);
        if (now && JSON.stringify(now) === JSON.stringify(candidate)) removeCatalogDraft(now);
      }
      setDrafts(listCatalogDrafts(context.scope, context.bookId, context.kind, entityId));
    };
  }

  function setForm(action: SetStateAction<T>) {
    const next = typeof action === "function" ? action(current.current) : action;
    current.current = next;
    setState(next);
    if (epoch.current !== draftEpoch()) return;
    if (!context.scope || !context.bookId) {
      storeUnstoredSnapshot(memoryKey, { fields: next, revision: base.current.revision });
      setUnstoredDraft(unstoredToken.current, context.kind, true);
      setStorageFailed(true);
      return;
    }
    writer.current ??= crypto.randomUUID();
    const draft: CatalogDraft = { id: writer.current, scope: context.scope, bookId: context.bookId, kind: context.kind,
      entityId, revision: base.current.revision, fields: next, updatedAt: Date.now() };
    const stored = saveCatalogDraft(draft);
    if (stored) removeUnstoredSnapshot(memoryKey);
    else storeUnstoredSnapshot(memoryKey, { fields: next, revision: base.current.revision });
    setUnstoredDraft(unstoredToken.current, context.kind, !stored);
    setStorageFailed(!stored);
  }

  function clearOwned() {
    if (!context.scope || !context.bookId || epoch.current !== draftEpoch()) return;
    const drafts = listCatalogDrafts(context.scope, context.bookId, context.kind, base.current.id ?? "new");
    for (const draft of drafts) {
      if (draft.id === writer.current || (source.current?.id === draft.id && JSON.stringify(source.current) === JSON.stringify(draft))) removeCatalogDraft(draft);
    }
    writer.current = null;
    source.current = null;
  }

  function discard() {
    clearOwned();
    const next = entity ? toForm(entity) : empty;
    base.current = { id: entity?.id ?? null, revision: entity?.updatedAt ?? null, form: next };
    current.current = next;
    setState(next);
    setConflict(false);
    removeUnstoredSnapshot(memoryKey);
    setUnstoredDraft(unstoredToken.current, context.kind, false);
    setStorageFailed(false);
  }

  useEffect(() => {
    const justSaved = saved && !savedRef.current;
    savedRef.current = saved;
    const id = entity?.id ?? null;
    const revision = entity?.updatedAt ?? null;
    const previous = base.current;
    if (justSaved) { removeUnstoredSnapshot(memoryKey); writer.current = null; source.current = null; setUnstoredDraft(unstoredToken.current, context.kind, false); setStorageFailed(false); }
    if (id !== previous.id || justSaved) {
      const next = entity ? toForm(entity) : empty;
      base.current = { id, revision, form: next };
      current.current = next;
      setState(next);
      setConflict(false);
    } else if (revision !== previous.revision) {
      if (JSON.stringify(current.current) !== JSON.stringify(previous.form) || source.current) setConflict(true);
      else {
        const next = entity ? toForm(entity) : empty;
        base.current = { id, revision, form: next };
        current.current = next;
        setState(next);
        setConflict(false);
      }
    }
  // The form is keyed by scope/book/entity; changes within that identity are handled here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, empty, toForm, saved]);

  return { form, setForm, conflict, dirty, storageFailed, discard, captureSave, drafts, recoverDraft, discardDraft };
}
