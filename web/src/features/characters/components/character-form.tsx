"use client";

import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useState } from "react";
import { catalogScrollKey, useScrollRestoration } from "@/features/workspace/scene-scroll";
import { DraftChoices } from "@/features/catalog/draft-choices";
import { useCatalogForm } from "@/features/catalog/use-catalog-form";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { Input } from "@/components/ui/input";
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
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [validationField, setValidationField] = useState<"name" | "age" | null>(null);
  useEffect(() => { onReady?.(); }, [onReady]);
  const isEditing = Boolean(character);
  const titleId = useId();
  const errorId = useId();
  // Keep the existing complete draft schema, including drafts created before the modal.
  const recoveredDetails = [form.age, form.sex, form.goal, form.conflict, form.arc, form.physicalDescription, form.personality, form.biography, form.notes].some(Boolean);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => { if (recoveredDetails) setExpanded(true); }, [recoveredDetails]);
  const minimal = creationModal && !expanded && !recoveredDetails;
  function handleCancel() {
    if (isPending) return;
    if (creationModal && dirty && !window.confirm("Fechar a criação? O rascunho será mantido neste dispositivo quando disponível.")) return;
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
      event.currentTarget.querySelector("input")?.focus();
      return;
    }

    const age = form.age.trim() ? Number(form.age) : null;
    if (age !== null && (!Number.isInteger(age) || age < 0)) {
      setValidationField("age");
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

  const fields = (
    <form onSubmit={handleSubmit} className="grid min-w-0 gap-4 rounded-editorial-panel border border-line-subtle bg-surface-panel p-4 shadow-editorial-panel md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
        <div>
          <h2 id={titleId} className="font-editorial text-xl font-semibold text-ink-primary">{title}</h2>
          <p className="text-sm text-ink-muted">{creationModal ? "Comece pelo nome. Complete a ficha depois de criar." : "Edite a ficha narrativa completa do personagem."}</p>
        </div>

        <Button type="button" variant="ghost" disabled={isPending} onClick={handleCancel}>
          Cancelar
        </Button>
      </div>

      <FormSection title="Dados básicos">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Nome" className="md:col-span-2">
            <Input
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
              value={form.nickname}
              onChange={(event) => updateField("nickname", event.target.value)}
              disabled={isPending}
            />
          </Field>

          <Field label="Função narrativa">
            <Input
              value={form.narrativeFunction}
              onChange={(event) => updateField("narrativeFunction", event.target.value)}
              disabled={isPending}
            />
          </Field>
          {!minimal ? <>
          <Field label="Idade">
            <Input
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
            <Input value={form.sex} onChange={(event) => updateField("sex", event.target.value)} disabled={isPending} />
          </Field>


          </> : null}
        </div>
      </FormSection>

      {!minimal ? <>
      <FormSection title="Motivação narrativa">
        <TextAreaField
          label="Objetivo"
          value={form.goal}
          onChange={(value) => updateField("goal", value)}
          disabled={isPending}
        />
        <TextAreaField
          label="Conflito"
          value={form.conflict}
          onChange={(value) => updateField("conflict", value)}
          disabled={isPending}
        />
        <TextAreaField
          label="Arco"
          value={form.arc}
          onChange={(value) => updateField("arc", value)}
          disabled={isPending}
        />
      </FormSection>

      <FormSection title="Descrição">
        <TextAreaField
          label="Descrição física"
          value={form.physicalDescription}
          onChange={(value) => updateField("physicalDescription", value)}
          disabled={isPending}
        />
        <TextAreaField
          label="Personalidade"
          value={form.personality}
          onChange={(value) => updateField("personality", value)}
          disabled={isPending}
        />
        <TextAreaField
          label="Biografia"
          value={form.biography}
          onChange={(value) => updateField("biography", value)}
          disabled={isPending}
        />
      </FormSection>

      <FormSection title="Notas">
        <TextAreaField
          label="Notas"
          value={form.notes}
          onChange={(value) => updateField("notes", value)}
          disabled={isPending}
          rows={4}
        />
      </FormSection>

      </> : null}

      <DraftChoices disabled={isPending} drafts={drafts} onRecover={recoverDraft} onDiscard={discardDraft} />
      {dirty ? <p role="status">Rascunho não salvo</p> : null}
      {storageFailed ? <FeedbackMessage variant="error">Não foi possível guardar o rascunho neste dispositivo. Copie o conteúdo antes de sair.</FeedbackMessage> : null}
      {conflict ? <FeedbackMessage variant="error">A versão no servidor mudou. Copie suas alterações antes de cancelar e reabrir para revisar a versão atual.</FeedbackMessage> : null}
      {dirty ? <Button type="button" variant="ghost" disabled={isPending} onClick={() => { if (window.confirm("Descartar as alterações não salvas?")) discard(); }}>Descartar rascunho</Button> : null}
      {validationMessage ? <FeedbackMessage id={errorId} variant="error">{validationMessage}</FeedbackMessage> : null}
      {errorMessage ? <FeedbackMessage variant="error">{errorMessage}</FeedbackMessage> : null}

      {isPending ? <p role="status">Salvando personagem…</p> : successMessage && !dirty ? <FeedbackMessage variant="success">Alterações salvas</FeedbackMessage> : null}
      <div className="border-t border-line-subtle pt-4">
        <Button type="submit" disabled={isPending || conflict}>
          {isPending ? "Salvando..." : isEditing ? "Salvar alterações" : "Criar personagem"}
        </Button>
      </div>
    </form>
  );
  return creationModal ? <CreationDialog titleId={titleId} onCancel={handleCancel} scrollKey={draftScope && bookId ? catalogScrollKey(draftScope, bookId, "character", "new-dialog") : null}>
    <div className="grid min-w-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <aside className="border-b border-line-subtle bg-surface-subtle p-5 sm:border-b-0 sm:border-r">
        <p className="font-editorial text-xl text-accent-primary">O elenco da sua história</p>
        <p className="mt-3 text-sm leading-6 text-ink-muted">Dê nome a quem move sua narrativa. Depois, desenvolva motivações, conflitos e a trajetória do personagem na ficha completa.</p>
      </aside>
      {fields}
    </div>
  </CreationDialog> : fields;
}

function CreationDialog({ titleId, onCancel, scrollKey, children }: { titleId: string; onCancel: () => void; scrollKey: string | null; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const scroll = useScrollRestoration<HTMLDialogElement>(scrollKey, ready);
  const ref = scroll.ref;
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
      } else if (!suspended && !dialog.open) {
        dialog.showModal();
        focused?.focus({ preventScroll: true });
        dialog.scrollTop = position;
        setReady(true);
      }
    }
    const observer = new MutationObserver(syncVisibility);
    ancestors.forEach(element => observer.observe(element, { attributes: true, attributeFilter: ["hidden", "inert"] }));
    syncVisibility();
    return () => { observer.disconnect(); dialog.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [ref]);
  return <dialog ref={ref} aria-labelledby={titleId} aria-modal="true" onScroll={scroll.onScroll} onKeyDown={keepFocusInside} onCancel={event => { event.preventDefault(); onCancel(); }} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto overscroll-contain rounded-editorial-panel border border-line-subtle bg-surface-panel p-0 text-ink-primary shadow-editorial-raised backdrop:bg-[color-mix(in_srgb,var(--text-primary)_40%,transparent)]">
    {children}
  </dialog>;
}

function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
  )].filter(element => element.getClientRects().length > 0 && !element.closest("[hidden], [inert]"));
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

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-line-subtle pt-4">
      <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
      <div className="grid gap-3">{children}</div>
    </section>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`grid gap-1 text-sm ${className}`}>
      <span className="font-medium text-ink-primary">{label}</span>
      {children}
    </label>
  );
}

function TextAreaField({
  label,
  value,
  disabled,
  rows = 3,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  rows?: number;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <Textarea
        value={value}
        rows={rows}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="resize-y"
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
