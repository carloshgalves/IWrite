import type { CatalogDraft } from "./catalog-drafts";

type Props = { disabled: boolean; drafts: CatalogDraft[]; onRecover: (draft: CatalogDraft) => void; onDiscard: (draft: CatalogDraft) => void };
export function DraftChoices({ disabled, drafts, onRecover, onDiscard }: Props) {
  if (drafts.length === 0) return null;
  return <details aria-label="Cópias de rascunho" className="rounded border p-3">
    <summary className="cursor-pointer font-medium">Cópias locais ({drafts.length}) · Gerenciar</summary>
    <div className="mt-2 grid max-h-48 gap-2 overflow-y-auto">
    {drafts.map(draft => <div key={draft.id} className="flex flex-wrap gap-2">
      <span>{draft.fields.name || "Sem nome"} — {new Date(draft.updatedAt).toLocaleString("pt-BR")}</span>
      <button disabled={disabled} type="button" className="underline" onClick={() => onRecover(draft)}>Recuperar cópia</button>
      <button disabled={disabled} type="button" className="underline" onClick={() => { if (window.confirm("Descartar esta cópia local?")) onDiscard(draft); }}>Descartar cópia</button>
    </div>)}
    </div>
  </details>;
}
