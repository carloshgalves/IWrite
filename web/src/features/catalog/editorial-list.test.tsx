import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { EditorialList } from "./editorial-list";

it.each(["itens", "localizações"])("searches %s ignoring accents and case while preserving numbers", label => {
  render(<EditorialList label={label} entries={[
    { id: "1", name: "São Paulo 10", type: null, description: null, narrativeImportance: null },
    { id: "2", name: "São Paulo 20", type: null, description: null, narrativeImportance: null },
    { id: "3", name: "Outra ficha", type: null, description: null, narrativeImportance: null },
  ]} selectedId={null} deletingId={null} scrollKey={null} onSelect={vi.fn()} onDelete={vi.fn()} />);
  const search = screen.getByRole("searchbox", { name: `Buscar ${label}` });
  fireEvent.change(search, { target: { value: "SAO PAULO 10" } });
  expect(screen.getByRole("button", { name: "Selecionar São Paulo 10" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Selecionar São Paulo 20" })).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: "são paulo 20" } });
  expect(screen.getByRole("button", { name: "Selecionar São Paulo 20" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Selecionar São Paulo 10" })).not.toBeInTheDocument();
});

it.each(["itens", "localizações"])("shows the matching description in the %s catalog", label => {
  render(<EditorialList label={label} entries={[{ id: "1", name: "Ficha", type: null, description: "Descrição sintética", narrativeImportance: null }]} selectedId={null} deletingId={null} scrollKey={null} onSelect={vi.fn()} onDelete={vi.fn()} />);
  fireEvent.change(screen.getByRole("searchbox", { name: `Buscar ${label}` }), { target: { value: "sintética" } });
  expect(within(screen.getByRole("listitem")).getByText("Descrição sintética")).toBeVisible();
});

it.each(["itens", "localizações"])("exposes labeled previews and context for %s selection", label => {
  render(<EditorialList label={label} entries={[{ id: "1", name: "Ficha", type: "Tipo sintético", description: "Descrição sintética", narrativeImportance: "Importância sintética" }]} selectedId={null} deletingId={null} scrollKey={null} contextual={() => "Dono sintético"} onSelect={vi.fn()} onDelete={vi.fn()} />);
  const select = screen.getByRole("button", { name: "Selecionar Ficha" });
  expect(select).toHaveAccessibleDescription("Tipo sintético · Dono sintético Importância: Importância sintética Descrição: Descrição sintética");
  expect(within(select).getByText("Importância:")).toBeVisible();
  expect(within(select).getByText("Descrição:")).toBeVisible();
});

it("keeps deletion behind an action menu and restores focus on Escape", () => {
  const remove = vi.fn(); const select = vi.fn();
  render(<EditorialList label="itens" entries={[{ id: "1", name: "Ficha", type: null, description: null, narrativeImportance: null }]} selectedId={null} deletingId={null} scrollKey={null} onSelect={select} onDelete={remove} />);
  fireEvent.click(screen.getByRole("button", { name: "Selecionar Ficha" }));
  expect(select).toHaveBeenCalledOnce(); expect(remove).not.toHaveBeenCalled();
  const trigger = screen.getByRole("button", { name: "Ações de Ficha" });
  fireEvent.click(trigger); expect(trigger).toHaveAttribute("aria-expanded", "true");
  screen.getByRole("button", { name: "Excluir Ficha" }).focus();
  fireEvent.keyDown(screen.getByRole("button", { name: "Excluir Ficha" }), { key: "Escape" });
  expect(trigger).toHaveFocus(); expect(trigger).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(trigger); fireEvent.click(screen.getByRole("button", { name: "Excluir Ficha" }));
  expect(remove).toHaveBeenCalledOnce();
});
