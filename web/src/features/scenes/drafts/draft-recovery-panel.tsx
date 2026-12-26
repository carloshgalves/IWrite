import { useState } from "react";
import type { LocalDraft } from "./draft-store";

type Props = {
  drafts: LocalDraft[]; localText: string; remoteText: string; conflict: boolean; dirty: boolean; storageFailed: boolean;
  onRecover: (draft: LocalDraft) => void; onDiscard: (draft: LocalDraft) => void; onUseLocal: () => void;
};
const ACTION = "inline-flex min-h-control-compact w-fit items-center rounded-editorial-pill border border-line-strong bg-surface-panel px-4 text-sm font-semibold text-ink-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

export function DraftRecoveryPanel({ drafts, localText, remoteText, conflict, dirty, storageFailed, onRecover, onDiscard, onUseLocal }: Props) {
  const [comparing, setComparing] = useState(false);
  // The warning colour is reserved for text that the server has not confirmed.
  const pending = dirty || storageFailed || conflict || drafts.length > 0;
  return <aside aria-label="Recuperação de rascunho" className={`grid gap-3 border-b px-4 py-3 md:px-7 ${pending ? "border-status-warning-border bg-status-warning-surface text-status-warning-text" : "border-line-subtle bg-surface-panel text-ink-muted"}`}>
    <p role="status" aria-live="polite" className="text-sm">
      {storageFailed ? "A cópia local falhou. Texto apenas nesta aba: copie-o antes de sair; ainda não foi salvo no servidor."
        : dirty ? "Há texto apenas neste dispositivo, ainda não confirmado no servidor."
        : "Rascunhos pendentes são protegidos neste dispositivo por até 7 dias. Sair da conta apaga as cópias locais."}
    </p>
    {drafts.map(draft => <div key={draft.id} className="grid gap-2">
      <p>Rascunho recuperável — revisão de origem {draft.baseRevision}</p>
      <label className="text-sm">Texto recuperável<textarea readOnly value={draft.contentText} className="mt-1 block w-full rounded-editorial-control border border-line-strong bg-surface-panel p-2 text-ink-primary" /></label>
      <div className="flex gap-3">
        <button type="button" className={ACTION} onClick={() => onRecover(draft)}>Recuperar rascunho</button>
        <button type="button" className={ACTION} onClick={() => { if (window.confirm("Apagar esta cópia local não sincronizada?")) onDiscard(draft); }}>Descartar rascunho</button>
      </div>
    </div>)}
    {conflict ? <>
      <p role="alert">Existe uma revisão mais recente no servidor. Compare antes de substituir; o rascunho não será enviado automaticamente.</p>
      <button type="button" className={ACTION} onClick={() => setComparing(!comparing)} aria-expanded={comparing}>Comparar versões</button>
      {comparing ? <div className="grid gap-3 md:grid-cols-2">
        <label>Seu rascunho<textarea readOnly value={localText} className="mt-1 block w-full rounded-editorial-control border border-line-strong bg-surface-panel p-2 text-ink-primary" /></label>
        <label>Texto no servidor<textarea readOnly value={remoteText} className="mt-1 block w-full rounded-editorial-control border border-line-strong bg-surface-panel p-2 text-ink-primary" /></label>
        <button type="button" className={ACTION} onClick={onUseLocal}>Usar rascunho sobre a revisão atual</button>
        <p>Depois, use Salvar conteúdo para confirmar a substituição no servidor.</p>
      </div> : null}
    </> : null}
    <details className="text-xs"><summary>Privacidade e limites da recuperação local</summary>
      <p>Cópia sem criptografia neste navegador: evite equipamento compartilhado. Limite de 1 MiB por rascunho e 4 MiB no total; armazenamento pode ser bloqueado ou apagado pelo navegador. Logout, troca de conta/workspace e revogação observada apagam as cópias. Após F5 sem rede, retorne ao IWrite quando a conexão voltar para validar sessão e recuperar. Para guardar o manuscrito já salvo, use Exportar manuscrito.</p>
    </details>
  </aside>;
}
