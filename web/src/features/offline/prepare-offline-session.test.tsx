import { offlineRuntime } from "@/test/offline-runtime";
import { webcrypto } from "node:crypto";
import { useEffect } from "react";
import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { QueryProvider } from "@/components/providers/query-provider";
import { SessionGuard } from "@/features/auth/components/session-guard";
import { LoginForm } from "@/features/auth/components/login-form";
import { SESSION_QUERY_KEY, useSession } from "@/features/auth/session";
import { listDrafts, writeDraft } from "@/features/scenes/drafts/draft-store";
import { ApiError } from "@/lib/api/client";
import { PrepareOfflineScene } from "./prepare-offline-scene";
import { beginOfflineValidation, openOfflineScene, saveOfflineScene } from "./working-set";

const api = vi.hoisted(() => ({ apiRequest: vi.fn(), installOfflineShell: vi.fn() }));
const auth = vi.hoisted(() => ({ fetchSession: vi.fn(), login: vi.fn(), logout: vi.fn() }));
const navigation = vi.hoisted(() => ({ pathname: "/library", replace: vi.fn() }));
vi.mock("@/lib/api/client", async original => ({ ...await original<object>(), apiRequest: api.apiRequest }));
vi.mock("./install-shell", () => ({ installOfflineShell: api.installOfflineShell }));
vi.mock("@/features/auth/api/auth-api", () => auth);
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: navigation.replace }),
}));

const start = Date.parse("2026-10-28T12:00:00Z"), password = "synthetic offline passphrase";
const sessionA = { draftScope: "scope-a", user: { displayName: "Owner A", email: "a@example.test" },
  activeWorkspace: { name: "Workspace A", role: "OWNER" } };
const sessionB = { ...sessionA, draftScope: "scope-b", user: { displayName: "Owner B", email: "b@example.test" } };
const grant = { scope: sessionA.draftScope, sceneId: "scene", bookId: "book", title: "SYNTHETIC SCENE A",
  contentText: "SYNTHETIC CONTENT A", contentRevision: 2, capabilities: ["READ_MANUSCRIPT"],
  validatedAt: new Date(start).toISOString(), expiresAt: new Date(start + 259200000).toISOString() };

beforeEach(() => {
  offlineRuntime();
  vi.stubGlobal("crypto", webcrypto);
  vi.clearAllMocks();
  vi.spyOn(Date, "now").mockReturnValue(start);
  vi.spyOn(performance, "now").mockReturnValue(0);
  localStorage.clear();
  navigation.pathname = "/library";
  auth.fetchSession.mockResolvedValue(sessionA);
  api.installOfflineShell.mockResolvedValue(undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function ClientProbe({ onClient }: { onClient: (client: QueryClient) => void }) {
  const client = useQueryClient();
  useEffect(() => { onClient(client); }, [client, onClient]);
  return null;
}
function Scene() {
  const { data: session } = useSession();
  const { data } = useQuery<typeof grant>({ queryKey: ["scene", "scene"], queryFn: skipToken });
  return <>
    {data ? <h1>{data.title}</h1> : null}
    <PrepareOfflineScene sceneId="scene" bookId="book" scope={session?.draftScope} />
  </>;
}
async function renderScene() {
  let client!: QueryClient;
  const tree = () => <QueryProvider>
    <ClientProbe onClient={value => { client = value; }} />
    <SessionGuard>{navigation.pathname === "/login" ? <LoginForm /> : <Scene />}</SessionGuard>
  </QueryProvider>;
  const view = render(tree());
  await screen.findByRole("button", { name: "Preparar cena para consulta offline" });
  act(() => { client.setQueryData(["scene", "scene"], grant); });
  await screen.findByRole("heading", { name: grant.title });
  return { client, navigate: () => view.rerender(tree()) };
}
function submitPreparation() {
  fireEvent.change(screen.getByLabelText(/Senha local/), { target: { value: password } });
  fireEvent.submit(screen.getByRole("button", { name: "Preparar cena para consulta offline" }).closest("form")!);
}
function draftFor(scope = sessionA.draftScope) {
  const draft = { id: `draft-${scope}`, scope, bookId: "book", sceneId: "scene", baseRevision: 2,
    contentJson: "{}", contentText: "SYNTHETIC PENDING CONTENT", updatedAt: start, pending: null };
  expect(writeDraft(draft)).toBe(true);
  return draft;
}

test.each(["preparation", "query"])("current 401 from %s ends the session, hides the scene and clears prior caches but keeps the owner's draft", async source => {
  const { client } = await renderScene();
  const draft = draftFor();
  expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), password)).toBe(true);
  expect((await openOfflineScene(password)).scene).toEqual(grant);
  client.setQueryData(["other-private-projection"], "SYNTHETIC PRIVATE CACHE");
  const error = new ApiError("Synthetic revoked session", 401);
  if (source === "preparation") {
    api.apiRequest.mockRejectedValueOnce(error);
    submitPreparation();
    await waitFor(() => expect(api.apiRequest).toHaveBeenCalledWith("/api/scenes/scene/offline"));
  } else {
    await act(async () => {
      await client.fetchQuery({ queryKey: ["observed-denial"], queryFn: () => Promise.reject(error), retry: false }).catch(() => undefined);
    });
  }
  await waitFor(() => expect(client.getQueryData(SESSION_QUERY_KEY)).toBeNull());
  expect(client.getQueryData(["scene", "scene"])).toBeUndefined();
  expect(client.getQueryData(["other-private-projection"])).toBeUndefined();
  expect(screen.queryByRole("heading", { name: grant.title })).not.toBeInTheDocument();
  expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired");
  expect(listDrafts(grant.scope, "book", "scene")).toEqual([draft]);
  expect((await openOfflineScene(password)).scene).toBeNull();
  expect(localStorage.getItem("iwrite.offline.v2")).toBeNull();
});

test.each([401, 403, 404])("late preparation %s from A preserves the authenticated session, drafts and authorized ciphertext of B", async status => {
  const { client, navigate } = await renderScene();
  const draftA = draftFor();
  expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), password)).toBe(true);
  let rejectOld!: (error: ApiError) => void;
  api.apiRequest.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject; }));
  submitPreparation();
  await waitFor(() => expect(rejectOld).toBeDefined());

  // Use the real login/session adoption path: it advances the same generation the provider stamps.
  navigation.pathname = "/login";
  navigate();
  auth.login.mockResolvedValueOnce(sessionB);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: sessionB.user.email } });
  fireEvent.change(screen.getByLabelText("Senha", { exact: true }), { target: { value: "synthetic-login-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
  await waitFor(() => expect(client.getQueryData(SESSION_QUERY_KEY)).toEqual(sessionB));
  await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/library"));
  navigation.pathname = "/library";
  navigate();
  await screen.findByRole("button", { name: "Preparar cena para consulta offline" });
  expect(listDrafts(draftA.scope, "book", "scene")).toEqual([]);
  expect((await openOfflineScene(password)).scene).toBeNull();

  const grantB = { ...grant, scope: sessionB.draftScope, title: "SYNTHETIC SCENE B", contentText: "SYNTHETIC CONTENT B" };
  act(() => { client.setQueryData(["scene", "scene"], grantB); });
  const draftB = draftFor(sessionB.draftScope);
  api.apiRequest.mockResolvedValueOnce(grantB);
  submitPreparation();
  expect(await screen.findByRole("status")).toHaveTextContent("72 horas");
  expect((await openOfflineScene(password)).scene).toEqual(grantB);
  const ciphertext = localStorage.getItem("iwrite.offline.v2");
  expect(ciphertext).not.toBeNull();
  expect(ciphertext).not.toContain(grantB.contentText);
  expect(ciphertext).not.toContain(password);

  await act(async () => { rejectOld(new ApiError("Synthetic outgoing identity denial", status)); });

  expect(client.getQueryData(SESSION_QUERY_KEY)).toEqual(sessionB);
  expect(client.getQueryData(["scene", "scene"])).toEqual(grantB);
  expect(screen.getByRole("heading", { name: grantB.title })).toBeVisible();
  expect(listDrafts(draftB.scope, "book", "scene")).toEqual([draftB]);
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
  expect((await openOfflineScene(password)).scene).toEqual(grantB);
  expect(navigation.replace).not.toHaveBeenCalledWith("/login?reason=expired");
});

test.each([403, 404])("current preparation %s revokes the offline copy while preserving the session and independent drafts", async status => {
  const { client } = await renderScene();
  const draft = draftFor();
  expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), password)).toBe(true);
  api.apiRequest.mockRejectedValueOnce(new ApiError("Synthetic resource denial", status));
  submitPreparation();
  expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível validar");
  expect((await openOfflineScene(password)).scene).toBeNull();
  expect(localStorage.getItem("iwrite.offline.v2")).toBeNull();
  expect(client.getQueryData(SESSION_QUERY_KEY)).toEqual(sessionA);
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([draft]);
  expect(navigation.replace).not.toHaveBeenCalled();
});

test("a preparation network failure preserves drafts and the original offline lease", async () => {
  const { client } = await renderScene();
  const draft = draftFor();
  expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), password)).toBe(true);
  const ciphertext = localStorage.getItem("iwrite.offline.v2");
  api.apiRequest.mockRejectedValueOnce(new TypeError("Synthetic network failure"));
  submitPreparation();
  expect(await screen.findByRole("status")).toHaveTextContent("Não foi possível validar");
  expect(client.getQueryData(SESSION_QUERY_KEY)).toEqual(sessionA);
  expect(client.getQueryData(["scene", "scene"])).toEqual(grant);
  expect(screen.getByRole("heading", { name: grant.title })).toBeVisible();
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([draft]);
  expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
  expect((await openOfflineScene(password)).scene).toEqual(grant);
  vi.spyOn(Date, "now").mockReturnValue(start + 259200000);
  expect((await openOfflineScene(password)).scene).toBeNull();
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([draft]);
});

test("Owner 200 prepares the authorized scene without clearing the session or drafts", async () => {
  const { client } = await renderScene();
  const draft = draftFor();
  api.apiRequest.mockResolvedValueOnce(grant);
  submitPreparation();
  expect(await screen.findByRole("status")).toHaveTextContent("72 horas");
  expect((await openOfflineScene(password)).scene).toEqual(grant);
  expect(client.getQueryData(SESSION_QUERY_KEY)).toEqual(sessionA);
  expect(listDrafts(draft.scope, "book", "scene")).toEqual([draft]);
  expect(screen.getByLabelText(/Senha local/)).toHaveValue("");
  expect(JSON.stringify(localStorage)).not.toContain(grant.contentText);
  expect(JSON.stringify(localStorage)).not.toContain(password);
  // The password stays in the submit closure, outside TanStack's retained mutation variables/data.
  expect(JSON.stringify(client.getMutationCache().getAll().map(mutation => mutation.state))).not.toContain(password);
});
