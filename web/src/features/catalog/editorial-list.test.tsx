import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { EditorialList } from "./editorial-list";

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
