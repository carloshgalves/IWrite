import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OfflineReader } from "./offline-reader";
import { adoptOfflineScope, beginOfflineValidation, invalidateOfflineWorkingSet, saveOfflineScene } from "./working-set";

const start = Date.parse("2026-10-27T12:00:00Z");
const grant = {
  scope: "synthetic-scope", sceneId: "scene", bookId: "book", title: "Synthetic title",
  contentText: "SYNTHETIC PRIVATE MANUSCRIPT", contentRevision: 1,
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + 86400_000).toISOString(),
};
beforeEach(() => {
  localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(start);
  adoptOfflineScope(grant.scope); saveOfflineScene(grant, beginOfflineValidation(grant.scope));
});
afterEach(() => vi.useRealTimers());
function open() {
  render(<OfflineReader />);
  fireEvent.click(screen.getByRole("button", { name: /Synthetic title/ }));
  expect(screen.getByText(grant.contentText)).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
}
test("the displayed scene and its title disappear exactly at 24 hours without another read", () => {
  open();
  act(() => { vi.advanceTimersByTime(86400_000 - 1); });
  expect(screen.getByText(grant.contentText)).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(1); });
  expect(screen.queryByText(grant.contentText)).not.toBeInTheDocument();
  expect(screen.queryByText(grant.title)).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Autorização offline expirada");
});
test("resuming after suspension checks the deadline even if no timer fired", () => {
  open();
  vi.setSystemTime(start + 86400_001);
  fireEvent(document, new Event("visibilitychange"));
  expect(screen.queryByText(grant.contentText)).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Reconecte");
});
test("recognized invalidation removes already displayed content", () => {
  open();
  act(() => invalidateOfflineWorkingSet());
  expect(screen.queryByText(grant.contentText)).not.toBeInTheDocument();
});
test("an open reader cannot follow another tab into a different account's working set", () => {
  open();
  act(() => {
    adoptOfflineScope("another-account-workspace");
    saveOfflineScene({ ...grant, scope: "another-account-workspace", contentText: "OTHER ACCOUNT CANARY" },
      beginOfflineValidation("another-account-workspace"));
    window.dispatchEvent(new StorageEvent("storage"));
  });
  expect(screen.queryByText(grant.contentText)).not.toBeInTheDocument();
  expect(screen.queryByText("OTHER ACCOUNT CANARY")).not.toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});
