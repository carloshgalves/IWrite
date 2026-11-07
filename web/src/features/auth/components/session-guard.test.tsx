import { useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { QueryProvider } from "@/components/providers/query-provider";
import { SessionGuard } from "@/features/auth/components/session-guard";
import { BookWorkspaceHeader } from "@/features/workspace/components/book-workspace-header";
import { renderWithClient } from "@/test/test-utils";
import { adoptDraftScope, listDrafts, writeDraft, type LocalDraft } from "@/features/scenes/drafts/draft-store";
import { ApiError } from "@/lib/api/client";

/** Stands in for any authenticated screen whose data call is the one that finds the session gone. */
function BooksThatFailWith401() {
  useQuery({
    queryKey: ["books"],
    queryFn: () => Promise.reject(new ApiError("Sua sessão expirou.", 401)),
    retry: false,
  });
  return <p>Conteúdo protegido</p>;
}

const authApi = vi.hoisted(() => ({ login: vi.fn(), fetchSession: vi.fn(), logout: vi.fn() }));
const navigation = vi.hoisted(() => ({ replace: vi.fn(), pathname: "/library" }));

vi.mock("@/features/auth/api/auth-api", () => authApi);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace }),
  usePathname: () => navigation.pathname,
}));

const session = {
  draftScope: "synthetic-account-workspace-a",
  user: { displayName: "Autor A", email: "autor-a@iwrite.local" },
  activeWorkspace: { name: "Espaço do Autor A", role: "OWNER" },
};

describe("SessionGuard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    navigation.pathname = "/library";
    authApi.logout.mockResolvedValue(undefined);
  });

  const localDraft: LocalDraft = {
    id: "synthetic-draft", scope: session.draftScope, bookId: "book", sceneId: "scene",
    contentJson: "{}", contentText: "Synthetic private text", baseRevision: 1, pending: null, updatedAt: Date.now(),
  };
  function seedDraft() { adoptDraftScope(session.draftScope); writeDraft(localDraft); }
  function drafts() { return listDrafts(session.draftScope, "book", "scene"); }

  test("disconnection hides server operations while retaining pending drafts for reauthorization", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      seedDraft(); authApi.fetchSession.mockResolvedValue(session);
      renderWithClient(<SessionGuard><p>Protected editor and AI operations</p></SessionGuard>);
      expect(await screen.findByRole("link", { name: /Abrir consulta offline/ })).toBeVisible();
      expect(screen.queryByText("Protected editor and AI operations")).not.toBeInTheDocument();
      expect(drafts()).toEqual([localDraft]);
    } finally { online.mockRestore(); }
  });

  test("reconnection waits for the current server session before remounting protected operations", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    let finish!: (value: typeof session) => void;
    authApi.fetchSession.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    try {
      renderWithClient(<SessionGuard><p>Revalidated editor</p></SessionGuard>);
      await screen.findByRole("link", { name: /Abrir consulta offline/ });
      online.mockReturnValue(true);
      act(() => window.dispatchEvent(new Event("online")));
      expect(screen.queryByText("Revalidated editor")).not.toBeInTheDocument();
      await waitFor(() => expect(authApi.fetchSession).toHaveBeenCalled());
      await act(async () => finish(session));
      expect(await screen.findByText("Revalidated editor")).toBeVisible();
    } finally { online.mockRestore(); }
  });

  test("session restoration preserves drafts in the confirmed account and workspace", async () => {
    seedDraft(); authApi.fetchSession.mockResolvedValue(session);
    renderWithClient(<SessionGuard><p>Restored session</p></SessionGuard>);
    await screen.findByText("Restored session");
    expect(drafts()).toEqual([localDraft]);
  });

  test("another backend draft scope cleans residues even when display names are identical", async () => {
    seedDraft(); authApi.fetchSession.mockResolvedValue({ ...session, draftScope: "synthetic-workspace-b" });
    renderWithClient(<SessionGuard><p>New workspace</p></SessionGuard>);
    await screen.findByText("New workspace");
    expect(drafts()).toEqual([]);
  });

  test("a transient session failure retains recovery but an accepted revoked session clears it", async () => {
    seedDraft(); authApi.fetchSession.mockRejectedValueOnce(new ApiError("Synthetic outage", 500));
    authApi.fetchSession.mockResolvedValue(null);
    renderWithClient(<SessionGuard><p>Protected</p></SessionGuard>);
    const retry = await screen.findByRole("button", { name: "Tentar novamente" });
    expect(drafts()).toEqual([localDraft]);
    fireEvent.click(retry);
    await waitFor(() => expect(navigation.replace).toHaveBeenCalled());
    expect(drafts()).toEqual([]);
  });

  test("restaura a sessão e mostra usuário e workspace resolvidos pelo backend", async () => {
    authApi.fetchSession.mockResolvedValue(session);

    renderWithClient(
      <SessionGuard>
        <p>Conteúdo protegido</p>
      </SessionGuard>,
    );

    expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();
    expect(screen.getByText("Autor A")).toBeInTheDocument();
    expect(screen.getByText("Espaço do Autor A")).toBeInTheDocument();
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  test("livro compoe identidade e logout no shell sem barra redundante nem nova consulta de sessao", async () => {
    navigation.pathname = "/books/book-1";
    authApi.fetchSession.mockResolvedValue(session);
    const { queryClient } = renderWithClient(
      <SessionGuard>
        <BookWorkspaceHeader bookId="book-1" title="Livro sintético" wordCount={0} isOutlineError={false}
          canExportManuscript={false} mode="scenes" onModeChange={vi.fn()} />
      </SessionGuard>
    );
    const account = await screen.findByLabelText("Conta de Autor A no workspace Espaço do Autor A");
    expect(screen.queryByText("Autor A")).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Sair" })).not.toBeVisible();
    fireEvent.click(account);
    expect(screen.getByText("Autor A")).toBeVisible();
    expect(screen.getByText("Espaço do Autor A")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Sair" })).toHaveLength(1);
    expect(authApi.fetchSession).toHaveBeenCalledTimes(1);

    queryClient.setQueryData(["books"], [{ id: "book-1", title: "Livro sintético" }]);
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    await waitFor(() => expect(authApi.logout).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login"));
    expect(queryClient.getQueryData(["books"])).toBeUndefined();
  });

  test("não revela o workspace durante a validação inicial de sessão, mesmo com filhos prontos", async () => {
    let resolveSession!: (value: typeof session) => void;
    authApi.fetchSession.mockImplementation(() => new Promise<typeof session>((resolve) => {
      resolveSession = resolve;
    }));

    renderWithClient(
      <SessionGuard>
        <p>Manuscrito privado da sessão anterior</p>
      </SessionGuard>,
    );

    // This full-page state is intentional for security and must not be replaced by a
    // workspace skeleton that could accidentally show previously authenticated content.
    expect(screen.queryByText("Manuscrito privado da sessão anterior")).not.toBeInTheDocument();
    expect(screen.queryByText("Autor A")).not.toBeInTheDocument();
    expect(screen.getByText("Carregando…")).toBeInTheDocument();

    await act(async () => resolveSession(session));
    expect(await screen.findByText("Manuscrito privado da sessão anterior")).toBeInTheDocument();
  });

  test("consulta a sessão uma única vez para toda a aplicação", async () => {
    authApi.fetchSession.mockResolvedValue(session);

    renderWithClient(
      <SessionGuard>
        <SessionGuard>
          <p>Conteúdo protegido</p>
        </SessionGuard>
      </SessionGuard>,
    );

    await screen.findByText("Conteúdo protegido");
    expect(authApi.fetchSession).toHaveBeenCalledTimes(1);
  });

  test("rota protegida sem sessão vai para o login, sem mencionar expiração", async () => {
    authApi.fetchSession.mockResolvedValue(null);

    renderWithClient(
      <SessionGuard>
        <p>Conteúdo protegido</p>
      </SessionGuard>,
    );

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
  });

  test("sessão perdida durante o uso redireciona anunciando expiração", async () => {
    authApi.fetchSession.mockResolvedValue(session);

    const { queryClient } = renderWithClient(
      <SessionGuard>
        <p>Conteúdo protegido</p>
      </SessionGuard>,
    );
    await screen.findByText("Conteúdo protegido");

    // What the global 401 handler does when any request finds the session gone.
    queryClient.setQueryData(["auth", "session"], null);

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
  });

  test("um 401 em qualquer requisição encerra a sessão e leva ao login", async () => {
    authApi.fetchSession.mockResolvedValue(session);

    // The real provider, because the 401 handler that closes the session lives on its caches.
    render(
      <QueryProvider>
        <SessionGuard>
          <BooksThatFailWith401 />
        </SessionGuard>
      </QueryProvider>,
    );
    await screen.findByText("Conteúdo protegido");

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login?reason=expired"));
  });

  test("não redireciona em loop quando já está no login", async () => {
    navigation.pathname = "/login";
    authApi.fetchSession.mockResolvedValue(null);

    renderWithClient(
      <SessionGuard>
        <p>Formulário de login</p>
      </SessionGuard>,
    );

    // The login screen renders regardless of the session, and must not bounce anywhere.
    expect(await screen.findByText("Formulário de login")).toBeInTheDocument();
    await waitFor(() => expect(authApi.fetchSession).toHaveBeenCalled());
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  test("quem já tem sessão é levado do login para a biblioteca, uma vez só", async () => {
    navigation.pathname = "/login";
    authApi.fetchSession.mockResolvedValue(session);

    renderWithClient(
      <SessionGuard>
        <p>Formulário de login</p>
      </SessionGuard>,
    );

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/library"));
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  test("não redireciona em loop quando já está no cadastro", async () => {
    navigation.pathname = "/register";
    authApi.fetchSession.mockResolvedValue(null);

    renderWithClient(
      <SessionGuard>
        <p>Formulário de cadastro</p>
      </SessionGuard>,
    );

    expect(await screen.findByText("Formulário de cadastro")).toBeInTheDocument();
    await waitFor(() => expect(authApi.fetchSession).toHaveBeenCalled());
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  test("quem já tem sessão não permanece em /register", async () => {
    navigation.pathname = "/register";
    authApi.fetchSession.mockResolvedValue(session);

    renderWithClient(
      <SessionGuard>
        <p>Formulário de cadastro</p>
      </SessionGuard>,
    );

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/library"));
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  test("backend fora do ar não é tratado como falta de sessão", async () => {
    authApi.fetchSession.mockRejectedValue(new TypeError("Failed to fetch"));

    renderWithClient(
      <SessionGuard>
        <p>Conteúdo protegido</p>
      </SessionGuard>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não conseguimos acessar o IWrite agora. Tente novamente em instantes.",
    );
    // Bouncing to the login screen would suggest the credentials were the problem.
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  describe("recuperação de uma falha transitória", () => {
    const retryButton = () => screen.getByRole("button", { name: "Tentar novamente" });

    test("um 503 na primeira chamada é recuperado pelo retry manual", async () => {
      authApi.fetchSession
        .mockRejectedValueOnce(new ApiError("Serviço indisponível", 503))
        .mockResolvedValueOnce(session);

      renderWithClient(
        <SessionGuard>
          <p>Conteúdo protegido</p>
        </SessionGuard>,
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não conseguimos acessar o IWrite agora. Tente novamente em instantes.",
      );

      fireEvent.click(retryButton());

      // Backend de volta: a sessão é restaurada sem nenhum reload manual.
      expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();
      expect(screen.getByText("Autor A")).toBeInTheDocument();
      expect(navigation.replace).not.toHaveBeenCalled();
    });

    test("uma falha de rede na primeira chamada também é recuperada pelo retry manual", async () => {
      authApi.fetchSession
        .mockRejectedValueOnce(new TypeError("Failed to fetch"))
        .mockResolvedValueOnce(session);

      renderWithClient(
        <SessionGuard>
          <p>Conteúdo protegido</p>
        </SessionGuard>,
      );
      await screen.findByRole("alert");

      fireEvent.click(retryButton());

      expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();
    });

    test("retry que responde 401 leva ao login em vez de insistir", async () => {
      // fetchSession resolve 401 como ausência de sessão, e é assim que o retry a enxerga.
      authApi.fetchSession.mockRejectedValueOnce(new ApiError("Serviço indisponível", 503)).mockResolvedValueOnce(null);

      renderWithClient(
        <SessionGuard>
          <p>Conteúdo protegido</p>
        </SessionGuard>,
      );
      await screen.findByRole("alert");

      fireEvent.click(retryButton());

      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login"));
      expect(screen.queryByText("Conteúdo protegido")).not.toBeInTheDocument();
    });

    test("cliques repetidos durante a nova tentativa não disparam requisições duplicadas", async () => {
      let resolveRetry: (value: typeof session) => void = () => {};
      authApi.fetchSession
        .mockRejectedValueOnce(new ApiError("Serviço indisponível", 503))
        .mockImplementationOnce(() => new Promise((resolve) => (resolveRetry = resolve)));

      renderWithClient(
        <SessionGuard>
          <p>Conteúdo protegido</p>
        </SessionGuard>,
      );
      await screen.findByRole("alert");

      fireEvent.click(retryButton());

      // Enquanto a tentativa está no ar o botão fica desabilitado e anuncia o carregamento.
      const retrying = await screen.findByRole("button", { name: "Tentando…" });
      expect(retrying).toBeDisabled();

      fireEvent.click(retrying);
      fireEvent.click(retrying);
      expect(authApi.fetchSession).toHaveBeenCalledTimes(2); // a inicial e uma única nova tentativa

      resolveRetry(session);
      expect(await screen.findByText("Conteúdo protegido")).toBeInTheDocument();
      expect(authApi.fetchSession).toHaveBeenCalledTimes(2);
    });

    test("mensagem e botão são acessíveis por leitor de tela e por teclado", async () => {
      authApi.fetchSession.mockRejectedValue(new ApiError("Serviço indisponível", 503));

      renderWithClient(
        <SessionGuard>
          <p>Conteúdo protegido</p>
        </SessionGuard>,
      );

      // role="alert": anunciado sozinho, sem depender de o leitor estar sobre o elemento.
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Não conseguimos acessar o IWrite agora. Tente novamente em instantes.",
      );

      // <button> nativo: entra na ordem de tabulação e é acionado por Enter/Espaço, que o jsdom
      // entrega como o mesmo evento de clique verificado aqui.
      const button = retryButton();
      expect(button.tagName).toBe("BUTTON");
      expect(button).toBeEnabled();
      button.focus();
      expect(button).toHaveFocus();

      fireEvent.click(button);
      await waitFor(() => expect(authApi.fetchSession).toHaveBeenCalledTimes(2));
    });
  });

  test("logout encerra a sessão, limpa o cache e volta ao login", async () => {
    authApi.fetchSession.mockResolvedValue(session);

    const { queryClient } = renderWithClient(
      <SessionGuard>
        <p>Conteúdo protegido</p>
      </SessionGuard>,
    );
    await screen.findByText("Conteúdo protegido");

    queryClient.setQueryData(["books"], [{ id: "book-1", title: "Livro do Autor A" }]);

    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(authApi.logout).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/login"));
    // Nothing fetched as the previous user may survive the logout.
    expect(queryClient.getQueryData(["books"])).toBeUndefined();
    expect(queryClient.getQueryData(["auth", "session"])).toBeUndefined();
  });
});
