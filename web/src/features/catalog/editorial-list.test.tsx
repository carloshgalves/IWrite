import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { EditorialList } from "./editorial-list";

it.each(["itens", "localizações"])("shows the matching description in the %s catalog", label => {
  render(<EditorialList label={label} entries={[{ id: "1", name: "Ficha", type: null, description: "Descrição sintética", narrativeImportance: null }]} selectedId={null} deletingId={null} scrollKey={null} onSelect={vi.fn()} onDelete={vi.fn()} />);
  fireEvent.change(screen.getByRole("searchbox", { name: `Buscar ${label}` }), { target: { value: "sintética" } });
  expect(within(screen.getByRole("listitem")).getByText("Descrição sintética")).toBeVisible();
});
