"use client";

import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { CreationDialog } from "@/features/catalog/creation-dialog";
import { catalogScrollKey, useScrollRestoration, useShortCatalogViewport } from "@/features/workspace/scene-scroll";
import { DraftChoices } from "@/features/catalog/draft-choices";
import { useCatalogForm } from "@/features/catalog/use-catalog-form";
import { Button } from "@/components/ui/button";
import { FeedbackMessage } from "@/components/ui/feedback-message";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { CharacterResponse } from "@/features/characters/types";
import type { ItemRequest, ItemResponse } from "@/features/items/types";

type ItemFormProps = {
  onReady?: () => void;
  creationModal?: boolean;
  bookId?: string;
  draftScope?: string;
  item: ItemResponse | null;
  characters: CharacterResponse[];
  isPending: boolean;
  charactersPending: boolean;
  errorMessage: string | null;
  successMessage: string | null;
  onCancelEdit: () => void;
  onSubmit: (payload: ItemRequest, onSaved: () => void) => void;
};

type ItemFormState = {
  name: string;
  type: string;
  description: string;
  origin: string;
  currentOwnerCharacterId: string;
  narrativeImportance: string;
  notes: string;
};

const emptyForm: ItemFormState = {
  name: "",
  type: "",
  description: "",
  origin: "",
  currentOwnerCharacterId: "",
  narrativeImportance: "",
  notes: "",
};

export function ItemForm({
  onReady,
  creationModal = false,
  bookId,
  draftScope,
  item,
  characters,
  isPending,
  charactersPending,
  errorMessage,
  successMessage,
  onCancelEdit,
  onSubmit,
}: ItemFormProps) {
  const { form, setForm, conflict, dirty, storageFailed, discard, captureSave, drafts, recoverDraft, discardDraft } = useCatalogForm(item, emptyForm, toFormState, Boolean(successMessage), { scope: draftScope, bookId, kind: "item" });
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [activeTab, setActiveTab] = useState(0);
  const [dialogReady, setDialogReady] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const exitFocus = useRef<HTMLElement | null>(null);
  const tabId = useId();
  const titleId = useId();
  const errorId = useId();
  const shortViewport = useShortCatalogViewport();
  const contentScroll = useScrollRestoration<HTMLElement>(creationModal && draftScope && bookId ? catalogScrollKey(draftScope, bookId, "item", `new-dialog-tab-${activeTab}`) : null, dialogReady, shortViewport);
  useEffect(() => { if (!confirmExit && exitFocus.current?.isConnected) { exitFocus.current.focus({ preventScroll: true }); exitFocus.current = null; } }, [confirmExit]);
  useEffect(() => { if (creationModal && validationMessage && activeTab === 0) document.getElementById(`${tabId}-name`)?.focus(); }, [creationModal, validationMessage, validationAttempt, activeTab, tabId]);
  function handleCancel() {
    if (isPending) return;
    if (creationModal && dirty) { exitFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setConfirmExit(true); return; }
    onCancelEdit();
  }
  useEffect(() => { onReady?.(); }, [onReady]);
  const isEditing = Boolean(item);
  const missingOwner = Boolean(form.currentOwnerCharacterId) && !characters.some(character => character.id === form.currentOwnerCharacterId);
  const missingOwnerName = item?.currentOwnerCharacterId === form.currentOwnerCharacterId && item?.currentOwnerCharacter?.id === form.currentOwnerCharacterId
    ? item.currentOwnerCharacter.name : "Dono indisponível no momento";

  const title = useMemo(() => (isEditing ? "Editar item" : "Novo item"), [isEditing]);

  function updateField(field: keyof ItemFormState, value: string) {
    setValidationMessage(null);
    setForm((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (conflict || isPending) return;

    if (!form.name.trim()) {
      if (creationModal) setActiveTab(0);
      setValidationAttempt(attempt => attempt + 1);
      setValidationMessage("Informe o nome do item.");
      return;
    }

    onSubmit({
      name: form.name.trim(),
      type: nullableText(form.type),
      description: nullableText(form.description),
      origin: nullableText(form.origin),
      currentOwnerCharacterId: form.currentOwnerCharacterId || null,
      narrativeImportance: nullableText(form.narrativeImportance),
      notes: nullableText(form.notes),
    }, captureSave());
  }

  const tabs = ["Identidade", "Narrativa", "Notas"];
  const fields = (
    <form ref={creationModal && shortViewport ? contentScroll.ref as React.RefObject<HTMLFormElement> : undefined} onScroll={creationModal && shortViewport ? contentScroll.onScroll : undefined} onSubmit={handleSubmit} className={creationModal ? "relative flex min-h-0 min-w-0 flex-col bg-surface-panel [@media(max-height:350px)]:overflow-y-auto" : "grid min-w-0 gap-4 rounded-editorial-panel border border-line-subtle bg-surface-panel p-4 shadow-editorial-panel md:p-5"}>
      <div className={creationModal ? "shrink-0 px-5 py-3 [@media(max-height:550px)]:sr-only" : "flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4"}>
        <div>
          <h2 id={titleId} className="font-editorial text-xl font-semibold text-ink-primary">{title}</h2>
          <p className="text-sm text-ink-muted">Organize objetos, pistas e artefatos importantes do livro.</p>
        </div>

        {!creationModal && <div className="flex flex-wrap gap-2"><Button type="button" variant="ghost" onClick={handleCancel}>Cancelar</Button><Button type="submit" disabled={isPending || conflict}>{isPending ? "Salvando..." : isEditing ? "Salvar item" : "Criar item"}</Button></div>}
      </div>

      {creationModal && <div role="tablist" aria-label="Seções da ficha" className="flex shrink-0 overflow-x-auto border-b border-line-subtle px-4">
        {tabs.map((tab, index) => <button key={tab} type="button" role="tab" id={`${tabId}-tab-${index}`} aria-controls={`${tabId}-panel-${index}`} aria-selected={activeTab === index} tabIndex={activeTab === index ? 0 : -1} onClick={() => { contentScroll.save(); setActiveTab(index); }} onKeyDown={event => {
          let next = index;
          if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
          else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = tabs.length - 1;
          else return;
          event.preventDefault(); contentScroll.save(); setActiveTab(next); document.getElementById(`${tabId}-tab-${next}`)?.focus();
        }} className={`min-h-11 min-w-fit flex-1 border-b-2 px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary ${activeTab === index ? "border-accent-primary text-accent-primary" : "border-transparent text-ink-primary"}`}>{tab}</button>)}
      </div>}
      <div data-catalog-form-scroll={creationModal ? "" : undefined} ref={creationModal && !shortViewport ? contentScroll.ref as React.RefObject<HTMLDivElement> : undefined} onScroll={creationModal && !shortViewport ? contentScroll.onScroll : undefined} className={creationModal ? "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 [@media(max-height:350px)]:min-h-[12rem] [@media(max-height:350px)]:flex-none [@media(max-height:350px)]:overflow-visible" : "grid gap-4"}>
      <div role={creationModal ? "tabpanel" : undefined} id={creationModal ? `${tabId}-panel-0` : undefined} aria-labelledby={creationModal ? `${tabId}-tab-0` : undefined} hidden={creationModal && activeTab !== 0}>
      <FormSection title="Dados básicos">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Nome" className="md:col-span-2">
            <Input
              id={creationModal ? `${tabId}-name` : undefined}
              aria-invalid={Boolean(validationMessage)}
              aria-describedby={validationMessage ? errorId : undefined}
              value={form.name}
              onChange={(event) => updateField("name", event.target.value)}
              disabled={isPending}
              placeholder="Nome do item"
            />
          </Field>

          <Field label="Tipo">
            <Input
              value={form.type}
              onChange={(event) => updateField("type", event.target.value)}
              disabled={isPending}
              placeholder="Arma, pista, relíquia..."
            />
          </Field>

          <Field label="Dono atual">
            <Select
              value={form.currentOwnerCharacterId}
              onChange={(event) => updateField("currentOwnerCharacterId", event.target.value)}
              disabled={isPending || charactersPending}
              className="text-sm"
            >
              <option value="">Nenhum dono</option>
              {missingOwner && <option value={form.currentOwnerCharacterId}>{missingOwnerName}</option>}
              {characters.map((character) => (
                <option key={character.id} value={character.id}>
                  {character.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </FormSection>

      </div>
      <div role={creationModal ? "tabpanel" : undefined} id={creationModal ? `${tabId}-panel-1` : undefined} aria-labelledby={creationModal ? `${tabId}-tab-1` : undefined} hidden={creationModal && activeTab !== 1}>
      <FormSection title="Função narrativa">
        <TextAreaField
          label="Descrição"
          value={form.description}
          onChange={(value) => updateField("description", value)}
          disabled={isPending}
        />
        <TextAreaField
          label="Origem"
          value={form.origin}
          onChange={(value) => updateField("origin", value)}
          disabled={isPending}
        />
        <TextAreaField
          label="Importância narrativa"
          value={form.narrativeImportance}
          onChange={(value) => updateField("narrativeImportance", value)}
          disabled={isPending}
        />
      </FormSection>

      </div>
      <div role={creationModal ? "tabpanel" : undefined} id={creationModal ? `${tabId}-panel-2` : undefined} aria-labelledby={creationModal ? `${tabId}-tab-2` : undefined} hidden={creationModal && activeTab !== 2}>
      <FormSection title="Notas">
        <TextAreaField
          label="Notas"
          value={form.notes}
          onChange={(value) => updateField("notes", value)}
          disabled={isPending}
          rows={4}
        />
      </FormSection>

      </div>
      <DraftChoices disabled={isPending} drafts={drafts} onRecover={recoverDraft} onDiscard={discardDraft} />
      {dirty && !creationModal ? <p role="status">Alterações não enviadas ao servidor</p> : null}
      {storageFailed ? <FeedbackMessage variant="error">Não foi possível guardar o rascunho neste dispositivo. Copie o conteúdo antes de sair.</FeedbackMessage> : null}
      {conflict ? <FeedbackMessage variant="error">A versão no servidor mudou. Copie suas alterações antes de cancelar e reabrir para revisar a versão atual.</FeedbackMessage> : null}
      {dirty ? <Button type="button" variant="ghost" disabled={isPending} onClick={() => { if (window.confirm("Descartar as alterações não salvas?")) discard(); }}>Descartar rascunho</Button> : null}
      {validationMessage ? <FeedbackMessage id={errorId} variant="error">{validationMessage}</FeedbackMessage> : null}
      {errorMessage ? <FeedbackMessage variant="error">{errorMessage}</FeedbackMessage> : null}

      {!creationModal && successMessage && !dirty ? <FeedbackMessage variant="success">Alterações salvas</FeedbackMessage> : null}
      </div>
      {creationModal && <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-line-subtle px-5 py-2">
        {creationModal && <p role="status" className="mr-auto text-xs text-ink-muted">{isPending ? "Salvando…" : errorMessage || conflict || storageFailed ? "Erro ao salvar" : dirty ? "Alterações não enviadas ao servidor" : "Novo rascunho"}</p>}
        {creationModal && <Button type="button" variant="ghost" disabled={isPending} onClick={handleCancel}>Cancelar</Button>}
        <Button type="submit" disabled={isPending || conflict}>
          {isPending ? "Salvando..." : isEditing ? "Salvar item" : "Criar item"}
        </Button>
      </div>}
    </form>
  );
  return creationModal ? <CreationDialog titleId={titleId} onCancel={handleCancel} onVisibility={setDialogReady} confirmExit={confirmExit} storageFailed={storageFailed} onContinue={() => setConfirmExit(false)} onExit={onCancelEdit}>
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] [@media(min-width:900px)_and_(min-height:700px)]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] [@media(min-width:900px)_and_(min-height:700px)]:grid-rows-1">
      <aside className="min-w-0 border-b border-line-subtle bg-surface-subtle p-4 text-center [@media(max-height:550px)]:p-1 [@media(max-height:350px)]:sr-only [@media(min-width:900px)_and_(min-height:700px)]:border-b-0 [@media(min-width:900px)_and_(min-height:700px)]:border-r">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent-primary">Ateliê de item</p>
        <div aria-hidden="true" className="mx-auto mt-2 flex h-12 w-12 [@media(max-height:550px)]:hidden items-center justify-center rounded-full border border-line-subtle bg-surface-panel font-editorial text-xl text-accent-primary">{form.name.trim().charAt(0).toLocaleUpperCase() || "?"}</div>
        <p className="mt-2 line-clamp-2 break-words font-editorial text-lg font-semibold [@media(max-height:550px)]:mt-0">{form.name.trim() || "Nova ficha"}</p>
        <p className="line-clamp-1 break-words text-sm text-ink-muted">{form.type.trim() || "Tipo não informado"}</p>
        <p className="line-clamp-1 break-words text-sm text-ink-muted">{characters.find(character => character.id === form.currentOwnerCharacterId)?.name || (missingOwner ? missingOwnerName : "Sem dono atual")}</p>
      </aside>
      {fields}
    </div>
  </CreationDialog> : fields;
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

function toFormState(item: ItemResponse): ItemFormState {
  return {
    name: item.name,
    type: item.type ?? "",
    description: item.description ?? "",
    origin: item.origin ?? "",
    currentOwnerCharacterId: item.currentOwnerCharacterId ?? "",
    narrativeImportance: item.narrativeImportance ?? "",
    notes: item.notes ?? "",
  };
}
