import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { LocationForm } from "@/features/locations/components/location-form";
import { ItemForm } from "@/features/items/components/item-form";
import type { CharacterResponse } from "@/features/characters/types";

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

it.each(["location", "item"] as const)("focuses the %s name on every invalid submission", kind => {
  const props = { creationModal: true, bookId: "book", draftScope: "scope", isPending: false, errorMessage: null, successMessage: null, onCancelEdit: vi.fn(), onSubmit: vi.fn() };
  render(kind === "location" ? <LocationForm {...props} location={null} /> : <ItemForm {...props} item={null} characters={[]} charactersPending={false} />);
  const dialog = screen.getByRole("dialog");
  const button = within(dialog).getByRole("button", { name: kind === "location" ? "Criar localização" : "Criar item" });
  for (let attempt = 0; attempt < 2; attempt++) {
    button.focus();
    fireEvent.click(button);
    expect(within(dialog).getByLabelText("Nome")).toHaveFocus();
  }
});

it("creates a location with all fields across tabs and protects the draft on exit", () => {
  const submit = vi.fn(); const cancel = vi.fn();
  render(<LocationForm creationModal bookId="book" draftScope="scope" location={null} isPending={false} errorMessage={null} successMessage={null} onCancelEdit={cancel} onSubmit={submit} />);
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("tab", { name: "Notas" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Criar localização" }));
  expect(within(dialog).getByRole("tab", { name: "Identidade" })).toHaveAttribute("aria-selected", "true");
  expect(within(dialog).getByLabelText("Nome")).toHaveFocus();
  fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: " Casa " } });
  fireEvent.change(within(dialog).getByLabelText("Tipo"), { target: { value: "Abrigo" } });
  fireEvent.click(within(dialog).getByRole("tab", { name: "Narrativa" }));
  fireEvent.change(within(dialog).getByLabelText("Descrição"), { target: { value: "Descrição sintética" } });
  fireEvent.change(within(dialog).getByLabelText("Contexto histórico"), { target: { value: "História sintética" } });
  fireEvent.change(within(dialog).getByLabelText("Importância narrativa"), { target: { value: "Importância sintética" } });
  fireEvent.click(within(dialog).getByRole("tab", { name: "Notas" }));
  fireEvent.change(within(dialog).getByRole("textbox", { name: "Notas" }), { target: { value: "Notas sintéticas" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Criar localização" }));
  expect(submit).toHaveBeenCalledWith({ name: "Casa", type: "Abrigo", description: "Descrição sintética", historyContext: "História sintética", narrativeImportance: "Importância sintética", notes: "Notas sintéticas" }, expect.any(Function));
  fireEvent(dialog, new Event("cancel", { cancelable: true }));
  expect(within(dialog).getByRole("alertdialog")).toBeVisible();
  expect(cancel).not.toHaveBeenCalled();
});

it("creates an item with its selected character and complete narrative", () => {
  const submit = vi.fn();
  const characters = [{ id: "owner", name: "Pessoa sintética" }] as CharacterResponse[];
  render(<ItemForm creationModal bookId="book" draftScope="scope" item={null} characters={characters} charactersPending={false} isPending={false} errorMessage={null} successMessage={null} onCancelEdit={vi.fn()} onSubmit={submit} />);
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Chave" } });
  fireEvent.change(within(dialog).getByLabelText("Tipo"), { target: { value: "Objeto" } });
  fireEvent.change(within(dialog).getByLabelText("Dono atual"), { target: { value: "owner" } });
  fireEvent.keyDown(within(dialog).getByRole("tab", { name: "Identidade" }), { key: "ArrowRight" });
  expect(within(dialog).getByRole("tab", { name: "Narrativa" })).toHaveFocus();
  fireEvent.change(within(dialog).getByLabelText("Descrição"), { target: { value: "Descrição" } });
  fireEvent.change(within(dialog).getByLabelText("Origem"), { target: { value: "Origem" } });
  fireEvent.change(within(dialog).getByLabelText("Importância narrativa"), { target: { value: "Importância" } });
  fireEvent.click(within(dialog).getByRole("tab", { name: "Notas" }));
  fireEvent.change(within(dialog).getByRole("textbox", { name: "Notas" }), { target: { value: "Notas" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Criar item" }));
  expect(submit).toHaveBeenCalledWith({ name: "Chave", type: "Objeto", currentOwnerCharacterId: "owner", description: "Descrição", origin: "Origem", narrativeImportance: "Importância", notes: "Notas" }, expect.any(Function));
});

it.each(["location", "item"] as const)("retains the %s draft when the server rejects creation", kind => {
  const submit = vi.fn();
  const props = { creationModal: true, bookId: "book", draftScope: "scope", isPending: false, successMessage: null, onCancelEdit: vi.fn(), onSubmit: submit };
  const form = (errorMessage: string | null) => kind === "location"
    ? <LocationForm {...props} location={null} errorMessage={errorMessage} />
    : <ItemForm {...props} item={null} characters={[]} charactersPending={false} errorMessage={errorMessage} />;
  const view = render(form(null));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Nome"), { target: { value: "Rascunho sintético" } });
  fireEvent.click(within(dialog).getByRole("button", { name: kind === "location" ? "Criar localização" : "Criar item" }));
  expect(submit).toHaveBeenCalledOnce();
  view.rerender(form("Falha sintética de rede"));
  expect(within(dialog).getByText("Falha sintética de rede")).toBeVisible();
  expect(within(dialog).getByLabelText("Nome")).toHaveValue("Rascunho sintético");
  expect(within(dialog).getAllByRole("status").some(status => /erro ao salvar/i.test(status.textContent ?? ""))).toBe(true);
});
