import { offlineRuntime } from "@/test/offline-runtime";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { QueryProvider } from "@/components/providers/query-provider";
import { CharactersPanel } from "@/features/characters/components/characters-panel";
import { SessionGuard } from "@/features/auth/components/session-guard";
import { adoptDraftScope, listDrafts, writeDraft, type LocalDraft } from "@/features/scenes/drafts/draft-store";
import { adoptOfflineScope, beginOfflineValidation, saveOfflineScene, openOfflineScene } from "@/features/offline/working-set";
import { webcrypto } from "node:crypto";
import { announceSessionChanged } from "@/features/auth/session-sync";
import { ApiError } from "@/lib/api/client";
import { UnboundSessionResponseError } from "@/features/auth/session-validation";

const SYNC_KEY = "iwrite-session-sync";

/** What a real other tab's storage-fallback announcement looks like on the wire: `<its
 *  TAB_ID>:<nonce>`. `tabId` stands in for a foreign tab's id — this test process never has two of
 *  those for real, so the emitter identity is just a fixed label distinct from anything this tab's
 *  own announceSessionChanged() could produce. */
function dispatchForeignStorageAnnouncement(tabId: string, nonce: string) {
  const value = `${tabId}:${nonce}`;
  act(() => {
    window.localStorage.setItem(SYNC_KEY, value);
    window.dispatchEvent(new StorageEvent("storage", { key: SYNC_KEY, newValue: value }));
  });
}

/**
 * Stands in for a genuinely separate tab's announceSessionChanged(): same channel/storage key, but
 * a token unrelated to this test process's own. Calling the real announceSessionChanged() here
 * would not do, precisely because it shares this module's TAB_ID with the tab under test — the
 * self-filtering that correctly stops a tab from reacting to its own login/logout would swallow it.
 */
function simulateOtherTabAnnouncement() {
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(SYNC_KEY);
    channel.postMessage("outra-aba");
    channel.close();
  } else {
    window.localStorage.setItem(SYNC_KEY, "outra-aba");
  }
}

/**
 * Covers thread #139-review-3's finding: cookies and the HttpSession are shared across same-origin
 * tabs, but each tab keeps its own QueryClient — so a login or logout in one tab left every other
 * tab showing the previous identity's cache until it happened to refetch something and hit a 401.
 * These tests drive a single rendered tab (the one under test) and simulate "another tab" the way
 * a real one would be observed from here: an opaque announceSessionChanged() broadcast (or, for the
 * fallback test, the `storage` event it degrades to) plus whatever /api/auth/me now answers -
 * exactly what a receiving tab has to work with. web/e2e/cross-tab-session-sync.e2e.ts drives two
 * real pages end to end for the same scenario.
 */

const authApi = vi.hoisted(() => ({ login: vi.fn(), fetchSession: vi.fn(), logout: vi.fn() }));
const booksApi = vi.hoisted(() => ({ fetchBooks: vi.fn() }));
const authorityApi = vi.hoisted(() => ({ fetchBook: vi.fn() }));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), pathname: "/library" }));

vi.mock("@/features/auth/api/auth-api", () => authApi);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace }),
  usePathname: () => navigation.pathname,
}));

const catalogHooks = vi.hoisted(() => ({
  useCharacters: vi.fn(() => ({ data: [], isLoading: false, isError: false, isFetching: false })),
  useCreateCharacter: vi.fn(() => ({ mutate: vi.fn(), reset: vi.fn(), error: null, isPending: false })),
  useUpdateCharacter: vi.fn(() => ({ mutate: vi.fn(), reset: vi.fn(), error: null, isPending: false })),
  useDeleteCharacter: vi.fn(() => ({ mutate: vi.fn(), reset: vi.fn(), error: null, isPending: false })),
}));
vi.mock("@/features/characters/api/characters-hooks", () => catalogHooks);

const sessionA = {
  draftScope: "synthetic-scope-a",
  user: { displayName: "Autor A", email: "autor-a@iwrite.local" },
  activeWorkspace: { name: "Espaço do Autor A", role: "OWNER" },
};
const sessionB = {
  draftScope: "synthetic-scope-b",
  user: { displayName: "Autor B", email: "autor-b@iwrite.local" },
  activeWorkspace: { name: "Espaço do Autor B", role: "OWNER" },
};

/** Stands in for the library screen: one query, keyed exactly like the real one, scoped server-side. */
function Library() {
  const { data } = useQuery<string[]>({ queryKey: ["books"], queryFn: () => booksApi.fetchBooks() });
  return <ul>{(data ?? []).map((title) => <li key={title}>{title}</li>)}</ul>;
}

function BookAuthority({ onUnmount }: { onUnmount: () => void }) {
  const { data } = useQuery({ queryKey: ["books", "book-1"], queryFn: () => authorityApi.fetchBook(), retry: false });
  useEffect(() => onUnmount, [onUnmount]);
  return <p>{data?.capabilities?.includes("READ_MANUSCRIPT") ? "Conteúdo sintético autorizado" : "Acesso indisponível"}</p>;
}

/** A write in flight when reconciliation lands - e.g. saving a scene - resolved by the test whenever
 *  it chooses, so the race ("does its result repopulate the cache after the swap?") is observable. */
function DelayedMutation({ resolveRef }: { resolveRef: { current: (() => void) | null } }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      new Promise<void>((resolve) => {
        resolveRef.current = resolve;
      }),
    onSuccess: () => {
      queryClient.setQueryData(["books"], ["Rascunho não salvo do Autor A"]);
    },
  });
  useEffect(() => {
    mutation.mutate();
    // Fired once, right as this tab renders - before any reconciliation has a chance to run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function App({ extra }: { extra?: React.ReactNode }) {
  return (
    <SessionGuard>
      {navigation.pathname === "/login" ? <p>Formulário de login</p> : <Library />}
      {extra}
    </SessionGuard>
  );
}

function ClientProbe({ onClient }: { onClient: (client: QueryClient) => void }) {
  const client = useQueryClient();
  useEffect(() => {
    onClient(client);
  }, [client, onClient]);
  return null;
}

function renderTab(extra?: React.ReactNode) {
  let client!: QueryClient;
  const utils = render(
    <QueryProvider>
      <ClientProbe onClient={(c) => (client = c)} />
      <App extra={extra} />
    </QueryProvider>,
  );
  return { ...utils, getClient: () => client };
}

describe("sincronização de sessão entre abas", () => {
  let originalBroadcastChannel: typeof BroadcastChannel | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom does not implement the native dialog methods used by CharactersPanel.
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    window.localStorage.clear();
    navigation.pathname = "/library";
    authApi.fetchSession.mockResolvedValue(sessionA);
    booksApi.fetchBooks.mockResolvedValue(["Livro do Autor A"]);
    authorityApi.fetchBook.mockResolvedValue({ id: "book-1", role: "AUTHOR", capabilities: ["READ_MANUSCRIPT"] });
    originalBroadcastChannel = window.BroadcastChannel;
  });

  afterEach(() => {
    if (originalBroadcastChannel) {
      vi.stubGlobal("BroadcastChannel", originalBroadcastChannel);
    }
  });

  test("focus keeps the mounted form while hiding it until session and access are revalidated", async () => {
    let mounts = 0;
    let unmounts = 0;
    let releaseSession!: (value: typeof sessionA) => void;
    function Form() {
      useEffect(() => {
        mounts += 1;
        return () => { unmounts += 1; };
      }, []);
      return <input aria-label="Rascunho" defaultValue="texto sintético" />;
    }

    renderTab(<Form />);
    const form = await screen.findByLabelText("Rascunho");
    fireEvent.change(form, { target: { value: "edição sintética" } });
    authApi.fetchSession.mockImplementationOnce(() => new Promise((resolve) => { releaseSession = resolve; }));
    fireEvent.focus(window);
    await waitFor(() => expect(authApi.fetchSession).toHaveBeenCalledTimes(2));
    expect(form).not.toBeVisible();
    expect(unmounts).toBe(0);
    await act(async () => { releaseSession(sessionA); });
    await waitFor(() => expect(form).toBeVisible());
    expect(form).toHaveValue("edição sintética");
    expect(mounts).toBe(1);
    expect(unmounts).toBe(0);
  });

  test("same session retains cached data until active access has been revalidated", async () => {
    const { getClient } = renderTab();
    const book = await screen.findByText("Livro do Autor A");
    let finishSession!: (value: typeof sessionA) => void;
    let finishBooks!: (value: string[]) => void;
    authApi.fetchSession.mockImplementationOnce(() => new Promise(resolve => { finishSession = resolve; }));
    booksApi.fetchBooks.mockImplementationOnce(() => new Promise(resolve => { finishBooks = resolve; }));
    fireEvent.focus(window);
    await waitFor(() => expect(authApi.fetchSession).toHaveBeenCalledTimes(2));
    expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor A"]);
    expect(book).not.toBeVisible();
    await act(async () => { finishSession(sessionA); });
    await waitFor(() => expect(booksApi.fetchBooks).toHaveBeenCalledTimes(2));
    expect(book).not.toBeVisible();
    await act(async () => { finishBooks(["Livro do Autor A"]); });
    await waitFor(() => expect(book).toBeVisible());
    expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor A"]);
  });

  test("blur shields the protected tree synchronously before the tab can return", async () => {
    renderTab();
    const book = await screen.findByText("Livro do Autor A");
    act(() => {
      window.dispatchEvent(new Event("blur"));
      expect(document.documentElement).toHaveClass("session-shield");
      expect(book.closest("[data-session-protected]")).toHaveAttribute("inert");
      expect(book.closest("[data-session-protected]")).toHaveAttribute("aria-hidden", "true");
      // Already mounted outside the shielded tree, so CSS can paint it in this same step.
      const veil = document.querySelector("[data-session-veil]");
      expect(veil?.closest("[data-session-protected]")).toBeNull();
      expect(veil).toHaveTextContent("Página protegida enquanto a sessão é confirmada.");
      expect(veil).not.toHaveTextContent("Autor A");
    });
    fireEvent.focus(window);
    await waitFor(() => expect(book).toBeVisible());
    expect(document.documentElement).not.toHaveClass("session-shield");
  });

  test("an old 401 during the mutation barrier cannot erase the new account's drafts", async () => {
    const { getClient } = renderTab();
    await screen.findByText("Livro do Autor A");
    let rejectOld!: (error: Error) => void;
    const old = getClient().getMutationCache().build(getClient(), {
      mutationFn: () => new Promise<void>((_resolve, reject) => { rejectOld = reject; }),
    });
    const pending = old.execute(undefined).catch(() => undefined);
    await waitFor(() => expect(rejectOld).toBeDefined());
    authApi.fetchSession.mockResolvedValue(sessionB);
    booksApi.fetchBooks.mockResolvedValue(["Livro do Autor B"]);
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.getByText("Livro do Autor A")).not.toBeVisible());
    adoptDraftScope(sessionB.draftScope);
    const draft: LocalDraft = { id: "synthetic-b", scope: sessionB.draftScope, bookId: "b", sceneId: "s",
      contentJson: "{}", contentText: "synthetic", baseRevision: 1, updatedAt: Date.now(), pending: null };
    writeDraft(draft);
    await act(async () => { rejectOld(new ApiError("expired", 401)); await pending; });
    await screen.findByText("Livro do Autor B");
    expect(listDrafts(sessionB.draftScope, "b", "s")).toEqual([draft]);
  });

  test("permission changes discard the old mounted state even when the session is unchanged", async () => {
    const onUnmount = vi.fn();
    renderTab(<BookAuthority onUnmount={onUnmount} />);
    const oldContent = await screen.findByText("Conteúdo sintético autorizado");
    authorityApi.fetchBook.mockResolvedValue({ id: "book-1", role: "READER", capabilities: [] });
    fireEvent.focus(window);
    await screen.findByText("Acesso indisponível");
    expect(oldContent.isConnected).toBe(false);
    expect(onUnmount).toHaveBeenCalledTimes(1);
  });

  test("failed authorization stays blocked through retry until the book is confirmed", async () => {
    renderTab(<BookAuthority onUnmount={() => undefined} />);
    await screen.findByText("Conteúdo sintético autorizado");
    let rejectRetry!: (error: Error) => void;
    authorityApi.fetchBook.mockRejectedValueOnce(new Error("synthetic authorization failure"))
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectRetry = reject; }));
    fireEvent.focus(window);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(authorityApi.fetchBook).toHaveBeenCalledTimes(3));
    expect(screen.queryByText("Conteúdo sintético autorizado")).not.toBeInTheDocument();
    await act(async () => { rejectRetry(new Error("synthetic authorization failure")); });
    await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByText("Conteúdo sintético autorizado")).not.toBeInTheDocument();
  });

  test("after leaving a revoked book, retry can validate the library instead", async () => {
    navigation.pathname = "/books/book-1";
    const { rerender } = renderTab(<BookAuthority onUnmount={() => undefined} />);
    await screen.findByText("Conteúdo sintético autorizado");
    authorityApi.fetchBook.mockRejectedValue(new Error("revoked"));
    fireEvent.focus(window);
    await screen.findByRole("button", { name: "Tentar novamente" });
    navigation.pathname = "/library";
    rerender(<QueryProvider><ClientProbe onClient={() => undefined} /><App /></QueryProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await screen.findByText("Livro do Autor A");
    expect(authorityApi.fetchBook).toHaveBeenCalledTimes(2);
  });

  test("leaving a book while its authorization is pending does not trap library retry", async () => {
    navigation.pathname = "/books/book-1";
    const { rerender } = renderTab(<BookAuthority onUnmount={() => undefined} />);
    await screen.findByText("Conteúdo sintético autorizado");
    let rejectBook!: (error: Error) => void;
    authorityApi.fetchBook.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectBook = reject; }));
    fireEvent.focus(window);
    await waitFor(() => expect(authorityApi.fetchBook).toHaveBeenCalledTimes(2));
    navigation.pathname = "/library";
    rerender(<QueryProvider><ClientProbe onClient={() => undefined} /><App /></QueryProvider>);
    await act(async () => { rejectBook(new Error("revoked")); });
    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    await screen.findByText("Livro do Autor A");
    expect(authorityApi.fetchBook).toHaveBeenCalledTimes(2);
  });

  test("an unbound 401 is rechecked and redirects only when the server confirms logout", async () => {
    renderTab(<BookAuthority onUnmount={() => undefined} />);
    await screen.findByText("Conteúdo sintético autorizado");
    authApi.fetchSession.mockResolvedValueOnce(sessionA).mockResolvedValueOnce(null);
    authorityApi.fetchBook.mockRejectedValueOnce(new UnboundSessionResponseError(401, sessionA.draftScope));
    fireEvent.focus(window);
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
    expect(screen.queryByText("Conteúdo sintético autorizado")).not.toBeInTheDocument();
  });

  test("book activated by history during validation is checked before the shield lifts", async () => {
    let switchBook!: (bookId: string) => void;
    function HistorySurface() {
      const [id, setId] = useState("book-1");
      switchBook = setId;
      const query = useQuery({ queryKey: ["books", id], retry: false,
        queryFn: () => id === "book-1" ? authorityApi.fetchBook() : Promise.reject(new ApiError("denied", 403)) });
      return <p>{query.data?.title ?? "Sem livro"}</p>;
    }
    authorityApi.fetchBook.mockResolvedValue({ id: "book-1", title: "Livro autorizado", capabilities: ["READ_MANUSCRIPT"] });
    const { getClient } = renderTab(<HistorySurface />);
    await screen.findByText("Livro autorizado");
    getClient().setQueryData(["books", "book-2"], { id: "book-2", title: "Livro revogado", capabilities: ["READ_MANUSCRIPT"] });
    let finishSession!: (session: typeof sessionA) => void;
    authApi.fetchSession.mockImplementationOnce(() => new Promise(resolve => { finishSession = resolve; }));
    fireEvent.focus(window);
    await waitFor(() => expect(screen.getByText("Livro autorizado")).not.toBeVisible());
    act(() => switchBook("book-2"));
    expect(screen.queryByText("Livro revogado")).not.toBeInTheDocument();
    await act(async () => { finishSession(sessionA); });
    await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByText("Livro revogado")).not.toBeInTheDocument();
  });

  test("account change during book validation discards the old tree before revealing data", async () => {
    let unmounts = 0;
    function LocalState() {
      useEffect(() => () => { unmounts += 1; }, []);
      return <p>Estado sintético da conta A</p>;
    }
    renderTab(<LocalState />);
    const local = await screen.findByText("Estado sintético da conta A");
    let finishBooks!: (books: string[]) => void;
    booksApi.fetchBooks.mockImplementationOnce(() => new Promise(resolve => { finishBooks = resolve; }))
      .mockResolvedValue(["Livro do Autor B"]);
    authApi.fetchSession.mockResolvedValueOnce(sessionA).mockResolvedValue(sessionB);
    fireEvent.focus(window);
    await waitFor(() => expect(booksApi.fetchBooks).toHaveBeenCalledTimes(2));
    expect(local).not.toBeVisible();
    await act(async () => { finishBooks(["Livro do Autor B"]); });
    await screen.findByText("Livro do Autor B");
    expect(unmounts).toBe(1);
    expect(local.isConnected).toBe(false);
  });

  test("backend unreachable on focus preserves ciphertext and deadline while blocking online UI and late preparation", async () => {
    offlineRuntime();
    vi.stubGlobal("crypto", webcrypto);
    const { getClient } = renderTab();
    await screen.findByText("Livro do Autor A");
    adoptOfflineScope(sessionA.draftScope);
    const now = Date.now();
    const grant = { scope: sessionA.draftScope, bookId: "book", sceneId: "scene", title: "SYNTHETIC TITLE",
      contentText: "SYNTHETIC OFFLINE CANARY", contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
      validatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 259200000).toISOString() };
    expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), "synthetic local password")).toBe(true);
    const ciphertext = localStorage.getItem("iwrite.offline.v2");
    const stale = beginOfflineValidation(grant.scope);
    const booksCalls = booksApi.fetchBooks.mock.calls.length;
    authApi.fetchSession.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(navigator.onLine).toBe(true);
    act(() => window.dispatchEvent(new Event("focus")));
    await screen.findByRole("button", { name: "Tentar novamente" });
    expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
    expect((await openOfflineScene("synthetic local password")).scene?.expiresAt).toBe(grant.expiresAt);
    expect(await saveOfflineScene(grant, stale, "synthetic local password")).toBe(false);
    expect(getClient().getQueryData(["books"])).toBeUndefined();
    expect(booksApi.fetchBooks).toHaveBeenCalledTimes(booksCalls);
    expect(screen.queryByText("Livro do Autor A")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  test("a failed authority check preserves the offline lease while blocking the online view", async () => {
    offlineRuntime();
    vi.stubGlobal("crypto", webcrypto);
    renderTab(<BookAuthority onUnmount={() => undefined} />);
    await screen.findByText("Conteúdo sintético autorizado");
    adoptOfflineScope(sessionA.draftScope);
    const now = Date.now();
    const grant = { scope: sessionA.draftScope, bookId: "book", sceneId: "scene", title: "SYNTHETIC TITLE",
      contentText: "SYNTHETIC OFFLINE CANARY", contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
      validatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 259200000).toISOString() };
    expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), "synthetic local password")).toBe(true);
    const ciphertext = localStorage.getItem("iwrite.offline.v2");
    authorityApi.fetchBook.mockRejectedValueOnce(new TypeError("synthetic network failure"));
    fireEvent.focus(window);
    await screen.findByRole("button", { name: "Tentar novamente" });
    expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
    expect((await openOfflineScene("synthetic local password")).scene?.expiresAt).toBe(grant.expiresAt);
    expect(screen.queryByText("Conteúdo sintético autorizado")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  test("a late reconciliation answer cannot erase the new identity working set", async () => {
    offlineRuntime(); vi.stubGlobal("crypto", webcrypto);
    renderTab(); await screen.findByText("Livro do Autor A");
    let finish!: (session: typeof sessionB) => void;
    authApi.fetchSession.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    booksApi.fetchBooks.mockResolvedValue(["Livro do Autor B"]);
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.getByText("Livro do Autor A")).not.toBeVisible());
    // Another tab has already accepted B and prepared its own current authorized projection.
    adoptOfflineScope(sessionB.draftScope);
    const now = Date.now();
    const grant = { scope: sessionB.draftScope, bookId: "book-b", sceneId: "scene-b", title: "SYNTHETIC B TITLE",
      contentText: "SYNTHETIC B CONTENT", contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
      validatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 259200000).toISOString() };
    expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), "synthetic local password")).toBe(true);
    const ciphertext = localStorage.getItem("iwrite.offline.v2");
    act(() => finish(sessionB));
    await screen.findByText("Livro do Autor B");
    expect(localStorage.getItem("iwrite.offline.v2")).toBe(ciphertext);
    expect((await openOfflineScene("synthetic local password")).scene).toEqual(grant);
    vi.unstubAllGlobals();
  });

  test.each(["new identity", "same identity with another role"])("a check begun after the other tab's login: %s", async change => {
    offlineRuntime(); vi.stubGlobal("crypto", webcrypto);
    renderTab(); await screen.findByText("Livro do Autor A");
    const switched = change === "new identity";
    const next = switched ? sessionB : { ...sessionA, activeWorkspace: { ...sessionA.activeWorkspace, role: "EDITOR" } };
    // The other tab adopted its scope before this tab starts checking, unlike the late answer above.
    adoptOfflineScope(next.draftScope);
    let finish!: (session: typeof next) => void;
    authApi.fetchSession.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    authApi.fetchSession.mockResolvedValue(next);
    booksApi.fetchBooks.mockResolvedValue(["Livro depois da troca"]);
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(finish).toBeDefined());
    const now = Date.now();
    const grant = { scope: next.draftScope, bookId: "book-b", sceneId: "scene-b", title: "SYNTHETIC B TITLE",
      contentText: "SYNTHETIC B CONTENT", contentRevision: 1, capabilities: ["READ_MANUSCRIPT"],
      validatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 259200000).toISOString() };
    expect(await saveOfflineScene(grant, beginOfflineValidation(grant.scope), "synthetic local password")).toBe(true);
    act(() => finish(next));
    await screen.findByText("Livro depois da troca");
    // Only a real change of identity spares the copy; altered authority over the same one revokes it.
    expect((await openOfflineScene("synthetic local password")).scene).toEqual(switched ? grant : null);
    vi.unstubAllGlobals();
  });

  test("1. outra aba faz logout: este tab recebe o evento, perde os dados de A e volta ao login", async () => {
    const { getClient } = renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    authApi.fetchSession.mockResolvedValue(null);
    act(() => simulateOtherTabAnnouncement());

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
    expect(getClient().getQueryData(["books"])).toBeUndefined();
    expect(getClient().getQueryData(["auth", "session"])).toBeNull();
    expect(screen.queryByText("Livro do Autor A")).not.toBeInTheDocument();
  });

  test("2. outra aba entra como B: o cache é limpo antes da revalidação, e só B aparece — nunca A transitoriamente", async () => {
    const { getClient } = renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    let resolveFetchSession!: (value: typeof sessionB) => void;
    authApi.fetchSession.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFetchSession = resolve)),
    );
    booksApi.fetchBooks.mockResolvedValue(["Livro do Autor B"]);

    // B has already accepted login in its own tab and written a new draft before A receives
    // the opaque announcement. A must revalidate without deleting B's newly created copy.
    adoptDraftScope(sessionB.draftScope);
    const bDraft: LocalDraft = {
      id: "new-b-draft", scope: sessionB.draftScope, bookId: "b-book", sceneId: "b-scene",
      contentJson: "{}", contentText: "Synthetic B draft", baseRevision: 1, pending: null, updatedAt: Date.now(),
    };
    writeDraft(bDraft);
    act(() => simulateOtherTabAnnouncement());

    // An opaque broadcast blocks the old tree until the server has verified the new identity.
    await waitFor(() => expect(screen.getByText("Livro do Autor A")).not.toBeVisible());
    expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor A"]);
    expect(listDrafts(sessionB.draftScope, "b-book", "b-scene")).toEqual([bDraft]);
    expect(screen.getByText("Livro do Autor A")).not.toBeVisible();

    resolveFetchSession(sessionB);

    await screen.findByText("Livro do Autor B");
    expect(listDrafts(sessionB.draftScope, "b-book", "b-scene")).toEqual([bDraft]);
    expect(screen.queryByText("Livro do Autor A")).not.toBeInTheDocument();
    expect(navigation.replace).not.toHaveBeenCalledWith(expect.stringContaining("/login"));
  });

  test("3. evento perdido: o foco revalida mesmo quando A e B compartilham o mesmo nome de workspace, e o cache de A é apagado", async () => {
    // Fresh evidence after the cross-tab fix: AuthenticatedSession carries no userId/tenantId, so
    // email + workspace name was the only thing focus reconciliation ever had to compare — and
    // workspace names are not unique. The same person moved to a different tenant that happens to
    // share the old tenant's display name must never be mistaken for "nothing changed".
    const sessionOtherTenantSameWorkspaceName = {
      user: sessionA.user,
      activeWorkspace: { ...sessionA.activeWorkspace }, // identical email AND workspace name on purpose
    };
    const { getClient } = renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    let resolveFetchSession!: (value: typeof sessionOtherTenantSameWorkspaceName) => void;
    authApi.fetchSession.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFetchSession = resolve)),
    );
    booksApi.fetchBooks.mockResolvedValueOnce(["Livro do outro tenant"]);

    act(() => window.dispatchEvent(new Event("focus")));

    // The old projection remains inaccessible until the server resolves the new scope.
    await waitFor(() => expect(screen.getByText("Livro do Autor A")).not.toBeVisible());
    expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor A"]);

    resolveFetchSession(sessionOtherTenantSameWorkspaceName);

    await screen.findByText("Livro do outro tenant");
    expect(screen.queryByText("Livro do Autor A")).not.toBeInTheDocument();
  });

  test("focus e visibility revalidam a sessão e restauram formulário e posição de rolagem", async () => {
    sessionStorage.clear();
    renderTab(<CharactersPanel bookId="book-scroll" />);
    fireEvent.click(await screen.findByRole("button", { name: "Novo personagem" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Nome sintético" } });
    const port = screen.getByRole("heading", { name: "Personagens" }).closest("section")!;
    port.scrollTop = 360;
    fireEvent.scroll(port);
    let resolveSession!: (value: typeof sessionA) => void;
    authApi.fetchSession.mockImplementationOnce(() => new Promise(resolve => { resolveSession = resolve; }));
    act(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
    await waitFor(() => expect(screen.getByLabelText("Nome")).not.toBeVisible());
    // The browser can reset the obscured scrollport during the session shield.
    port.scrollTop = 0;
    await act(async () => { resolveSession({ ...sessionA }); });
    await waitFor(() => expect(screen.getByLabelText("Nome")).toHaveValue("Nome sintético"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Personagens" }).closest("section")!.scrollTop).toBe(360));
  });

  test("4. sessão e tenant inalterados: o foco conserva o cache e revalida as consultas de acesso", async () => {
    const { getClient } = renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    let resolveFetchSession!: (value: typeof sessionA) => void;
    authApi.fetchSession.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFetchSession = resolve)),
    );
    booksApi.fetchBooks.mockResolvedValueOnce(["Livro do Autor A"]);

    act(() => window.dispatchEvent(new Event("focus")));

    await waitFor(() => expect(screen.getByText("Livro do Autor A")).not.toBeVisible());
    expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor A"]);

    resolveFetchSession({ ...sessionA });

    await screen.findByText("Livro do Autor A");
    // Refetched, not merely preserved from before the focus event: fetchBooks ran a second time
    // even though nothing about the session actually changed.
    expect(booksApi.fetchBooks).toHaveBeenCalledTimes(2);
  });

  test("foco: mudança apenas de role no mesmo tenant não preserva o cache antigo", async () => {
    const sessionACollaborator = {
      user: sessionA.user,
      activeWorkspace: { ...sessionA.activeWorkspace, role: "COLLABORATOR" },
    };
    renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    authApi.fetchSession.mockResolvedValueOnce(sessionACollaborator);
    booksApi.fetchBooks.mockResolvedValueOnce(["Catálogo reduzido de colaborador"]);

    act(() => window.dispatchEvent(new Event("focus")));

    await screen.findByText("Catálogo reduzido de colaborador");
    expect(screen.queryByText("Livro do Autor A")).not.toBeInTheDocument();
  });

  test("foco: query antiga em voo não repopula o cache após a reconciliação", async () => {
    const { getClient } = renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    // A slow-resolving "books" fetch already in flight — e.g. a background refetch someone else
    // triggered — right as the focus reconciliation itself begins.
    let resolveStaleBooks!: (value: string[]) => void;
    booksApi.fetchBooks.mockImplementationOnce(() => new Promise((resolve) => (resolveStaleBooks = resolve)));
    act(() => {
      void getClient().refetchQueries({ queryKey: ["books"] });
    });

    authApi.fetchSession.mockResolvedValueOnce(sessionB);
    booksApi.fetchBooks.mockResolvedValueOnce(["Livro do Autor B"]);
    act(() => window.dispatchEvent(new Event("focus")));
    await screen.findByText("Livro do Autor B");

    // The slow fetch from before the swap finally resolves — too late, and must never land.
    act(() => resolveStaleBooks(["Livro obsoleto do Autor A"]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("Livro obsoleto do Autor A")).not.toBeInTheDocument();
    expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor B"]);
  });

  test("foco: aguarda callbacks da mutation antes de aceitar a nova identidade", async () => {
    const resolveRef: { current: (() => void) | null } = { current: null };
    const { getClient } = renderTab(<DelayedMutation resolveRef={resolveRef} />);
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();
    await waitFor(() => expect(resolveRef.current).not.toBeNull());

    authApi.fetchSession.mockResolvedValueOnce(sessionB);
    booksApi.fetchBooks.mockResolvedValueOnce(["Livro do Autor B"]);
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(screen.getByText("Livro do Autor A")).not.toBeVisible());
    expect(authApi.fetchSession).toHaveBeenCalledTimes(1);
    // Resolve the old write while the protected tree remains blocked.
    act(() => resolveRef.current!());
    await screen.findByText("Livro do Autor B");
    await waitFor(() => expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor B"]));
    expect(screen.queryByText("Rascunho não salvo do Autor A")).not.toBeInTheDocument();
  });

  test("a pending successful mutation does not remount a still-authorized workspace", async () => {
    const resolveRef: { current: (() => void) | null } = { current: null };
    const onUnmount = vi.fn();
    renderTab(<><DelayedMutation resolveRef={resolveRef} /><BookAuthority onUnmount={onUnmount} /></>);
    const content = await screen.findByText("Conteúdo sintético autorizado");
    await waitFor(() => expect(resolveRef.current).not.toBeNull());
    fireEvent.focus(window);
    await waitFor(() => expect(content).not.toBeVisible());
    await act(async () => { resolveRef.current!(); });
    await waitFor(() => expect(content).toBeVisible());
    expect(onUnmount).not.toHaveBeenCalled();
    expect(content.isConnected).toBe(true);
  });

  test("foco: focus e visibilitychange disparados juntos produzem uma única reconciliação efetiva", async () => {
    renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();
    const callsBefore = authApi.fetchSession.mock.calls.length;

    authApi.fetchSession.mockResolvedValueOnce({ ...sessionA });
    booksApi.fetchBooks.mockResolvedValueOnce(["Livro do Autor A"]);

    act(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => expect(authApi.fetchSession.mock.calls.length).toBe(callsBefore + 2));
    // Gives an accidental second trigger time to have fired (past the dedupe window), then confirms
    // it never did.
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(authApi.fetchSession.mock.calls.length).toBe(callsBefore + 2);
  });

  test("foco: 401 durante a reconciliação mantém o cache vazio, redireciona, e não refaz nenhuma query de domínio", async () => {
    const { getClient } = renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();
    const booksCallsBefore = booksApi.fetchBooks.mock.calls.length;

    authApi.fetchSession.mockResolvedValueOnce(null);
    act(() => window.dispatchEvent(new Event("focus")));

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
    expect(getClient().getQueryData(["books"])).toBeUndefined();
    expect(getClient().getQueryData(["auth", "session"])).toBeNull();
    // refetchActiveDomainQueries only ever runs for a session worth keeping — none was attempted.
    expect(booksApi.fetchBooks).toHaveBeenCalledTimes(booksCallsBefore);
  });

  test("5. mutation atrasada de A não repopula o cache depois da troca para B", async () => {
    const resolveRef: { current: (() => void) | null } = { current: null };
    const { getClient } = renderTab(<DelayedMutation resolveRef={resolveRef} />);
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();
    await waitFor(() => expect(resolveRef.current).not.toBeNull());

    authApi.fetchSession.mockResolvedValue(sessionB);
    booksApi.fetchBooks.mockResolvedValue(["Livro do Autor B"]);
    act(() => simulateOtherTabAnnouncement());
    await waitFor(() => expect(screen.getByText("Livro do Autor A")).not.toBeVisible());
    act(() => resolveRef.current!());
    await screen.findByText("Livro do Autor B");
    await waitFor(() => expect(getClient().getQueryData(["books"])).toEqual(["Livro do Autor B"]));
    expect(screen.queryByText("Rascunho não salvo do Autor A")).not.toBeInTheDocument();
  });

  test("6. 401 durante a reconciliação limpa o cache, redireciona ao login e não entra em loop", async () => {
    renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    authApi.fetchSession.mockResolvedValue(null);
    act(() => simulateOtherTabAnnouncement());

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
    expect(navigation.replace).toHaveBeenCalledTimes(1);

    const callsAfterSettling = authApi.fetchSession.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 50));
    // No polling and no automatic retry: nothing re-invokes /api/auth/me on its own once the tab has
    // settled on "no session".
    expect(authApi.fetchSession.mock.calls.length).toBe(callsAfterSettling);
  });

  test("7. sem BroadcastChannel, o fallback por storage event ainda reconcilia a sessão", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);

    renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();

    authApi.fetchSession.mockResolvedValue(null);

    // `storage` events never fire in the writing document, so this is dispatched by hand to stand in
    // for the event this tab would receive from a genuinely separate one — with a foreign token,
    // proving the listener does not merely react to any storage write.
    dispatchForeignStorageAnnouncement("outra-aba", "nonce-1");

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
    expect(screen.queryByText("Livro do Autor A")).not.toBeInTheDocument();
  });

  test("8a. announceSessionChanged() sem BroadcastChannel grava um valor diferente a cada chamada", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    announceSessionChanged();
    announceSessionChanged();
    announceSessionChanged();

    const written = setItemSpy.mock.calls
      .filter(([key]) => key === SYNC_KEY)
      .map(([, value]) => value as string);

    // Writing the same tab's own constant TAB_ID on every call (the original bug) means only the
    // first write ever differs from what's already stored — a browser skips the `storage` event
    // entirely when a write doesn't change the value, so a second and third announcement from the
    // same tab would otherwise go completely unnoticed by every other tab.
    expect(written).toHaveLength(3);
    expect(new Set(written).size).toBe(3);
    // Still the same emitting tab throughout: the identifying prefix never changes, only the nonce.
    const emitterIds = written.map((value) => value.split(":")[0]);
    expect(new Set(emitterIds).size).toBe(1);
  });

  test("8b. três anúncios sucessivos de outra aba (login remoto, logout remoto, login remoto de novo) geram três reconciliações", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();
    expect(authApi.fetchSession).toHaveBeenCalledTimes(1);

    // 1) another tab logs in as B.
    authApi.fetchSession.mockResolvedValueOnce(sessionB);
    booksApi.fetchBooks.mockResolvedValueOnce(["Livro do Autor B"]);
    dispatchForeignStorageAnnouncement("outra-aba", "nonce-1");
    await screen.findByText("Livro do Autor B");
    expect(authApi.fetchSession).toHaveBeenCalledTimes(2);

    // 2) that tab logs out.
    authApi.fetchSession.mockResolvedValueOnce(null);
    dispatchForeignStorageAnnouncement("outra-aba", "nonce-2");
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
    expect(authApi.fetchSession).toHaveBeenCalledTimes(3);
    navigation.pathname = "/login";

    // 3) that tab logs in again. Three distinct storage values, three distinct reconciliations — none
    // of the later two were silently swallowed because an earlier write "already happened".
    authApi.fetchSession.mockResolvedValueOnce(sessionA);
    dispatchForeignStorageAnnouncement("outra-aba", "nonce-3");
    await waitFor(() => expect(authApi.fetchSession).toHaveBeenCalledTimes(4));
  });

  test("9. eventos com o próprio TAB_ID continuam ignorados mesmo com nonces diferentes", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    renderTab();
    expect(await screen.findByText("Livro do Autor A")).toBeInTheDocument();
    const callsBeforeSelfEvents = authApi.fetchSession.mock.calls.length;

    // Discovers this tab's own TAB_ID the same way any other tab would produce it — by calling the
    // real announceSessionChanged() and reading back what it actually wrote — rather than hardcoding
    // an assumed value that could drift from the real implementation.
    act(() => announceSessionChanged());
    const ownWrite = window.localStorage.getItem(SYNC_KEY);
    expect(ownWrite).toBeTruthy();
    const ownTabId = ownWrite!.split(":")[0];

    // Three more "announcements" carrying this same tab's id but a fresh nonce each time — exactly
    // what this tab's own future logins/logouts would produce. A nonce that changes on every write
    // must not be mistaken for a different, genuinely external, tab.
    dispatchForeignStorageAnnouncement(ownTabId, "self-nonce-1");
    dispatchForeignStorageAnnouncement(ownTabId, "self-nonce-2");
    dispatchForeignStorageAnnouncement(ownTabId, "self-nonce-3");

    // Nothing reacted: no extra /api/auth/me call beyond the one announceSessionChanged() itself may
    // have triggered indirectly, no reconciliation screen, Autor A's data untouched.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(authApi.fetchSession.mock.calls.length).toBe(callsBeforeSelfEvents);
    expect(screen.queryByText("Verificando sessão…")).not.toBeInTheDocument();
    expect(screen.getByText("Livro do Autor A")).toBeInTheDocument();
  });
});
