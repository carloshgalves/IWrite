import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DraftChoices } from "./draft-choices";
import type { CatalogDraft } from "./catalog-drafts";

it("starts collapsed and only discards the confirmed copy", () => {
  const drafts = Array.from({ length: 10 }, (_, i) => ({ id: String(i), fields: { name: `Cópia ${i}` }, updatedAt: "2026-01-01T00:00:00Z" })) as CatalogDraft[];
  const discard = vi.fn(); const recover = vi.fn();
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<DraftChoices disabled={false} drafts={drafts} onDiscard={discard} onRecover={recover} />);
  expect(screen.getByText("Cópias locais (10) · Gerenciar").closest("details")).not.toHaveAttribute("open");
  fireEvent.click(screen.getByText("Cópias locais (10) · Gerenciar"));
  fireEvent.click(screen.getAllByRole("button", { name: "Recuperar cópia" })[1]); expect(recover).toHaveBeenCalledWith(drafts[1]);
  fireEvent.click(screen.getAllByRole("button", { name: "Descartar cópia" })[2]); expect(discard).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: "Descartar cópia" })[2]); expect(discard).toHaveBeenCalledWith(drafts[2]);
  vi.restoreAllMocks();
});
