"use client";

import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { catalogScrollKey, useScrollRestoration } from "@/features/workspace/scene-scroll";
import { DraftChoices } from "@/features/catalog/draft-choices";
import { useCatalogForm } from "@/features/catalog/use-catalog-form";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import type { IconName } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/ui/section-card";
import { Textarea } from "@/components/ui/textarea";
import type { CharacterRequest, CharacterResponse } from "@/features/characters/types";

type CharacterFormProps = {
  onReady?: () => void;
  creationModal?: boolean;
  bookId?: string;
  draftScope?: string;
  character: CharacterResponse | null;
  isPending: boolean;
  errorMessage: string | null;
  successMessage: string | null;
  onCancelEdit: () => void;
  onSubmit: (payload: CharacterRequest, onSaved: () => void) => void;
};

type CharacterFormState = {
  name: string;
  nickname: string;
  age: string;
  sex: string;
  narrativeFunction: string;
  goal: string;
  conflict: string;
  arc: string;
  physicalDescription: string;
  personality: string;
  biography: string;
  notes: string;
};

const emptyForm: CharacterFormState = {
  name: "",
  nickname: "",
  age: "",
  sex: "",
  narrativeFunction: "",
  goal: "",
  conflict: "",
  arc: "",
  physicalDescription: "",
  personality: "",
  biography: "",
  notes: "",
};

export function CharacterForm({
  onReady,
  creationModal = false,
  bookId,
  draftScope,
  character,
  isPending,
  errorMessage,
  successMessage,
  onCancelEdit,
  onSubmit,
}: CharacterFormProps) {
  const { form, setForm, conflict, dirty, storageFailed, discard, captureSave, drafts, recoverDraft, discardDraft } = useCatalogForm(character, emptyForm, toFormState, Boolean(successMessage), { scope: draftScope, bookId, kind: "character" });
  const [activeTab, setActiveTab] = useState(0);
  const tabId = useId();
  const formId = useId();
  const [dialogReady, setDialogReady] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const exitFocus = useRef<HTMLElement | null>(null);
  useEffect(() => { if (!confirmExit && exitFocus.current?.isConnected) { exitFocus.current.focus({ preventScroll: true }); exitFocus.current = null; } }, [confirmExit]);
  const contentScroll = useScrollRestoration<HTMLDivElement>(creationModal && draftScope && bookId ? catalogScrollKey(draftScope, bookId, "character", `new-dialog-tab-${activeTab}`) : null, dialogReady);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [validationField, setValidationField] = useState<"name" | "age" | null>(null);
  useEffect(() => { onReady?.(); }, [onReady]);
  const isEditing = Boolean(character);
  const titleId = useId();
  const errorId = useId();
  function handleCancel() {
    if (isPending) return;
    if (creationModal && dirty) { exitFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setConfirmExit(true); return; }
    onCancelEdit();
  }

  const title = useMemo(() => (isEditing ? "Editar personagem" : "Novo personagem"), [isEditing]);

  function updateField(field: keyof CharacterFormState, value: string) {
    setValidationMessage(null);
    setValidationField(null);
    setForm((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (conflict || isPending) return;

    if (!form.name.trim()) {
      setValidationField("name");
      setValidationMessage("Informe o nome do personagem.");
      if (creationModal) setActiveTab(0);
      event.currentTarget.querySelector("input")?.focus();
      return;
    }

    const age = form.age.trim() ? Number(form.age) : null;
    if (age !== null && (!Number.isInteger(age) || age < 0)) {
      setValidationField("age");
      if (creationModal) setActiveTab(0);
      event.currentTarget.querySelector<HTMLInputElement>('input[type="number"]')?.focus();
      setValidationMessage("A idade deve ser zero ou maior.");
      return;
    }

    onSubmit({
      name: form.name.trim(),
      nickname: nullableText(form.nickname),
      age,
      sex: nullableText(form.sex),
      narrativeFunction: nullableText(form.narrativeFunction),
      goal: nullableText(form.goal),
      conflict: nullableText(form.conflict),
      arc: nullableText(form.arc),
      physicalDescription: nullableText(form.physicalDescription),
      personality: nullableText(form.personality),
      biography: nullableText(form.biography),
      notes: nullableText(form.notes),
    }, captureSave());
  }

  useEffect(() => {
    if (creationModal && validationField && activeTab === 0) {
      document.getElementById(`${tabId}-${validationField}`)?.focus();
    }
  }, [creationModal, validationField, activeTab, tabId]);

  const tabs = ["Identidade", "Motivação", "Descrição", "Notas"];
  const tabHasContent = [[form.name, form.nickname, form.age, form.sex, form.narrativeFunction], [form.goal, form.conflict, form.arc], [form.physicalDescription, form.personality, form.biography], [form.notes]].map(values => values.some(value => Boolean(value.trim())));
  const fields = (
    <form id={formId} onSubmit={handleSubmit} onInvalidCapture={event => { if (creationModal && event.target instanceof HTMLInputElement && event.target.type === "number") { setActiveTab(0); setValidationField("age"); setValidationMessage("A idade deve ser zero ou maior."); } }} className={creationModal ? "relative flex min-h-0 min-w-0 flex-col bg-surface-panel" : "grid min-w-0 gap-4"}>
      <div className={creationModal ? "shrink-0 px-5 py-3 [@media(max-height:550px)_and_(max-width:720px)]:sr-only" : "flex flex-wrap items-center justify-between gap-3"}>
        <div>
          <h2 id={titleId} className="font-editorial text-xl font-semibold text-ink-primary">{title}</h2>
          <p className="text-sm text-ink-muted [@media(max-height:550px)_and_(max-width:720px)]:hidden">{creationModal ? "Preencha a ficha narrativa antes de criar." : "Edite a ficha narrativa completa do personagem."}</p>
        </div>

        {!creationModal && <Button type="button" variant="secondary" disabled={isPending} onClick={handleCancel}>Cancelar</Button>}
      </div>

      {creationModal && <div role="tablist" aria-label="Seções do personagem" className="relative flex min-w-0 shrink-0 overflow-x-auto border-b border-line-subtle px-4 [scrollbar-color:var(--text-muted)_transparent] [scrollbar-width:thin]">
        {tabs.map((tab, index) => <button key={tab} type="button" role="tab" aria-label={tab} id={`${tabId}-tab-${index}`} aria-controls={`${tabId}-panel-${index}`} aria-selected={activeTab === index} aria-describedby={tabHasContent[index] ? `${tabId}-status-${index}` : undefined} tabIndex={activeTab === index ? 0 : -1} onClick={() => setActiveTab(index)} onKeyDown={event => {
          let next = index;
          if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
          else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = tabs.length - 1;
          else return;
          event.preventDefault(); setActiveTab(next); document.getElementById(`${tabId}-tab-${next}`)?.focus();
        }} className={`min-h-[44px] min-w-fit flex-1 shrink-0 border-b-2 px-4 py-2 text-center text-sm [@media(max-height:550px)_and_(max-width:720px)]:min-h-9 [@media(max-height:550px)_and_(max-width:720px)]:py-1 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary ${activeTab === index ? "border-accent-primary font-semibold text-accent-primary" : "border-transparent text-ink-primary hover:border-line-strong"}`}>{tab}{tabHasContent[index] && <><span aria-hidden="true" title="Contém informações" className="ml-1.5 inline-block h-2 w-2 rounded-full bg-accent-primary align-middle" /><span id={`${tabId}-status-${index}`} className="sr-only">Contém informações</span></>}</button>)}
      </div>}
      <div data-character-form-scroll={creationModal ? "" : undefined} ref={creationModal ? contentScroll.ref : undefined} onScroll={creationModal ? contentScroll.onScroll : undefined} className={creationModal ? "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5" : "grid gap-4"}>
      {creationModal && <details className="mt-3 [@media(min-width:900px)_and_(min-height:700px)]:hidden"><summary className="cursor-pointer rounded-editorial-control text-sm font-semibold text-accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary">Prévia do personagem</summary><CharacterIdentityPreview form={form} /></details>}
      <div role={creationModal ? "tabpanel" : undefined} id={creationModal ? `${tabId}-panel-0` : undefined} aria-labelledby={creationModal ? `${tabId}-tab-0` : undefined} hidden={creationModal && activeTab !== 0}>
      <FormSection icon="person" title="Dados básicos" compact={creationModal}>
        <div className={`grid ${creationModal ? "gap-2.5" : "gap-3"} md:grid-cols-2`}>
          <Field label="Nome" className="md:col-span-2">
            <Input
              tone={creationModal ? "editorial-soft" : "default"}
              id={creationModal ? `${tabId}-name` : undefined}
              aria-invalid={validationField === "name"}
              aria-describedby={validationField === "name" ? errorId : undefined}
              value={form.name}
              onChange={(event) => updateField("name", event.target.value)}
              disabled={isPending}
              placeholder="Nome do personagem"
            />
          </Field>

          <Field label={creationModal ? "Apelido (opcional)" : "Apelido"}>
            <Input
              tone={creationModal ? "editorial-soft" : "default"}
              value={form.nickname}
              onChange={(event) => updateField("nickname", event.target.value)}
              disabled={isPending}
            />
          </Field>

          <Field label="Função narrativa">
            <Input
              tone={creationModal ? "editorial-soft" : "default"}
              value={form.narrativeFunction}
              onChange={(event) => updateField("narrativeFunction", event.target.value)}
              disabled={isPending}
            />
          </Field>
          <Field label="Idade">
            <Input
              tone={creationModal ? "editorial-soft" : "default"}
              id={creationModal ? `${tabId}-age` : undefined}
              aria-invalid={validationField === "age"}
              aria-describedby={validationField === "age" ? errorId : undefined}
              type="number"
              min={0}
              value={form.age}
              onChange={(event) => updateField("age", event.target.value)}
              disabled={isPending}
            />
          </Field>

          <Field label="Sexo">
            <Input tone={creationModal ? "editorial-soft" : "default"} value={form.sex} onChange={(event) => updateField("sex", event.target.value)} disabled={isPending} />
          </Field>


        </div>
      </FormSection>

      </div>
      <div role={creationModal ? "tabpanel" : undefined} id={creationModal ? `${tabId}-panel-1` : undefined} aria-labelledby={creationModal ? `${tabId}-tab-1` : undefined} hidden={creationModal && activeTab !== 1}>
      <FormSection icon="target" title="Motivação narrativa" compact={creationModal}>
        <TextAreaField
          soft={creationModal}
          label="Objetivo"
          value={form.goal}
          onChange={(value) => updateField("goal", value)}
          disabled={isPending}
        />
        <TextAreaField
          soft={creationModal}
          label="Conflito"
          value={form.conflict}
          onChange={(value) => updateField("conflict", value)}
          disabled={isPending}
        />
        <TextAreaField
          soft={creationModal}
          label="Arco"
          value={form.arc}
          onChange={(value) => updateField("arc", value)}
          disabled={isPending}
        />
      </FormSection>

      </div>
      <div role={creationModal ? "tabpanel" : undefined} id={creationModal ? `${tabId}-panel-2` : undefined} aria-labelledby={creationModal ? `${tabId}-tab-2` : undefined} hidden={creationModal && activeTab !== 2}>
      <FormSection icon="text" title="Descrição" compact={creationModal}>
        <TextAreaField
          soft={creationModal}
          label="Descrição física"
          value={form.physicalDescription}
          onChange={(value) => updateField("physicalDescription", value)}
          disabled={isPending}
        />
        <TextAreaField
          soft={creationModal}
          label="Personalidade"
          value={form.personality}
          onChange={(value) => updateField("personality", value)}
          disabled={isPending}
        />
        <TextAreaField
          soft={creationModal}
          label="Biografia"
          value={form.biography}
          onChange={(value) => updateField("biography", value)}
          disabled={isPending}
        />
      </FormSection>

      </div>
      <div role={creationModal ? "tabpanel" : undefined} id={creationModal ? `${tabId}-panel-3` : undefined} aria-labelledby={creationModal ? `${tabId}-tab-3` : undefined} hidden={creationModal && activeTab !== 3}>
      <FormSection icon="note" title="Notas" compact={creationModal}>
        <TextAreaField
          soft={creationModal}
          label="Notas"
          value={form.notes}
          onChange={(value) => updateField("notes", value)}
          disabled={isPending}
          rows={4}
        />
      </FormSection>


      </div>
      {creationModal && drafts.length > 0 ? <details className="mt-4"><summary className="cursor-pointer text-sm text-ink-muted">Cópias locais ({drafts.length})</summary><DraftChoices disabled={isPending} drafts={drafts} onRecover={recoverDraft} onDiscard={discardDraft} /></details> : <DraftChoices disabled={isPending} drafts={drafts} onRecover={recoverDraft} onDiscard={discardDraft} />}
      {!creationModal && dirty ? <p role="status">Rascunho não salvo</p> : null}
      {storageFailed ? <FeedbackMessage variant="error">Não foi possível guardar o rascunho neste dispositivo. Copie o conteúdo antes de sair.</FeedbackMessage> : null}
      {conflict ? <FeedbackMessage variant="error">A versão no servidor mudou. Copie suas alterações antes de cancelar e reabrir para revisar a versão atual.</FeedbackMessage> : null}
      {dirty ? <Button type="button" variant="ghost" disabled={isPending} onClick={() => { if (window.confirm("Descartar as alterações não salvas?")) discard(); }}>Descartar rascunho</Button> : null}
      {validationMessage ? <FeedbackMessage id={errorId} variant="error">{validationMessage}</FeedbackMessage> : null}
      {errorMessage ? <FeedbackMessage variant="error">{errorMessage}</FeedbackMessage> : null}

      {!creationModal && isPending ? <p role="status">Salvando personagem…</p> : !creationModal && successMessage && !dirty ? <FeedbackMessage variant="success">Alterações salvas</FeedbackMessage> : null}
      </div>
      <div className={creationModal ? "flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-line-subtle bg-surface-panel px-5 py-2 [@media(max-height:550px)_and_(max-width:720px)]:py-0 [@media(max-height:550px)_and_(max-width:720px)]:gap-1 [@media(max-height:550px)_and_(max-width:720px)]:px-2 [@media(max-height:550px)_and_(max-width:720px)]:[&_button]:min-h-9 [@media(max-height:550px)_and_(max-width:720px)]:[&_button]:py-1 [@media(max-height:550px)_and_(max-width:720px)]:[&_button]:px-2 [@media(max-height:550px)_and_(max-width:720px)]:[&_button]:text-xs" : ""}>
        {creationModal && <p role="status" className={`mr-auto text-xs [@media(max-height:550px)_and_(max-width:720px)]:absolute [@media(max-height:550px)_and_(max-width:720px)]:left-2 [@media(max-height:550px)_and_(max-width:720px)]:-top-8 ${errorMessage || storageFailed || conflict ? "text-red-700" : "text-ink-muted"}`}><span className="[@media(max-height:550px)_and_(max-width:720px)]:hidden">{isPending ? "Salvando…" : errorMessage || conflict ? "Erro ao salvar" : storageFailed ? "Alterações não salvas" : dirty ? "Rascunho local" : "Novo rascunho"}</span><span className="hidden [@media(max-height:550px)_and_(max-width:720px)]:inline">{isPending ? "Salvando" : errorMessage || conflict || storageFailed ? "Erro" : dirty ? "Local" : "Novo"}</span></p>}
        {creationModal && <Button type="button" variant="ghost" disabled={isPending} onClick={handleCancel}>Cancelar</Button>}
        <Button type="submit" className={creationModal ? "[@media(min-width:900px)_and_(min-height:700px)]:hidden" : undefined} disabled={isPending || conflict}>
          {isPending ? "Salvando..." : isEditing ? "Salvar alterações" : "Criar personagem"}
        </Button>
      </div>
    </form>
  );
  return creationModal ? <CreationDialog titleId={titleId} onCancel={handleCancel} onVisibility={setDialogReady} confirmExit={confirmExit} storageFailed={storageFailed} onContinue={() => setConfirmExit(false)} onExit={onCancelEdit}>
    <div className="grid h-full min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] [@media(min-width:900px)_and_(min-height:700px)]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] [@media(min-width:900px)_and_(min-height:700px)]:grid-rows-1">
      <aside className="flex min-h-0 min-w-0 flex-col border-b border-line-subtle bg-surface-subtle px-4 py-2 [@media(max-height:550px)]:py-0 [@media(min-width:900px)_and_(min-height:700px)]:border-b-0 [@media(min-width:900px)_and_(min-height:700px)]:border-r [@media(min-width:900px)_and_(min-height:700px)]:p-4">
        <div data-character-identity-header className="relative flex w-full flex-col items-center text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent-primary">Ateliê do Personagem</p>
          <div data-character-avatar aria-hidden="true" className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-subtle bg-surface-panel font-editorial text-xl text-accent-primary [@media(max-height:550px)]:mt-0 [@media(max-height:550px)]:h-6 [@media(max-height:550px)]:w-6 [@media(max-height:550px)]:text-sm [@media(min-width:900px)_and_(min-height:700px)]:mt-2 [@media(min-width:900px)_and_(min-height:700px)]:h-16 [@media(min-width:900px)_and_(min-height:700px)]:w-16">{form.name.trim().split(/\s+/u).filter(Boolean).slice(0, 2).map(part => Array.from(part)[0].toLocaleUpperCase()).join("") || "?"}</div>
          <span aria-hidden="true" className="absolute bottom-2 right-0 hidden text-xs font-semibold text-ink-primary [@media(max-height:550px)_and_(max-width:720px)]:block">Novo personagem</span>
          {form.nickname.trim() && <p className="max-w-full truncate text-xs text-ink-muted [@media(max-height:550px)_and_(max-width:720px)]:hidden">“{form.nickname.trim()}”</p>}
        </div>
        <div className="hidden min-w-0 [@media(min-width:900px)_and_(min-height:700px)]:block"><IdentityCardsGrid form={form} /></div>
        <div className="mt-auto hidden w-full pt-3 [@media(min-width:900px)_and_(min-height:700px)]:block"><dl><PreviewValueCard label="Objetivo do personagem" value={form.goal} narrative /></dl><Button type="submit" form={formId} disabled={isPending || conflict} className="mt-3 w-full">{isPending ? "Salvando..." : "Criar personagem"}</Button></div>
      </aside>
      {fields}
    </div>
  </CreationDialog> : fields;
}

function CharacterIdentityPreview({ form }: { form: CharacterFormState }) {
  return <div className="w-full min-w-0"><IdentityCardsGrid form={form} /><dl className="mt-6"><PreviewValueCard label="Objetivo do personagem" value={form.goal} narrative /></dl></div>;
}

function IdentityCardsGrid({ form }: { form: CharacterFormState }) {
  return <dl data-character-preview className="mt-7 grid w-full min-w-0 grid-cols-2 gap-x-2 gap-y-3">
      <PreviewValueCard label="Nome completo" value={form.name} />
      <PreviewValueCard label="Papel narrativo" value={form.narrativeFunction} />
      <PreviewValueCard label="Idade" value={form.age} />
      <PreviewValueCard label="Sexo" value={form.sex} />
    </dl>;
}

function PreviewValueCard({ label, value, narrative = false }: { label: string; value: string; narrative?: boolean }) {
  const text = value.trim();
  return <div className={`min-w-0 rounded-editorial-control border border-line-subtle bg-surface-panel px-3 py-2 ${narrative ? "col-span-2 min-h-16" : ""}`}>
    <dt className="text-xs font-medium text-ink-muted">{label}</dt>
    <dd className={`mt-0.5 [overflow-wrap:anywhere] text-sm ${text ? "text-ink-primary" : "text-ink-muted"}`}><span className={narrative ? "line-clamp-2" : "line-clamp-1"}>{text || "—"}</span>{narrative && text && <span className="block text-xs text-ink-muted">Texto completo na aba Motivação.</span>}</dd>
  </div>;
}

function CreationDialog({ titleId, onCancel, onVisibility, confirmExit, storageFailed, onContinue, onExit, children }: { titleId: string; onCancel: () => void; onVisibility: (ready: boolean) => void; confirmExit: boolean; storageFailed: boolean; onContinue: () => void; onExit: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    if (!dialog) return;
    let focused: HTMLElement | null = dialog.querySelector("input");
    let position = 0;
    // The top layer escapes ancestor opacity/inertness. Suspend it while its catalog
    // is hidden or the existing session guard is verifying access, keeping the form mounted.
    const ancestors: HTMLElement[] = [];
    for (let parent = dialog.parentElement; parent; parent = parent.parentElement) ancestors.push(parent);
    function syncVisibility() {
      if (!dialog) return;
      const suspended = ancestors.some(element => element.hidden || element.hasAttribute("inert"));
      if (suspended && dialog.open) {
        if (dialog.contains(document.activeElement)) focused = document.activeElement as HTMLElement;
        position = dialog.scrollTop;
        dialog.close();
        onVisibility(false);
      } else if (!suspended && !dialog.open) {
        dialog.showModal();
        onVisibility(true);
        focused?.focus({ preventScroll: true });
        dialog.scrollTop = position;
      }
    }
    const observer = new MutationObserver(syncVisibility);
    ancestors.forEach(element => observer.observe(element, { attributes: true, attributeFilter: ["hidden", "inert"] }));
    syncVisibility();
    return () => { observer.disconnect(); dialog.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [ref, onVisibility]);
  return <dialog ref={ref} aria-labelledby={titleId} aria-modal="true" onKeyDown={event => { if (event.key === "Escape" && confirmExit) { event.preventDefault(); event.stopPropagation(); onContinue(); } else keepFocusInside(event); }} onCancel={event => { event.preventDefault(); if (confirmExit) onContinue(); else onCancel(); }} className="fixed inset-4 m-auto h-[650px] [@media(min-width:900px)_and_(min-height:700px)]:h-[570px] max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-5xl overflow-hidden overscroll-contain rounded-editorial-panel border border-line-subtle bg-surface-panel p-0 text-ink-primary shadow-editorial-raised backdrop:bg-[color-mix(in_srgb,var(--text-primary)_40%,transparent)]">
    <div className="h-full" inert={confirmExit}>{children}</div>
    {confirmExit && <ExitConfirmation storageFailed={storageFailed} onContinue={onContinue} onExit={onExit} />}
  </dialog>;
}

function ExitConfirmation({ storageFailed, onContinue, onExit }: { storageFailed: boolean; onContinue: () => void; onExit: () => void }) {
  const container = useRef<HTMLDivElement>(null);
  const title = useId();
  const description = useId();
  useEffect(() => {
    container.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);
  return <div className="absolute inset-0 z-10 flex items-center justify-center bg-[color-mix(in_srgb,var(--text-primary)_40%,transparent)] p-4">
    <div ref={container} role="alertdialog" aria-modal="true" aria-labelledby={title} aria-describedby={description} className="max-h-full w-full max-w-md overflow-y-auto rounded-editorial-panel border border-line-subtle bg-surface-panel p-6 shadow-editorial-raised">
      <h2 id={title} className="font-editorial text-xl font-semibold">Sair da criação?</h2>
      <p id={description} className="mt-3 text-sm text-ink-muted">{storageFailed ? "Não foi possível guardar o rascunho neste dispositivo. Ao sair, a recuperação após recarregar a página não está garantida." : "Seu rascunho está guardado neste dispositivo e poderá ser recuperado ao voltar."}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3"><Button type="button" variant="ghost" onClick={onContinue}>Continuar editando</Button><Button type="button" onClick={onExit}>Sair da criação</Button></div>
    </div>
  </div>;
}

function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
  )].filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0 && !element.closest("[hidden], [inert]"));
  if (!controls.length) return;
  const first = controls[0];
  const last = controls[controls.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

function FormSection({ icon, title, children, compact = false }: { icon: IconName; title: string; children: ReactNode; compact?: boolean }) {
  if (!compact) return <SectionCard icon={icon} title={title}>{children}</SectionCard>;
  return (
    <section className="grid gap-2 border-t border-line-subtle pt-3">
      <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
      <div className="grid gap-2.5">{children}</div>
    </section>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`grid gap-1 text-sm ${className}`}>
      <span className="font-semibold text-ink-primary">{label}</span>
      {children}
    </label>
  );
}

function TextAreaField({
  label,
  value,
  disabled,
  soft,
  rows = 3,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  soft: boolean;
  rows?: number;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <Textarea
        tone={soft ? "editorial-soft" : "default"}
        value={value}
        rows={rows}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="max-h-48 min-h-20 resize-y [field-sizing:content]"
      />
    </Field>
  );
}

function nullableText(value: string) {
  return value.trim() ? value.trim() : null;
}

function toFormState(character: CharacterResponse): CharacterFormState {
  return {
    name: character.name,
    nickname: character.nickname ?? "",
    age: character.age === null ? "" : String(character.age),
    sex: character.sex ?? "",
    narrativeFunction: character.narrativeFunction ?? "",
    goal: character.goal ?? "",
    conflict: character.conflict ?? "",
    arc: character.arc ?? "",
    physicalDescription: character.physicalDescription ?? "",
    personality: character.personality ?? "",
    biography: character.biography ?? "",
    notes: character.notes ?? "",
  };
}
