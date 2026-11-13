import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { CharactersPanel } from "./characters-panel";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { clearDrafts } from "@/features/scenes/drafts/draft-store";
import { ApiError } from "@/lib/api/client";
import type { CharacterResponse } from "../types";
import * as api from "../api/characters-api";

vi.mock("../api/characters-api", () => ({ listCharacters: vi.fn(), createCharacter: vi.fn(), updateCharacter: vi.fn(), deleteCharacter: vi.fn() }));
const character: CharacterResponse = { id: "character", bookId: "book", name: "Ana sintética", nickname: "An", age: 24, sex: "F", narrativeFunction: "Protagonista", goal: "Encontrar o mapa", conflict: "Medo", arc: "Confiança", physicalDescription: "Alta", personality: "Curiosa", biography: "Cartógrafa", notes: "Nota sintética", createdAt: "2026-01-01", updatedAt: "2026-01-01" };

beforeEach(() => {
  vi.resetAllMocks();
  clearDrafts();
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(api.listCharacters).mockResolvedValue([character]);
  // jsdom has no native dialog implementation. Browser tests prove modal focus/inertness.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(SESSION_QUERY_KEY, { draftScope: "scope" });
  const view = render(<QueryClientProvider client={client}><CharactersPanel bookId="book" /></QueryClientProvider>);
  return { ...view, client };
}

it("creates only on confirmation in a minimal modal, preserves API errors and opens the complete saved sheet", async () => {
  mount();
  await screen.findByRole("button", { name: /Selecionar Ana/ });
  const trigger = screen.getByRole("button", { name: /Novo personagem/ });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Novo personagem" });
  expect(within(dialog).getByLabelText("Idade")).toBeVisible();
  fireEvent.click(within(dialog).getAllByRole("button", { name: "Criar personagem" }).at(-1)!);
  expect(within(dialog).getByLabelText("Nome")).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "  Bia sintética  " } });
  fireEvent.change(within(dialog).getByLabelText("Apelido (opcional)"), { target: { value: " B " } });
  fireEvent.change(within(dialog).getByLabelText("Função narrativa"), { target: { value: "Aliada" } });
  expect(api.createCharacter).not.toHaveBeenCalled();
  vi.mocked(api.createCharacter).mockRejectedValueOnce(new ApiError("Falha sintética", 500));
  fireEvent.click(within(dialog).getAllByRole("button", { name: "Criar personagem" }).at(-1)!);
  expect(await within(dialog).findByText("Falha sintética")).toBeVisible();
  expect(within(dialog).getByLabelText("Nome")).toHaveValue("  Bia sintética  ");
  expect(screen.queryByText("Alterações salvas")).not.toBeInTheDocument();
  const saved = { ...character, id: "new-character", name: "Bia sintética", nickname: "B", narrativeFunction: "Aliada" };
  let resolve!: (value: CharacterResponse) => void;
  vi.mocked(api.createCharacter).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  fireEvent.click(within(dialog).getAllByRole("button", { name: "Criar personagem" }).at(-1)!);
  expect((await within(dialog).findAllByRole("button", { name: "Salvando..." })).every(button => button.hasAttribute("disabled"))).toBe(true);
  expect(screen.queryByText("Alterações salvas")).not.toBeInTheDocument();
  await act(async () => { resolve(saved); });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByRole("heading", { name: "Editar personagem" })).toBeVisible();
  expect(screen.getByLabelText("Nome")).toHaveValue("Bia sintética");
  expect(screen.getByLabelText("Biografia")).toHaveValue(character.biography);
  expect(api.createCharacter).toHaveBeenLastCalledWith("book", expect.objectContaining({ name: "Bia sintética", nickname: "B", narrativeFunction: "Aliada" }));
});

it("cancel and Escape protect the creation draft, restore focus and leave the selected sheet intact", async () => {
  const view = mount();
  fireEvent.click(await screen.findByRole("button", { name: /Selecionar Ana/ }));
  fireEvent.change(screen.getByLabelText("Notas"), { target: { value: "Edição sintética em andamento" } });
  const sheet = screen.getByLabelText("Notas");
  const trigger = screen.getByRole("button", { name: /Novo personagem/ });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Rascunho de criação" } });
  expect(within(dialog).getByRole("tab", { name: "Identidade" })).toHaveAccessibleDescription("Contém informações");
  fireEvent(dialog, new Event("cancel", { bubbles: false, cancelable: true }));
  const warning = within(dialog).getByRole("alertdialog");
  expect(within(warning).getByRole("button", { name: "Continuar editando" })).toHaveFocus();
  expect(warning).toHaveTextContent("guardado neste dispositivo");
  fireEvent(dialog, new Event("cancel", { bubbles: false, cancelable: true }));
  expect(within(dialog).queryByRole("alertdialog")).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Sair da criação" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(screen.getByLabelText("Notas")).toBe(sheet);
  expect(sheet).toHaveValue("Edição sintética em andamento");
  fireEvent.click(trigger);
  expect(within(screen.getByRole("dialog")).getByLabelText("Nome")).toHaveValue("Rascunho de criação");
  view.unmount();
  mount();
  await waitFor(() => expect(within(screen.getByRole("dialog")).getByLabelText("Nome")).toHaveValue("Rascunho de criação"));
  expect(api.createCharacter).not.toHaveBeenCalled();
});

it("warns accurately when local storage fails and keeps the draft in memory", async () => {
  mount();
  await screen.findByRole("button", { name: /Selecionar Ana/ });
  const trigger = await screen.findByRole("button", { name: /Novo personagem/ });
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog");
  const name = within(dialog).getByLabelText("Nome");
  const storage = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  fireEvent.change(name, { target: { value: "Nome sintético" } });
  const cancel = within(dialog).getByRole("button", { name: "Cancelar" });
  cancel.focus();
  fireEvent.click(cancel);
  const warning = within(dialog).getByRole("alertdialog");
  expect(warning).toHaveTextContent("Não foi possível guardar");
  fireEvent.click(within(warning).getByRole("button", { name: "Continuar editando" }));
  expect(cancel).toHaveFocus();
  expect(name).toHaveValue("Nome sintético");
  fireEvent.click(cancel);
  fireEvent.click(within(dialog).getByRole("button", { name: "Sair da criação" }));
  storage.mockRestore();
  fireEvent.click(trigger);
  expect(within(screen.getByRole("dialog")).getByLabelText("Nome")).toHaveValue("Nome sintético");
});

it("filters real data and isolates the actions menu from selection; deletion requires confirmation", async () => {
  vi.mocked(api.listCharacters).mockResolvedValue([character, { ...character, id: "second", name: "Zélia sintética", nickname: null, narrativeFunction: "Aliada" }]);
  mount();
  await screen.findByRole("button", { name: /Selecionar Ana/ });
  fireEvent.change(screen.getByRole("searchbox", { name: "Buscar personagens" }), { target: { value: "zelia" } });
  expect(screen.queryByRole("button", { name: /Selecionar Ana/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Selecionar Zélia/ })).toBeVisible();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Filtrar por função narrativa"), { target: { value: "Aliada" } });
  expect(screen.queryByRole("button", { name: /Selecionar Ana/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Filtrar por função narrativa"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Ações de Ana sintética" }));
  expect(screen.queryByLabelText("Nome")).not.toBeInTheDocument();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
  expect(api.deleteCharacter).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Ações de Ana sintética" }));
  confirm.mockReturnValue(true);
  vi.mocked(api.deleteCharacter).mockResolvedValue();
  fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
  await waitFor(() => expect(api.deleteCharacter).toHaveBeenCalledWith(character.id));
});

it("recovers every field of a legacy creation draft without dropping hidden data", async () => {
  const { saveCatalogDraft } = await import("@/features/catalog/catalog-drafts");
  const fields = { name: "Legado sintético", nickname: "Leg", age: "42", sex: "F", narrativeFunction: "Mentora", goal: "Objetivo sintético", conflict: "Conflito sintético", arc: "Arco sintético", physicalDescription: "Descrição sintética", personality: "Personalidade sintética", biography: "Biografia sintética", notes: "Notas sintéticas" };
  saveCatalogDraft({ id: "legacy", scope: "scope", bookId: "book", kind: "character", entityId: "new", revision: null, updatedAt: Date.now(), fields });
  mount();
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("tab", { name: "Notas" }));
  expect(within(dialog).getByRole("textbox", { name: "Notas" })).toHaveValue(fields.notes);
  fireEvent.click(within(dialog).getByRole("tab", { name: "Identidade" }));
  expect(within(dialog).getByLabelText("Idade")).toHaveValue(42);
  vi.mocked(api.createCharacter).mockResolvedValue({ ...character, id: "legacy-created" });
  fireEvent.click(within(dialog).getAllByRole("button", { name: "Criar personagem" }).at(-1)!);
  await waitFor(() => expect(api.createCharacter).toHaveBeenCalledWith("book", { ...fields, age: 42 }));
});

it("keeps recovered detailed fields mounted when their last value is cleared", async () => {
  const { saveCatalogDraft } = await import("@/features/catalog/catalog-drafts");
  saveCatalogDraft({
    id: "legacy-notes", scope: "scope", bookId: "book", kind: "character", entityId: "new", revision: null,
    updatedAt: Date.now(),
    fields: { name: "Legado sintético", nickname: "", age: "", sex: "", narrativeFunction: "", goal: "", conflict: "", arc: "", physicalDescription: "", personality: "", biography: "", notes: "Última nota" },
  });
  mount();
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("tab", { name: "Notas" }));
  const notes = await within(dialog).findByRole("textbox", { name: "Notas" });
  notes.focus();
  fireEvent.change(notes, { target: { value: "" } });
  expect(notes).toBeInTheDocument();
  expect(notes).toHaveFocus();
  fireEvent.change(notes, { target: { value: "Nova nota" } });
  expect(notes).toHaveValue("Nova nota");
});

it("preserves the full edit and shows conflict feedback on an actual HTTP 409", async () => {
  mount();
  fireEvent.click(await screen.findByRole("button", { name: /Selecionar Ana/ }));
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana editada" } });
  vi.mocked(api.updateCharacter).mockRejectedValue(new ApiError("Conflict", 409));
  fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
  expect(await screen.findByText(/Conflito ao salvar/)).toBeVisible();
  expect(screen.getByLabelText("Nome")).toHaveValue("Ana editada");
  expect(screen.getByLabelText("Notas")).toHaveValue(character.notes);
  expect(screen.queryByText("Alterações salvas")).not.toBeInTheDocument();
  expect(api.updateCharacter).toHaveBeenCalledWith(character.id, expect.objectContaining({ age: 24, sex: "F", goal: character.goal, conflict: character.conflict, arc: character.arc, physicalDescription: character.physicalDescription, personality: character.personality, biography: character.biography, notes: character.notes }));
});

it("suspends the top-layer dialog under session inertness or hidden navigation without remounting the draft", async () => {
  const view = mount();
  await screen.findByRole("button", { name: /Selecionar Ana/ });
  fireEvent.click(screen.getByRole("button", { name: /Novo personagem/ }));
  const dialog = screen.getByRole("dialog") as HTMLDialogElement;
  const name = within(dialog).getByLabelText("Nome") as HTMLInputElement;
  fireEvent.change(name, { target: { value: "Rascunho protegido" } });
  name.setSelectionRange(2, 6);
  await act(async () => { view.container.setAttribute("inert", ""); });
  expect(dialog.open).toBe(false);
  expect(name.isConnected).toBe(true);
  await act(async () => { view.container.removeAttribute("inert"); });
  expect(dialog.open).toBe(true);
  expect(name).toHaveFocus();
  expect([name.selectionStart, name.selectionEnd]).toEqual([2, 6]);
  await act(async () => { view.container.hidden = true; });
  expect(dialog.open).toBe(false);
  await act(async () => { view.container.hidden = false; });
  expect(within(screen.getByRole("dialog")).getByLabelText("Nome")).toBe(name);
  expect(name).toHaveValue("Rascunho protegido");
  expect(api.createCharacter).not.toHaveBeenCalled();
});

it.each(["-1", "1.5"])("keeps an invalid age %s in the full sheet with a linked error and no mutation", async age => {
  mount();
  fireEvent.click(await screen.findByRole("button", { name: /Selecionar Ana/ }));
  const input = screen.getByLabelText("Idade");
  fireEvent.change(input, { target: { value: age } });
  fireEvent.submit(screen.getByRole("button", { name: "Salvar alterações" }).closest("form")!);
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription("A idade deve ser zero ou maior.");
  expect(api.updateCharacter).not.toHaveBeenCalled();
});


it("navigates creation tabs with the keyboard and preserves fields in one payload", async () => {
  mount();
  await screen.findByRole("button", { name: /Selecionar Ana/ });
  fireEvent.click(screen.getByRole("button", { name: /Novo personagem/ }));
  const dialog = screen.getByRole("dialog");
  const tabs = within(dialog).getAllByRole("tab");
  expect(tabs.map(tab => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false", "false"]);
  expect(within(dialog).getByRole("status")).toHaveTextContent("Novo rascunho");
  fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Lia" } });
  expect(within(dialog).getByRole("status")).toHaveTextContent("Rascunho local");
  fireEvent.change(within(dialog).getByLabelText("Apelido (opcional)"), { target: { value: "Li" } });
  fireEvent.change(within(dialog).getByLabelText("Função narrativa"), { target: { value: "Exploradora" } });
  expect(within(dialog).getByText("“Li”")).toBeVisible();
  expect(within(dialog.querySelector("aside")!).getByText("Exploradora")).toBeVisible();
  const preview = within(dialog).getByText("Prévia do personagem").closest("details")!;
  expect(preview).not.toHaveAttribute("open");
  fireEvent.click(within(preview).getByText("Prévia do personagem"));
  expect(preview).toHaveAttribute("open");
  expect(within(preview).getByText("Exploradora")).toBeVisible();
  tabs[0].focus(); fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
  expect(tabs[1]).toHaveFocus();
  expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  fireEvent.change(within(dialog).getByLabelText("Objetivo"), { target: { value: "Encontrar" } });
  expect(within(dialog.querySelector("aside")!).getByText("Encontrar")).toBeVisible();
  expect(within(preview).getByText("Encontrar")).toBeVisible();
  fireEvent.click(tabs[2]);
  fireEvent.change(within(dialog).getByLabelText("Biografia"), { target: { value: "Viajante" } });
  fireEvent.click(tabs[3]);
  fireEvent.change(within(dialog).getByRole("textbox", { name: "Notas" }), { target: { value: "Lembrete" } });
  expect(within(dialog).getAllByRole("button", { name: "Criar personagem" }).at(-1)!).toBeVisible();
  fireEvent.click(tabs[0]);
  expect(within(dialog).getByLabelText("Nome")).toHaveValue("Lia");
  vi.mocked(api.createCharacter).mockResolvedValue({ ...character, id: "new" });
  fireEvent.click(within(dialog).getAllByRole("button", { name: "Criar personagem" }).at(-1)!);
  await waitFor(() => expect(api.createCharacter).toHaveBeenCalledWith("book", expect.objectContaining({ name: "Lia", goal: "Encontrar", biography: "Viajante", notes: "Lembrete" })));
});
