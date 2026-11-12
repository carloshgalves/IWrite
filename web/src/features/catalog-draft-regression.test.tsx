import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CharacterForm } from "@/features/characters/components/character-form";
import { ItemForm } from "@/features/items/components/item-form";
import { LocationForm } from "@/features/locations/components/location-form";
import type { CharacterResponse } from "@/features/characters/types";
import type { ItemResponse } from "@/features/items/types";
import type { LocationResponse } from "@/features/locations/types";

const common = { id: "entity", bookId: "book", name: "Original", createdAt: "2026-01-01", updatedAt: "2026-01-01", notes: null };
const character: CharacterResponse = { ...common, nickname: null, age: null, sex: null, narrativeFunction: null, goal: null, conflict: null, arc: null, physicalDescription: null, personality: null, biography: null };
const item: ItemResponse = { ...common, type: null, description: null, origin: null, currentOwnerCharacterId: null, currentOwnerCharacter: null, narrativeImportance: null };
const location: LocationResponse = { ...common, type: null, description: null, historyContext: null, narrativeImportance: null };
const props = { isPending: false, errorMessage: null, successMessage: null, onCancelEdit: vi.fn(), onSubmit: vi.fn() };
const cases = [
  { label: "personagem", component: (revision = "2026-01-01", saved = false) => <CharacterForm {...props} successMessage={saved ? "Salvo" : null} character={{ ...character, updatedAt: revision }} /> },
  { label: "item", component: (revision = "2026-01-01", saved = false) => <ItemForm {...props} successMessage={saved ? "Salvo" : null} item={{ ...item, updatedAt: revision }} characters={[]} charactersPending={false} /> },
  { label: "localização", component: (revision = "2026-01-01", saved = false) => <LocationForm {...props} successMessage={saved ? "Salvo" : null} location={{ ...location, updatedAt: revision }} /> },
];

describe.each(cases)("rascunho de $label", ({ component }) => {
  it("preserva o texto quando a janela perde e recupera o foco", () => {
    render(component());
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Alteração sintética" } });
    fireEvent.blur(window);
    fireEvent.focus(window);
    expect(screen.getByLabelText("Nome")).toHaveValue("Alteração sintética");
  });

  it("preserva o texto após refetch da mesma entidade", () => {
    const view = render(component());
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Alteração sintética" } });
    view.rerender(component());
    expect(screen.getByLabelText("Nome")).toHaveValue("Alteração sintética");
  });
  it("mantém o rascunho e bloqueia o envio diante de uma revisão diferente", () => {
    const view = render(component());
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Alteração sintética" } });
    view.rerender(component("2026-02-01"));
    expect(screen.getByLabelText("Nome")).toHaveValue("Alteração sintética");
    expect(screen.getByRole("button", { name: /salvar/i })).toBeDisabled();
    expect(screen.getByText(/versão no servidor mudou/i)).toBeInTheDocument();
  });

  it("aceita a resposta da própria gravação", () => {
    const view = render(component());
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Alteração sintética" } });
    view.rerender(component("2026-02-01", true));
    expect(screen.getByRole("button", { name: /salvar/i })).toBeEnabled();
    expect(screen.getByLabelText("Nome")).toHaveValue("Original");
  });

});

describe.each([
  { name: "personagem novo", form: () => <CharacterForm {...props} bookId="book" draftScope="scope" character={null} /> },
  { name: "personagem existente", form: () => <CharacterForm {...props} bookId="book" draftScope="scope" character={character} /> },
  { name: "item novo", form: () => <ItemForm {...props} bookId="book" draftScope="scope" item={null} characters={[character]} charactersPending={false} /> },
  { name: "item existente", form: () => <ItemForm {...props} bookId="book" draftScope="scope" item={item} characters={[character]} charactersPending={false} /> },
  { name: "localização nova", form: () => <LocationForm {...props} bookId="book" draftScope="scope" location={null} /> },
  { name: "localização existente", form: () => <LocationForm {...props} bookId="book" draftScope="scope" location={location} /> },
])("recuperação de $name", ({ form }) => {
  it("recupera nome e notas após desmontar e montar novamente", () => {
    localStorage.clear();
    const view = render(form());
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Nome sintético" } });
    fireEvent.change(screen.getByLabelText("Notas"), { target: { value: "Notas sintéticas".repeat(100) } });
    expect(screen.getByText(/Rascunho não salvo|Alterações não enviadas ao servidor/)).toBeInTheDocument();
    view.unmount();
    render(form());
    expect(screen.getByLabelText("Nome")).toHaveValue("Nome sintético");
    expect(screen.getByLabelText("Notas")).toHaveValue("Notas sintéticas".repeat(100));
  });
});

it("cópias da mesma ficha em abas diferentes continuam disponíveis", () => {
  localStorage.clear();
  const first = render(<LocationForm {...props} bookId="book" draftScope="scope" location={location} />);
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Primeira cópia" } });
  first.unmount();
  const second = render(<LocationForm {...props} bookId="book" draftScope="scope" location={location} />);
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Segunda cópia" } });
  second.unmount();
  render(<LocationForm {...props} bookId="book" draftScope="scope" location={location} />);
  expect(screen.getByLabelText("Cópias de rascunho")).toBeInTheDocument();
  fireEvent.click(screen.getByText(/Cópias locais \(/));
  fireEvent.click(screen.getAllByRole("button", { name: "Recuperar cópia" })[1]);
  expect(screen.getByLabelText("Nome")).toHaveValue("Primeira cópia");
});

it("rascunhos não são recuperados em outra conta ou livro", () => {
  localStorage.clear();
  const first = render(<LocationForm {...props} bookId="book" draftScope="scope-a" location={null} />);
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Privado sintético" } });
  first.unmount();
  const second = render(<LocationForm {...props} bookId="book" draftScope="scope-b" location={null} />);
  expect(screen.getByLabelText("Nome")).toHaveValue("");
  second.unmount();
  render(<LocationForm {...props} bookId="other-book" draftScope="scope-a" location={null} />);
  expect(screen.getByLabelText("Nome")).toHaveValue("");
});

it("não descarta uma cópia que outra aba atualizou após a lista ser exibida", async () => {
  localStorage.clear();
  const { saveCatalogDraft, listCatalogDrafts } = await import("@/features/catalog/catalog-drafts");
  const draft = { id: "tab-one", scope: "scope", bookId: "book", kind: "location", entityId: "new", revision: null, fields: { name: "Primeiro", type: "", description: "", historyContext: "", narrativeImportance: "", notes: "" }, updatedAt: Date.now() - 10 };
  saveCatalogDraft(draft);
  saveCatalogDraft({ ...draft, id: "tab-two", fields: { ...draft.fields, name: "Outra cópia" }, updatedAt: Date.now() });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<LocationForm {...props} bookId="book" draftScope="scope" location={null} />);
  saveCatalogDraft({ ...draft, fields: { ...draft.fields, name: "Mais recente" }, updatedAt: Date.now() + 1 });
  const row = screen.getByText(/Primeiro —/).parentElement!;
  fireEvent.click(row.querySelectorAll("button")[1]);
  expect(listCatalogDrafts("scope", "book", "location", "new").find(item => item.id === "tab-one")?.fields.name).toBe("Mais recente");
  vi.restoreAllMocks();
});

it("evento atrasado após limpeza da sessão não recria rascunho em memória", async () => {
  const { clearDrafts, adoptDraftScope } = await import("@/features/scenes/drafts/draft-store");
  const { findUnstoredEntity } = await import("@/features/catalog/unstored-drafts");
  clearDrafts();
  adoptDraftScope("scope");
  render(<LocationForm {...props} bookId="book" draftScope="scope" location={null} />);
  clearDrafts();
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Evento atrasado" } });
  expect(findUnstoredEntity("scope", "book", "location")).toBeUndefined();
});

it("após salvar uma cópia, outra cópia continua recuperável sem remontar", async () => {
  const { saveCatalogDraft } = await import("@/features/catalog/catalog-drafts");
  const { clearDrafts, adoptDraftScope } = await import("@/features/scenes/drafts/draft-store");
  clearDrafts();
  adoptDraftScope("scope");
  const fields = { name: "Primeira cópia", type: "", description: "", historyContext: "", narrativeImportance: "", notes: "" };
  const draft = { id: "old", scope: "scope", bookId: "book", kind: "location", entityId: "location-id", revision: location.updatedAt, fields, updatedAt: Date.now() - 10 };
  saveCatalogDraft(draft);
  saveCatalogDraft({ ...draft, id: "latest", fields: { ...fields, name: "Segunda cópia" }, updatedAt: Date.now() });
  let confirmSave: (() => void) | undefined;
  const onSubmit = vi.fn((_payload, onSaved: () => void) => { confirmSave = onSaved; });
  const base = { ...location, id: "location-id" };
  const view = render(<LocationForm {...props} onSubmit={onSubmit} bookId="book" draftScope="scope" location={base} />);
  fireEvent.click(screen.getByRole("button", { name: "Salvar localização" }));
  confirmSave?.();
  view.rerender(<LocationForm {...props} onSubmit={onSubmit} bookId="book" draftScope="scope" successMessage="Salvo" location={{ ...base, name: "Segunda cópia" }} />);
  expect(screen.getByText(/Primeira cópia —/)).toBeInTheDocument();
  fireEvent.click(screen.getByText(/Cópias locais \(/));
  fireEvent.click(screen.getByRole("button", { name: "Recuperar cópia" }));
  expect(screen.getByLabelText("Nome")).toHaveValue("Primeira cópia");
});
