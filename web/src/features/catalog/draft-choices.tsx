import type { CatalogDraft } from "./catalog-drafts";

type Props = { disabled: boolean; drafts: CatalogDraft[]; onRecover: (draft: CatalogDraft) => void; onDiscard: (draft: CatalogDraft) => void };
export function DraftChoices({ disabled, drafts, onRecover, onDiscard }: Props) {
  if (drafts.length === 0) return null;
  return <section aria-label="Cópias de rascunho" className="grid gap-2 rounded border p-3">
    <p>Cópias locais deste formulário:</p>
    {drafts.map(draft => <div key={draft.id} className="flex flex-wrap gap-2">
      <span>{draft.fields.name || "Sem nome"} — {new Date(draft.updatedAt).toLocaleString("pt-BR")}</span>
      <button disabled={disabled} type="button" className="underline" onClick={() => onRecover(draft)}>Recuperar cópia</button>
      <button disabled={disabled} type="button" className="underline" onClick={() => { if (window.confirm("Descartar esta cópia local?")) onDiscard(draft); }}>Descartar cópia</button>
    </div>)}
  </section>;
}
