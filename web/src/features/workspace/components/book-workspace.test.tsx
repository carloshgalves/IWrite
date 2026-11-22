import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { BookWorkspace } from "@/features/workspace/components/book-workspace";
import type { Book } from "@/features/books/types";
import type { BookOutline } from "@/features/outline/types";
import { sceneForPlanning } from "@/test/fixtures";
import { renderWithClient } from "@/test/test-utils";
import { queryKeys } from "@/lib/query/keys";
import { beginSessionValidation, endSessionValidation } from "@/features/auth/session-validation";
import { SessionPresentation } from "@/features/auth/components/session-presentation";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";

vi.mock("@/features/scenes/components/ai-availability", () => ({
  AiAvailability: ({ children }: { children: (confirmed: boolean, canSubmit: () => boolean) => React.ReactNode }) => children(true, () => true),
}));

const outline: BookOutline = {
  id: "book-1",
  title: "Livro de teste",
  status: "WRITING",
  wordCount: 1200,
  sections: [
    {
      id: "section-1",
      title: "Parte 1",
      type: "PART",
      sortOrder: 0,
      wordCount: 1200,
      chapters: [
        {
          id: "chapter-1",
          title: "Capitulo 1",
          summary: null,
          sortOrder: 0,
          wordCount: 1200,
          scenes: [
            {
              id: sceneForPlanning.id,
              title: sceneForPlanning.title,
              status: sceneForPlanning.status,
              sortOrder: sceneForPlanning.sortOrder,
              wordCount: sceneForPlanning.wordCount,
              povCharacterId: null,
              povCharacterName: null,
              planningGaps: ["POV", "Objetivo", "Conflito", "Resultado"],
            },
          ],
        },
      ],
    },
  ],
};

/** The workspace reads the effective access from the book projection, so every test states one. */
const ownedBook: Book = {
  id: "book-1",
  title: "Livro de teste",
  subtitle: null,
  description: null,
  status: "WRITING",
  targetWordCount: null,
  relationship: "OWNER",
  role: null,
  capabilities: ["READ_MANUSCRIPT", "MUTATE_MANUSCRIPT_STRUCTURE"],
  contextualCapabilities: ["EDIT_AUTHORED_CONTRIBUTION"],
  createdAt: "2026-05-14T12:00:00Z",
  updatedAt: "2026-05-14T12:00:00Z",
};

/** An editor reads the manuscript and changes nothing in it. */
const editorBook: Book = {
  ...ownedBook,
  relationship: "COLLABORATOR",
  role: "EDITOR",
  capabilities: ["READ_MANUSCRIPT"],
  contextualCapabilities: [],
};

/**
 * An author is eligible for EDIT_AUTHORED_CONTRIBUTION at book scope and still holds no authority
 * over a given scene until #184. Book-scoped eligibility is not permission to edit.
 */
const authorBook: Book = {
  ...ownedBook,
  relationship: "COLLABORATOR",
  role: "AUTHOR",
  capabilities: ["READ_MANUSCRIPT"],
  contextualCapabilities: ["EDIT_AUTHORED_CONTRIBUTION"],
};

const mocks = vi.hoisted(() => ({
  getOutline: vi.fn(),
  createScene: vi.fn(),
  getBook: vi.fn(),
  getScene: vi.fn(),
  updateScene: vi.fn(),
  updateSceneContent: vi.fn(),
  deleteScene: vi.fn(),
  routerReplace: vi.fn(),
  routerPush: vi.fn(),
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mocks.routerReplace,
    push: mocks.routerPush,
  }),
  useSearchParams: () => mocks.searchParams,
}));

vi.mock("@/features/characters/components/characters-panel", () => ({
  CharactersPanel: () => <h1>Personagens</h1>,
}));

vi.mock("@/features/locations/components/locations-panel", () => ({
  LocationsPanel: () => <h1>Localizações</h1>,
}));

vi.mock("@/features/items/components/items-panel", () => ({
  ItemsPanel: () => <h1>Itens</h1>,
}));

vi.mock("@/features/notebook/components/notebook-panel", () => ({
  NotebookPanel: ({ canExport }: { canExport?: boolean }) => <h1 data-can-export={Boolean(canExport)}>Caderno</h1>,
}));

vi.mock("@/features/characters/api/characters-hooks", () => ({
  useCharacters: () => ({
    isLoading: false,
    isError: false,
    data: [],
  }),
}));

vi.mock("@/features/locations/api/locations-hooks", () => ({
  useLocations: () => ({
    isLoading: false,
    isError: false,
    data: [],
  }),
}));

vi.mock("@/features/items/api/items-hooks", () => ({
  useItems: () => ({
    isLoading: false,
    isError: false,
    data: [],
  }),
}));

vi.mock("@/features/dashboard/components/book-dashboard", () => ({
  BookDashboard: ({
    onOpenSceneInEditor,
    onOpenWorkspaceTab,
  }: {
    onOpenSceneInEditor?: (sceneId: string) => void;
    onOpenWorkspaceTab?: (tab: "characters" | "locations" | "items") => void;
  }) => (
    <div>
      <button type="button" onClick={() => onOpenSceneInEditor?.("scene-1")}>
        Abrir cena do dashboard
      </button>
      <button type="button" onClick={() => onOpenWorkspaceTab?.("characters")}>
        Ver em Personagens
      </button>
      <button type="button" onClick={() => onOpenWorkspaceTab?.("locations")}>
        Ver em Localizações
      </button>
      <button type="button" onClick={() => onOpenWorkspaceTab?.("items")}>
        Ver em Itens
      </button>
    </div>
  ),
}));

vi.mock("@/features/books/api/books-api", () => ({
  getBook: mocks.getBook,
}));

vi.mock("@/features/outline/api/outline-api", async () => {
  const actual = await vi.importActual<typeof import("@/features/outline/api/outline-api")>("@/features/outline/api/outline-api");

  return {
    ...actual,
    getOutline: mocks.getOutline,
    createScene: mocks.createScene,
  };
});

vi.mock("@/features/scenes/api/scenes-api", () => ({
  getScene: mocks.getScene,
  updateScene: mocks.updateScene,
  updateSceneContent: mocks.updateSceneContent,
  deleteScene: mocks.deleteScene,
}));

vi.mock("@/features/scenes/editor/tiptap-editor", () => ({
  TiptapEditor: ({ initialContentText }: { initialContentText?: string | null }) => (
    <textarea aria-label="Editor de conteúdo" readOnly value={initialContentText ?? ""} />
  ),
}));

const alternateSceneForPlanning = {
  ...sceneForPlanning,
  id: "scene-alternativa",
  title: "Cena alternativa",
};

const outlineWithAlternateScene: BookOutline = {
  ...outline,
  sections: outline.sections.map((section) => ({
    ...section,
    chapters: section.chapters.map((chapter) => ({
      ...chapter,
      scenes: [
        ...chapter.scenes,
        {
          id: alternateSceneForPlanning.id,
          title: alternateSceneForPlanning.title,
          status: alternateSceneForPlanning.status,
          sortOrder: sceneForPlanning.sortOrder + 1,
          wordCount: alternateSceneForPlanning.wordCount,
          povCharacterId: null,
          povCharacterName: null,
          planningGaps: ["POV", "Objetivo", "Conflito", "Resultado"],
        },
      ],
    })),
  })),
};

/**
 * Undoes exactly what {@link Object.defineProperty} did: reinstalls the captured descriptor, or
 * deletes the property when it did not exist beforehand. Scoped to this file's own `afterEach`
 * rather than the global setup - moving it there would only turn a leak local to this describe
 * block into one shared by the whole suite.
 */
function restoreProperty(target: object, property: PropertyKey, original: PropertyDescriptor | undefined) {
  if (original) {
    Object.defineProperty(target, property, original);
  } else {
    delete (target as Record<PropertyKey, unknown>)[property];
  }
}

describe("BookWorkspace focus mode", () => {
  test("mantém o foco do controle ao recolher e expandir a estrutura", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);
    const collapse = await screen.findByRole("button", { name: "Recolher estrutura" });
    collapse.focus();
    fireEvent.click(collapse);
    const expand = screen.getByRole("button", { name: "Expandir estrutura" });
    expect(expand).toHaveFocus();
    fireEvent.click(expand);
    expect(screen.getByRole("button", { name: "Recolher estrutura" })).toHaveFocus();
  });
  test("modo foco preserva árvore, rascunho estrutural e scroll sem remontagem", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    const title = screen.getByRole("textbox", { name: "Nova seção" });
    fireEvent.change(title, { target: { value: "Seção sintética pendente" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Recolher capítulo Capitulo 1" })[0]);
    const scrollport = screen.getByTestId("outline-scrollport");
    scrollport.scrollTop = 80;
    fireEvent.scroll(scrollport);

    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    expect(title).toBeInTheDocument();
    expect(title).not.toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Nova seção" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));

    expect(screen.getByRole("textbox", { name: "Nova seção" })).toBe(title);
    expect(title).toHaveValue("Seção sintética pendente");
    expect(screen.getAllByRole("button", { name: "Expandir capítulo Capitulo 1" })[0]).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("outline-scrollport")).toBe(scrollport);
    expect(scrollport.scrollTop).toBe(80);
  });

  let fullscreenElement: Element | null;
  let requestFullscreen: ReturnType<typeof vi.fn>;
  let exitFullscreen: ReturnType<typeof vi.fn>;

  // None of the three exist on jsdom's document by default (verified: all three descriptors are
  // undefined here), so "restore" means delete, not reinstall a prior getter. Captured once, before
  // any test in this block runs, so the shape holds even if a future jsdom version does define one
  // of them.
  const originalFullscreenElement = Object.getOwnPropertyDescriptor(document, "fullscreenElement");
  const originalRequestFullscreen = Object.getOwnPropertyDescriptor(document.documentElement, "requestFullscreen");
  const originalExitFullscreen = Object.getOwnPropertyDescriptor(document, "exitFullscreen");

  afterEach(() => {
    restoreProperty(document, "fullscreenElement", originalFullscreenElement);
    restoreProperty(document.documentElement, "requestFullscreen", originalRequestFullscreen);
    restoreProperty(document, "exitFullscreen", originalExitFullscreen);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOutline.mockReset();
    mocks.searchParams = new URLSearchParams();
    window.localStorage.clear();
    fullscreenElement = null;
    requestFullscreen = vi.fn(() => {
      fullscreenElement = document.documentElement;
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    exitFullscreen = vi.fn(() => {
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
      return Promise.resolve();
    });
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: exitFullscreen,
    });
    mocks.getOutline.mockResolvedValue(outline);
    mocks.getBook.mockResolvedValue(ownedBook);
    mocks.getScene.mockResolvedValue(sceneForPlanning);
    mocks.updateScene.mockResolvedValue(sceneForPlanning);
    mocks.updateSceneContent.mockResolvedValue(sceneForPlanning);
    mocks.deleteScene.mockResolvedValue(undefined);
  });

  test("oculta o outline no foco e restaura mantendo a cena selecionada", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();

    const sceneRow = screen.getByText(sceneForPlanning.title).closest("button");
    expect(sceneRow).not.toBeNull();
    fireEvent.click(sceneRow as HTMLButtonElement);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getAllByText(`${sceneForPlanning.wordCount} palavras`).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Salvo").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Salvar conte.do/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));

    await waitFor(() => {
      expect(screen.getByText("Livro")).not.toBeVisible();
    });
    expect(screen.getByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getAllByText(`${sceneForPlanning.wordCount} palavras`).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Salvo").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Salvar conte.do/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));

    expect(await screen.findByText("Livro")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modo foco" })).toBeInTheDocument();
  });

  test("conta e logout continuam acessiveis no foco sem remontar o editor", async () => {
    renderWithClient(
      <SessionPresentation.Provider value={{ draftScope: "synthetic-scope", user: { displayName: "Autora", email: "synthetic@example.invalid" }, activeWorkspace: { name: "Pessoal", role: "OWNER" } }}>
        <BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />
      </SessionPresentation.Provider>
    );
    const editor = await screen.findByRole("textbox", { name: "Editor de conteúdo" });
    expect(screen.getByLabelText("Conta de Autora no workspace Pessoal")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    const account = screen.getByLabelText("Conta de Autora no workspace Pessoal");
    fireEvent.click(account);
    expect(screen.getByRole("button", { name: "Sair", exact: true })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Fechar conta" }));
    expect(account.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("textbox", { name: "Editor de conteúdo" })).toBe(editor);
    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));
    expect(screen.getByLabelText("Conta de Autora no workspace Pessoal")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Editor de conteúdo" })).toBe(editor);
  });

  test("restaura foco via localStorage apenas depois que uma cena e selecionada", async () => {
    window.localStorage.setItem("iwrite.focusMode.enabled", "true");
    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();

    selectScene();

    await waitFor(() => {
      expect(screen.getByText("Livro")).not.toBeVisible();
    });
    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair do foco" })).toBeInTheDocument();
  });

  test("nao restaura foco sem cena selecionada", async () => {
    window.localStorage.setItem("iwrite.focusMode.enabled", "true");
    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sair do foco" })).not.toBeInTheDocument();
  });

  test("salva a preferencia ao entrar e sair do foco", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    selectScene();
    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    expect(window.localStorage.getItem("iwrite.focusMode.enabled")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));
    expect(window.localStorage.getItem("iwrite.focusMode.enabled")).toBe("false");
    expect(await screen.findByText("Livro")).toBeInTheDocument();
  });

  test("Ctrl+Shift+F alterna foco e Esc sai do foco", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    selectScene();
    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "F", ctrlKey: true, shiftKey: true });
    await waitFor(() => {
      expect(screen.getByText("Livro")).not.toBeVisible();
    });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(await screen.findByText("Livro")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "F", ctrlKey: true, shiftKey: true });
    await waitFor(() => {
      expect(screen.getByText("Livro")).not.toBeVisible();
    });

    fireEvent.keyDown(window, { key: "F", ctrlKey: true, shiftKey: true });
    expect(await screen.findByText("Livro")).toBeInTheDocument();
  });

  test("modo foco entra e sai de fullscreen sem controle redundante", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    selectScene();
    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    expect(requestFullscreen).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Tela cheia" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));
    expect(exitFullscreen).toHaveBeenCalled();
    expect(await screen.findByText("Livro")).toBeInTheDocument();
  });

  test("recolhimento da árvore é independente do foco e preserva o editor", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    const editor = await screen.findByRole("textbox", { name: "Editor de conteúdo" });
    const draft = screen.getByRole("textbox", { name: "Nova seção" });
    fireEvent.change(draft, { target: { value: "Seção pendente" } });
    fireEvent.click(screen.getByRole("button", { name: "Recolher estrutura" }));
    expect(draft).not.toBeVisible();
    expect(screen.getByRole("button", { name: "Expandir estrutura" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));
    expect(draft).not.toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Expandir estrutura" }));
    expect(draft).toBeVisible();
    expect(draft).toHaveValue("Seção pendente");
    expect(screen.getByRole("textbox", { name: "Editor de conteúdo" })).toBe(editor);
  });

  test("saída de fullscreen pelo navegador também encerra foco", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    expect(screen.getByRole("button", { name: "Sair do foco" })).toBeVisible();
    fullscreenElement = null;
    fireEvent(document, new Event("fullscreenchange"));
    expect(await screen.findByRole("button", { name: "Modo foco" })).toBeVisible();
  });

  test("sem API fullscreen, foco continua disponível e restaura a interface", async () => {
    Object.defineProperty(document.documentElement, "requestFullscreen", { configurable: true, value: undefined });
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    expect(screen.getByRole("button", { name: "Sair do foco" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));
    expect(screen.getByRole("button", { name: "Modo foco" })).toBeVisible();
  });

  test("desmontar encerra apenas o fullscreen iniciado pelo foco", async () => {
    const view = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    view.unmount();
    expect(exitFullscreen).toHaveBeenCalledOnce();
  });

  test("fullscreen que conclui depois da desmontagem é encerrado", async () => {
    let finish!: () => void;
    requestFullscreen.mockImplementation(() => new Promise<void>(resolve => { finish = () => {
      fullscreenElement = document.documentElement;
      resolve();
    }; }));
    const view = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    view.unmount();
    await act(async () => finish());
    expect(exitFullscreen).toHaveBeenCalledOnce();
  });

  test("erro de cena em foco mantém saída acessível", async () => {
    const view = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    mocks.getScene.mockRejectedValue(new Error("synthetic"));
    await act(async () => { await view.queryClient.refetchQueries({ queryKey: queryKeys.scene(sceneForPlanning.id) }); });
    await screen.findByRole("button", { name: "Tentar novamente" });
    fireEvent.click(screen.getByRole("button", { name: "Sair do foco" }));
    expect(screen.getByRole("button", { name: "Recolher estrutura" })).toBeVisible();
  });

  test("API fullscreen parcial usa fallback e Escape no editor sai do foco", async () => {
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: undefined });
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    const editor = await screen.findByRole("textbox", { name: "Editor de conteúdo" });
    fireEvent.click(screen.getByRole("button", { name: "Modo foco" }));
    expect(requestFullscreen).not.toHaveBeenCalled();
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    editor.parentElement!.appendChild(editable);
    fireEvent.keyDown(editable, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Modo foco" })).toBeVisible();
  });
});

// Regression guard for the fullscreen mocks above: this block declares no fixtures of its own, so
// if the previous describe's afterEach failed to clean up, these globals would still carry its
// mocks here.
describe("global fullscreen properties after BookWorkspace focus mode", () => {
  test("document and documentElement are back to their pre-suite shape", () => {
    expect(Object.getOwnPropertyDescriptor(document, "fullscreenElement")).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(document.documentElement, "requestFullscreen")).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(document, "exitFullscreen")).toBeUndefined();
  });
});

describe("BookWorkspace initial scene selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOutline.mockReset();
    mocks.searchParams = new URLSearchParams();
    window.localStorage.clear();
    mocks.getOutline.mockResolvedValue(outline);
    mocks.getBook.mockResolvedValue(ownedBook);
    mocks.getScene.mockResolvedValue(sceneForPlanning);
    mocks.updateScene.mockResolvedValue(sceneForPlanning);
    mocks.updateSceneContent.mockResolvedValue(sceneForPlanning);
    mocks.deleteScene.mockResolvedValue(undefined);
  });

  test("mostra oito destinos no shell com item ativo acessivel e preserva parametros", async () => {
    mocks.searchParams = new URLSearchParams("sceneId=scene-1&source=library");
    renderWithClient(<BookWorkspace bookId="book-1" />);

    const navigation = screen.getByRole("navigation", { name: "Navegação do livro" });
    const labels = ["Visão geral", "Storyboard", "Kanban", "Cenas", "Personagens", "Localizações", "Itens", "Caderno"];
    expect(Array.from(navigation.querySelectorAll("button")).map((button) => button.textContent?.trim())).toEqual(labels);
    expect(screen.getByRole("button", { name: "Cenas" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: "Personagens" }));
    expect(screen.getByRole("button", { name: "Personagens" })).toHaveAttribute("aria-current", "page");
    expect(mocks.routerPush).toHaveBeenCalledWith("/books/book-1?sceneId=scene-1&source=library&tab=characters", { scroll: false });
  });

  test("reserva o contador e so mostra titulo e total depois do outline autorizado", async () => {
    let resolveOutline!: (value: BookOutline) => void;
    mocks.getOutline.mockReturnValue(new Promise<BookOutline>((resolve) => { resolveOutline = resolve; }));
    renderWithClient(<BookWorkspace bookId="book-1" />);

    const count = screen.getByTestId("book-word-count");
    expect(count).toHaveTextContent("— palavras");
    expect(count).toHaveClass("tabular-nums");
    expect(screen.queryByText("Livro de teste")).not.toBeInTheDocument();

    await act(async () => { resolveOutline({ ...outline, wordCount: 1000000 }); });
    await waitFor(() => expect(count).toHaveTextContent("1.000.000 palavras"));
    expect(within(screen.getByRole("banner")).getByRole("heading", { name: "Livro de teste" })).toBeInTheDocument();
  });

  test("na falha de revalidacao oculta contexto antigo e nao afirma zero palavras", async () => {
    const { queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    expect(await within(screen.getByRole("banner")).findByRole("heading", { name: "Livro de teste" })).toBeInTheDocument();
    expect(screen.getByTestId("book-word-count")).toHaveTextContent("1.200 palavras");

    mocks.getOutline.mockRejectedValue(new Error("network down"));
    await act(async () => { await queryClient.refetchQueries({ queryKey: queryKeys.outline("book-1") }); });

    await waitFor(() => expect(within(screen.getByRole("banner")).queryByRole("heading", { name: "Livro de teste" })).not.toBeInTheDocument());
    expect(screen.getByTestId("book-word-count")).toHaveTextContent("— palavras");
  });

  test("zero confirmado e atualizacao de contagem preservam shell, editor e selecao durante refetch", async () => {
    mocks.getOutline.mockResolvedValue({ ...outline, wordCount: 0 });
    const { queryClient } = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    const editor = await screen.findByRole("textbox", { name: "Editor de conteúdo" });
    const header = screen.getByRole("navigation", { name: "Navegação do livro" }).closest("header");
    const count = screen.getByTestId("book-word-count");
    expect(count).toHaveTextContent("0 palavras");
    editor.focus();
    (editor as HTMLTextAreaElement).setSelectionRange(1, 3);

    let resolveRefresh!: (value: BookOutline) => void;
    mocks.getOutline.mockReturnValue(new Promise<BookOutline>(resolve => { resolveRefresh = resolve; }));
    await act(async () => { void queryClient.refetchQueries({ queryKey: queryKeys.outline("book-1") }); });

    expect(count).toHaveTextContent("0 palavras");
    expect(screen.getByRole("navigation", { name: "Navegação do livro" }).closest("header")).toBe(header);
    expect(screen.getByRole("textbox", { name: "Editor de conteúdo" })).toBe(editor);
    expect(editor).toHaveFocus();

    await act(async () => resolveRefresh({ ...outline, wordCount: 1000000 }));
    await waitFor(() => expect(count).toHaveTextContent("1.000.000 palavras"));
    expect(screen.getByRole("navigation", { name: "Navegação do livro" }).closest("header")).toBe(header);
    expect(screen.getByRole("textbox", { name: "Editor de conteúdo" })).toBe(editor);
    expect(editor).toHaveFocus();
    expect((editor as HTMLTextAreaElement).selectionStart).toBe(1);
    expect((editor as HTMLTextAreaElement).selectionEnd).toBe(3);
  });

  test("breadcrumb so recebe o titulo do outline confirmado e exportacao depende da capability", async () => {
    let resolveBook!: (value: Book) => void;
    mocks.getBook.mockReturnValue(new Promise<Book>(resolve => { resolveBook = resolve; }));
    const { queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    const breadcrumb = screen.getByRole("navigation", { name: "Localização no workspace" });
    expect(await within(breadcrumb).findByRole("heading", { name: "Livro de teste" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar manuscrito" })).not.toBeInTheDocument();

    await act(async () => resolveBook({ ...editorBook, capabilities: ["READ_MANUSCRIPT", "EXPORT_MANUSCRIPT"] }));
    expect(await screen.findByRole("button", { name: "Exportar manuscrito" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exportar manuscrito" }));
    expect(screen.getByRole("button", { name: "Baixar manuscrito" })).toBeInTheDocument();

    mocks.getBook.mockRejectedValue(new Error("access no longer confirmed"));
    await act(async () => { await queryClient.refetchQueries({ queryKey: queryKeys.book("book-1") }); });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Exportar manuscrito" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Baixar manuscrito" })).not.toBeInTheDocument();
  });

  test("carrega a cena inicial sem clicar no outline", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(mocks.getScene).toHaveBeenCalledWith(sceneForPlanning.id);
    expect(mocks.routerReplace).not.toHaveBeenCalled();
  });

  test("atualiza a URL ao selecionar uma cena", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    selectScene();

    expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${sceneForPlanning.id}`, { scroll: false });
  });

  test("remove sceneId da URL ao excluir a cena selecionada", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Excluir cena" }));

    await waitFor(() => {
      expect(mocks.routerReplace).toHaveBeenCalledWith("/books/book-1", { scroll: false });
    });
  });

  test("atualiza a cena selecionada quando sceneId muda na URL", async () => {
    mocks.getOutline.mockResolvedValue(outlineWithAlternateScene);
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    mocks.getScene.mockImplementation((sceneId: string) =>
      Promise.resolve(sceneId === alternateSceneForPlanning.id ? alternateSceneForPlanning : sceneForPlanning)
    );
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();

    mocks.searchParams = new URLSearchParams(`sceneId=${alternateSceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);

    expect(await screen.findByRole("heading", { name: alternateSceneForPlanning.title })).toBeInTheDocument();
    expect(mocks.getScene).toHaveBeenCalledWith(alternateSceneForPlanning.id);
  });

  test("nao remove sceneId valido da URL quando a selecao anterior era de outro livro", async () => {
    const stalePreviousBookScene = {
      ...sceneForPlanning,
      id: "scene-do-livro-anterior",
      title: "Cena do livro anterior",
    };
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    mocks.getScene.mockImplementation((sceneId: string) =>
      Promise.resolve(sceneId === stalePreviousBookScene.id ? stalePreviousBookScene : sceneForPlanning)
    );

    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={stalePreviousBookScene.id} />);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(mocks.getScene).toHaveBeenCalledWith(sceneForPlanning.id);
    expect(mocks.routerReplace).not.toHaveBeenCalledWith("/books/book-1", { scroll: false });
  });

  test("mantém a cena criada enquanto o refetch do outline está pendente", async () => {
    let finishRefetch!: (value: BookOutline) => void;
    const delayed = new Promise<BookOutline>((resolve) => { finishRefetch = resolve; });
    mocks.getOutline.mockResolvedValueOnce(outline).mockReturnValue(delayed);
    mocks.createScene.mockResolvedValue(alternateSceneForPlanning);
    mocks.getScene.mockImplementation((id: string) => Promise.resolve(id === alternateSceneForPlanning.id ? alternateSceneForPlanning : sceneForPlanning));
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" />);
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    await waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false }));
    mocks.searchParams = new URLSearchParams(`sceneId=${alternateSceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" />);
    expect(mocks.routerReplace).not.toHaveBeenCalled();
    expect(await screen.findByRole("heading", { name: alternateSceneForPlanning.title })).toBeInTheDocument();
    await act(async () => { finishRefetch(outlineWithAlternateScene); });
    expect(await screen.findByRole("button", { name: /Cena alternativa.*palavras/ })).toHaveAttribute("aria-current", "location");
    expect(mocks.routerReplace).not.toHaveBeenCalled();
  });

  test("navegação durante refetch da criação permanece selecionada", async () => {
    let finishRefetch!: (value: BookOutline) => void;
    mocks.getOutline.mockResolvedValueOnce(outline).mockReturnValue(new Promise<BookOutline>((resolve) => { finishRefetch = resolve; }));
    mocks.createScene.mockResolvedValue(alternateSceneForPlanning);
    mocks.getScene.mockImplementation((id: string) => Promise.resolve(id === alternateSceneForPlanning.id ? alternateSceneForPlanning : sceneForPlanning));
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" />);
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    await waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false }));
    mocks.searchParams = new URLSearchParams(`sceneId=${alternateSceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`${sceneForPlanning.title}.*palavras`) }));
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" />);
    await act(async () => { finishRefetch(outlineWithAlternateScene); });
    expect(await screen.findByRole("button", { name: new RegExp(`${sceneForPlanning.title}.*palavras`) })).toHaveAttribute("aria-current", "location");
    expect(screen.getByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
  });

  test("resposta tardia da criação não substitui navegação posterior", async () => {
    let finishCreate!: (value: typeof alternateSceneForPlanning) => void;
    mocks.createScene.mockReturnValue(new Promise((resolve) => { finishCreate = resolve; }));
    renderWithClient(<BookWorkspace bookId="book-1" />);
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    fireEvent.click(screen.getByRole("button", { name: "Personagens" }));
    await act(async () => { finishCreate(alternateSceneForPlanning); });
    expect(mocks.routerPush).not.toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false });
    expect(screen.getByRole("heading", { name: "Personagens" })).toBeInTheDocument();
  });

  test("navegação de histórico vence criação mesmo antes da URL ser renderizada", async () => {
    let finishCreate!: (value: typeof alternateSceneForPlanning) => void;
    mocks.createScene.mockReturnValue(new Promise(resolve => { finishCreate = resolve; }));
    renderWithClient(<BookWorkspace bookId="book-1" />);
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    await act(async () => { finishCreate(alternateSceneForPlanning); });
    expect(mocks.routerPush).not.toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false });
  });

  test("confirmação atrasada da URL da primeira criação não cancela a segunda", async () => {
    let finishSecond!: (value: typeof alternateSceneForPlanning) => void;
    mocks.getOutline.mockResolvedValueOnce(outline).mockReturnValue(new Promise<BookOutline>(() => {}));
    mocks.createScene.mockResolvedValueOnce(alternateSceneForPlanning).mockReturnValueOnce(new Promise(resolve => { finishSecond = resolve; }));
    const second = { ...alternateSceneForPlanning, id: "scene-second", title: "Segunda cena" };
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" />);
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    await waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false }));
    fireEvent.change(input, { target: { value: "Segunda cena" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    mocks.searchParams = new URLSearchParams(`sceneId=${alternateSceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" />);
    await act(async () => { finishSecond(second); });
    await waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith("/books/book-1?sceneId=scene-second", { scroll: false }));
  });

  test("URL antiga chegando após a segunda criação não substitui a seleção mais recente", async () => {
    let finishSecond!: (value: typeof alternateSceneForPlanning) => void;
    mocks.getOutline.mockResolvedValueOnce(outline).mockReturnValue(new Promise<BookOutline>(() => {}));
    mocks.createScene.mockResolvedValueOnce(alternateSceneForPlanning).mockReturnValueOnce(new Promise(resolve => { finishSecond = resolve; }));
    const second = { ...alternateSceneForPlanning, id: "scene-second", title: "Segunda cena" };
    mocks.getScene.mockImplementation((id: string) => Promise.resolve(id === second.id ? second : sceneForPlanning));
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" />);
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    await waitFor(() => expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false }));
    fireEvent.change(input, { target: { value: "Segunda cena" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    await act(async () => { finishSecond(second); });
    await screen.findByRole("heading", { name: "Segunda cena" });
    mocks.searchParams = new URLSearchParams(`sceneId=${alternateSceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" />);
    expect(mocks.routerReplace).toHaveBeenCalledWith("/books/book-1?sceneId=scene-second", { scroll: false });
    expect(screen.getByRole("heading", { name: "Segunda cena" })).toBeInTheDocument();
  });

  test("reconcilia o outline quando retorna ao livro antes da criação terminar", async () => {
    let finishCreate!: (value: typeof alternateSceneForPlanning) => void;
    mocks.getOutline.mockResolvedValueOnce(outline).mockResolvedValue(outlineWithAlternateScene);
    mocks.createScene.mockReturnValue(new Promise((resolve) => { finishCreate = resolve; }));
    const { rerender, queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    queryClient.setDefaultOptions({ queries: { staleTime: 10_000, retry: false } });
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    rerender(<></>);
    rerender(<BookWorkspace bookId="book-1" />);
    await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    await act(async () => { finishCreate(alternateSceneForPlanning); });
    expect(await screen.findByRole("button", { name: /Cena alternativa.*palavras/ })).toBeInTheDocument();
    expect(mocks.routerPush).not.toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false });
  });

  test("reconcilia após remontagem e validação da mesma sessão", async () => {
    let finishCreate!: (value: typeof alternateSceneForPlanning) => void;
    mocks.getOutline.mockResolvedValueOnce(outline).mockResolvedValue(outlineWithAlternateScene);
    mocks.createScene.mockReturnValue(new Promise(resolve => { finishCreate = resolve; }));
    const { rerender, queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    queryClient.setDefaultOptions({ queries: { staleTime: 10_000, retry: false } });
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    rerender(<></>);
    rerender(<BookWorkspace bookId="book-1" />);
    await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    const token = beginSessionValidation();
    await act(async () => { finishCreate(alternateSceneForPlanning); });
    await act(async () => { endSessionValidation(token); });
    expect(await screen.findByRole("button", { name: /Cena alternativa.*palavras/ })).toBeInTheDocument();
    expect(mocks.routerPush).not.toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false });
  });

  test("criação de sessão anterior não dispara refetch na nova sessão", async () => {
    let finishCreate!: (value: typeof alternateSceneForPlanning) => void;
    mocks.createScene.mockReturnValue(new Promise((resolve) => { finishCreate = resolve; }));
    const { rerender, queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    queryClient.setDefaultOptions({ queries: { staleTime: 10_000, retry: false } });
    queryClient.setQueryData(SESSION_QUERY_KEY, { draftScope: "session-a" });
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    rerender(<></>);
    queryClient.setQueryData(SESSION_QUERY_KEY, { draftScope: "session-b" });
    rerender(<BookWorkspace bookId="book-1" />);
    await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    const requestsBefore = mocks.getOutline.mock.calls.length;
    await act(async () => { finishCreate(alternateSceneForPlanning); });
    expect(mocks.getOutline).toHaveBeenCalledTimes(requestsBefore);
    expect(mocks.routerPush).not.toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false });
  });

  test("validação de sessão durante criação impede seleção da resposta antiga", async () => {
    let finishCreate!: (value: typeof alternateSceneForPlanning) => void;
    mocks.getOutline.mockResolvedValueOnce(outline).mockResolvedValue(outlineWithAlternateScene);
    mocks.createScene.mockReturnValue(new Promise((resolve) => { finishCreate = resolve; }));
    renderWithClient(<BookWorkspace bookId="book-1" />);
    const input = await screen.findByRole("textbox", { name: "Nova cena em Capitulo 1" });
    fireEvent.change(input, { target: { value: "Cena alternativa" } });
    fireEvent.click(screen.getByRole("button", { name: "Cena" }));
    const token = beginSessionValidation();
    await act(async () => { finishCreate(alternateSceneForPlanning); });
    expect(mocks.getOutline).toHaveBeenCalledTimes(1);
    await act(async () => { endSessionValidation(token); });
    expect(await screen.findByRole("button", { name: /Cena alternativa.*palavras/ })).toBeInTheDocument();
    expect(mocks.routerPush).not.toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, { scroll: false });
  });

  test("limpa sceneId invalido da URL depois que o outline carrega", async () => {
    mocks.searchParams = new URLSearchParams("sceneId=scene-inexistente");
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId="scene-inexistente" />);

    await waitFor(() => {
      expect(mocks.routerReplace).toHaveBeenCalledWith("/books/book-1", { scroll: false });
    });
    expect(await screen.findByText("Selecione uma cena")).toBeInTheDocument();
  });

  test("seleção repetida não impede validação se a cena desaparece", async () => {
    const { rerender, queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    const scene = await screen.findByRole("button", { name: new RegExp(`${sceneForPlanning.title}.*palavras`) });
    fireEvent.click(scene);
    fireEvent.click(scene);
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" />);
    act(() => queryClient.setQueryData(queryKeys.outline("book-1"), {
      ...outline,
      sections: outline.sections.map(section => ({ ...section, chapters: section.chapters.map(chapter => ({ ...chapter, scenes: [] })) })),
    }));
    await waitFor(() => expect(mocks.routerReplace).toHaveBeenCalledWith("/books/book-1", { scroll: false }));
  });

  test("limpa novamente o mesmo sceneId invalido apos URL sem sceneId e ainda aceita sceneId valido", async () => {
    mocks.searchParams = new URLSearchParams("sceneId=scene-inexistente");
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId="scene-inexistente" />);

    await waitFor(() => {
      expect(mocks.routerReplace).toHaveBeenCalledTimes(1);
    });
    expect(mocks.routerReplace).toHaveBeenLastCalledWith("/books/book-1", { scroll: false });

    mocks.searchParams = new URLSearchParams();
    rerender(<BookWorkspace bookId="book-1" initialSceneId="scene-inexistente" />);

    await screen.findByText("Selecione uma cena");

    mocks.searchParams = new URLSearchParams("sceneId=scene-inexistente");
    rerender(<BookWorkspace bookId="book-1" initialSceneId="scene-inexistente" />);

    await waitFor(() => {
      expect(mocks.routerReplace).toHaveBeenCalledTimes(2);
    });
    expect(mocks.routerReplace).toHaveBeenLastCalledWith("/books/book-1", { scroll: false });

    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" initialSceneId="scene-inexistente" />);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(mocks.getScene).toHaveBeenCalledWith(sceneForPlanning.id);
  });

  test("nao seleciona sceneId que nao pertence ao outline do livro", async () => {
    mocks.searchParams = new URLSearchParams("sceneId=scene-de-outro-livro");
    renderWithClient(<BookWorkspace bookId="book-1" initialSceneId="scene-de-outro-livro" />);

    await waitFor(() => {
      expect(mocks.routerReplace).toHaveBeenCalledWith("/books/book-1", { scroll: false });
    });
    expect(screen.queryByRole("heading", { name: sceneForPlanning.title })).not.toBeInTheDocument();
  });

  test("limpa a selecao quando sceneId e removido da URL", async () => {
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();

    mocks.searchParams = new URLSearchParams();
    rerender(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);

    expect(await screen.findByText("Selecione uma cena")).toBeInTheDocument();
  });

  test("mantem a selecao vazia quando nao ha cena inicial", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Selecione uma cena")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: sceneForPlanning.title })).not.toBeInTheDocument();
    expect(mocks.getScene).not.toHaveBeenCalled();
  });

  test("abre cena do dashboard no editor e atualiza a URL", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Vis.o geral/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Abrir cena do dashboard" }));

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByText("Livro")).toBeInTheDocument();
    expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${sceneForPlanning.id}`, { scroll: false });
  });

  test("abre cena do storyboard no editor e atualiza a URL", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Storyboard" }));
    expect(await screen.findByRole("heading", { name: "Storyboard" })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: `Abrir cena ${sceneForPlanning.title}` })[0]);

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByText("Livro")).toBeInTheDocument();
    expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${sceneForPlanning.id}`, { scroll: false });
  });

  test("abre cena do kanban no editor e atualiza a URL", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
    expect(await screen.findByRole("heading", { name: "Kanban" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: `Abrir cena ${sceneForPlanning.title}` }));

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByText("Livro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir planejamento da cena" })).toHaveAttribute("aria-expanded", "false");
    expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${sceneForPlanning.id}`, { scroll: false });
  });

  test("abre planejamento a partir do kanban bloqueado e atualiza a URL", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
    expect(await screen.findByRole("heading", { name: "Kanban" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(`Status de ${sceneForPlanning.title}`), { target: { value: "PLANNED" } });
    expect(screen.getByRole("dialog", { name: "Planejamento incompleto" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir planejamento" }));

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByText("Livro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recolher planejamento da cena" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Objetivo")).toBeInTheDocument();
    expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${sceneForPlanning.id}`, { scroll: false });
  });

  test("nao reaplica pedido antigo de planejamento ao selecionar outra cena normalmente", async () => {
    mocks.getOutline.mockResolvedValue(outlineWithAlternateScene);
    mocks.getScene.mockImplementation((sceneId: string) =>
      Promise.resolve(sceneId === alternateSceneForPlanning.id ? alternateSceneForPlanning : sceneForPlanning)
    );
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
    expect(await screen.findByRole("heading", { name: "Kanban" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(`Status de ${sceneForPlanning.title}`), { target: { value: "PLANNED" } });
    fireEvent.click(screen.getByRole("button", { name: "Abrir planejamento" }));

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recolher planejamento da cena" }));
    expect(screen.getByRole("button", { name: "Expandir planejamento da cena" })).toHaveAttribute("aria-expanded", "false");

    const alternateSceneRow = screen.getByText(alternateSceneForPlanning.title).closest("button");
    expect(alternateSceneRow).not.toBeNull();
    fireEvent.click(alternateSceneRow as HTMLButtonElement);

    expect(await screen.findByRole("heading", { name: alternateSceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expandir planejamento da cena" })).toHaveAttribute("aria-expanded", "false");
    expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, {
      scroll: false,
    });
  });

  test("novo pedido do kanban ainda abre planejamento para outra cena", async () => {
    mocks.getOutline.mockResolvedValue(outlineWithAlternateScene);
    mocks.getScene.mockImplementation((sceneId: string) =>
      Promise.resolve(sceneId === alternateSceneForPlanning.id ? alternateSceneForPlanning : sceneForPlanning)
    );
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
    expect(await screen.findByRole("heading", { name: "Kanban" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(`Status de ${sceneForPlanning.title}`), { target: { value: "PLANNED" } });
    fireEvent.click(screen.getByRole("button", { name: "Abrir planejamento" }));

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recolher planejamento da cena" }));

    fireEvent.click(screen.getByRole("button", { name: "Kanban" }));
    expect(await screen.findByRole("heading", { name: "Kanban" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(`Status de ${alternateSceneForPlanning.title}`), { target: { value: "PLANNED" } });
    fireEvent.click(screen.getByRole("button", { name: "Abrir planejamento" }));

    expect(await screen.findByRole("heading", { name: alternateSceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recolher planejamento da cena" })).toHaveAttribute("aria-expanded", "true");
    expect(mocks.routerPush).toHaveBeenCalledWith(`/books/book-1?sceneId=${alternateSceneForPlanning.id}`, {
      scroll: false,
    });
  });

  test("abre abas de entidades a partir do dashboard", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    fireEvent.click(screen.getByRole("button", { name: /Vis.o geral/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Ver em Personagens" }));
    expect(await screen.findByRole("heading", { name: "Personagens" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Vis.o geral/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Ver em Localizações" }));
    expect(await screen.findByRole("heading", { name: "Localizações" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Vis.o geral/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Ver em Itens" }));
    expect(await screen.findByRole("heading", { name: "Itens" })).toBeInTheDocument();
  });

  test("mostra a aba Caderno e abre o painel de notas", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Caderno" }));

    expect(await screen.findByRole("heading", { name: "Caderno" })).toBeInTheDocument();
  });

  test("restaura a aba do link direto apos montagem ou refresh sem depender de localStorage", async () => {
    mocks.searchParams = new URLSearchParams("tab=locations");
    renderWithClient(<BookWorkspace bookId="book-1" />);
    expect(await screen.findByRole("heading", { name: "Localizações" })).toBeInTheDocument();
    expect(mocks.routerPush).not.toHaveBeenCalled();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
  });

  test("trocar a aba cria historico navegavel e conserva sceneId da URL", async () => {
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    const { rerender } = renderWithClient(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);

    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Caderno" }));
    expect(screen.getByRole("heading", { name: "Caderno" })).toBeInTheDocument();
    expect(mocks.routerPush).toHaveBeenLastCalledWith(
      `/books/book-1?sceneId=${sceneForPlanning.id}&tab=notebook`,
      { scroll: false }
    );

    // Simulate browser Back to the original URL. The mounted workspace must reconcile
    // navigation state rather than keep the last clicked tab.
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}`);
    rerender(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();

    // Browser Forward to a different tab must restore that same tab.
    mocks.searchParams = new URLSearchParams(`sceneId=${sceneForPlanning.id}&tab=notebook`);
    rerender(<BookWorkspace bookId="book-1" initialSceneId={sceneForPlanning.id} />);
    expect(await screen.findByRole("heading", { name: "Caderno" })).toBeInTheDocument();
  });

  test("aba desconhecida usa Cenas sem exibir componente nao autorizado", async () => {
    mocks.searchParams = new URLSearchParams("tab=modo-nao-existente");
    renderWithClient(<BookWorkspace bookId="book-1" />);
    expect(await screen.findByText("Selecione uma cena")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Caderno" })).not.toBeInTheDocument();
  });

  test("abrir cena a partir de aba diferente remove tab e cria entrada de historico", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);
    await screen.findByText("Livro");
    fireEvent.click(screen.getByRole("button", { name: "Storyboard" }));
    fireEvent.click(screen.getAllByRole("button", { name: `Abrir cena ${sceneForPlanning.title}` })[0]);
    expect(mocks.routerPush).toHaveBeenLastCalledWith(
      `/books/book-1?sceneId=${sceneForPlanning.id}`,
      { scroll: false }
    );
  });

  test("carregamento local do outline mantém cabeçalho e navegação utilizáveis", async () => {
    let resolveOutline!: (value: BookOutline) => void;
    mocks.getOutline.mockImplementation(() => new Promise<BookOutline>((resolve) => {
      resolveOutline = resolve;
    }));

    renderWithClient(<BookWorkspace bookId="book-1" />);
    expect(screen.getByRole("complementary", { name: "Esboço do livro" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Caderno" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Workspace" })).toHaveAttribute("href", "/library");

    fireEvent.click(screen.getByRole("button", { name: "Caderno" }));
    expect(await screen.findByRole("heading", { name: "Caderno" })).toBeInTheDocument();

    await act(async () => resolveOutline(outline));
    expect(screen.getByRole("heading", { name: "Caderno" })).toBeInTheDocument();
  });

  test("erro do outline permanece local e oferece retry sem recarregar o workspace", async () => {
    mocks.getOutline.mockRejectedValueOnce(new Error("temporarily unavailable")).mockResolvedValueOnce(outline);
    renderWithClient(<BookWorkspace bookId="book-1" />);

    const retry = await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar o outline");
    expect(screen.getByRole("button", { name: "Cenas" })).toBeEnabled();
    fireEvent.click(retry);

    expect(await screen.findByText(sceneForPlanning.title)).toBeInTheDocument();
    expect(mocks.getOutline).toHaveBeenCalledTimes(2);
  });

  test("refetch falho não continua exibindo o título privado em cache", async () => {
    const { queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    expect((await screen.findAllByRole("heading", { name: "Livro de teste" })).length).toBeGreaterThan(0);

    // Force every refetch to fail until the error is rendered. A single-use rejection
    // can be consumed by another mounted observer before the assertion runs.
    mocks.getOutline.mockRejectedValue(new Error("access or network failed"));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: queryKeys.outline("book-1") }).catch(() => undefined);
    });

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Livro indisponível" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("heading", { name: "Livro de teste" })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar o outline");
  });

  test("refetch de outline válido mantém a árvore e o botão de cena montados", async () => {
    const { queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    const row = (await screen.findByText(sceneForPlanning.title)).closest("button");
    expect(row).not.toBeNull();

    let resolveRefresh!: (value: BookOutline) => void;
    mocks.getOutline.mockImplementation(() => new Promise<BookOutline>((resolve) => {
      resolveRefresh = resolve;
    }));
    await act(async () => {
      void queryClient.refetchQueries({ queryKey: queryKeys.outline("book-1") });
    });
    expect(screen.getByText(sceneForPlanning.title).closest("button")).toBe(row);
    expect(screen.queryByText("Carregando outline...")).not.toBeInTheDocument();

    await act(async () => resolveRefresh(outline));
    await waitFor(() => expect(screen.getByText(sceneForPlanning.title).closest("button")).toBe(row));
  });
    mocks.getOutline.mockReset();
});

describe("BookWorkspace sem capabilities de estrutura e conteudo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.searchParams = new URLSearchParams();
    window.localStorage.clear();
    mocks.getOutline.mockResolvedValue(outline);
    mocks.getBook.mockResolvedValue(editorBook);
    mocks.getScene.mockResolvedValue({ ...sceneForPlanning, canEditContent: false });
    mocks.updateScene.mockResolvedValue(sceneForPlanning);
    mocks.updateSceneContent.mockResolvedValue(sceneForPlanning);
    mocks.deleteScene.mockResolvedValue(undefined);
  });

  test("capabilities permitem export e analise independentemente do relationship", async () => {
    mocks.getBook.mockResolvedValue({ ...editorBook, capabilities: ["READ_MANUSCRIPT", "EXPORT_MANUSCRIPT", "EXPORT_NOTEBOOK", "REQUEST_SCENE_AI_ANALYSIS"] });
    renderWithClient(<BookWorkspace bookId="book-1" />);
    expect(await screen.findByRole("button", { name: "Exportar manuscrito" })).toBeInTheDocument();
    selectScene();
    expect(await screen.findByRole("button", { name: "Expandir análise com IA" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Caderno" }));
    expect(await screen.findByRole("heading", { name: "Caderno" })).toHaveAttribute("data-can-export", "true");
  });

  test("perda das capabilities desmonta analise e exportacao previamente abertos", async () => {
    mocks.getBook.mockResolvedValue({ ...ownedBook, capabilities: ["READ_MANUSCRIPT", "EXPORT_MANUSCRIPT", "REQUEST_SCENE_AI_ANALYSIS"] });
    const { queryClient } = renderWithClient(<BookWorkspace bookId="book-1" />);
    expect(await screen.findByRole("button", { name: "Exportar manuscrito" })).toBeInTheDocument();
    selectScene();
    fireEvent.click(await screen.findByRole("button", { name: "Expandir análise com IA" }));
    expect(screen.getByRole("button", { name: "Analisar com IA" })).toBeInTheDocument();
    act(() => { queryClient.setQueryData(queryKeys.book("book-1"), { ...ownedBook, capabilities: ["READ_MANUSCRIPT"] }); });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Exportar manuscrito" })).not.toBeInTheDocument();
  });

  test("export e analise seguem somente as capabilities retornadas", async () => {
    mocks.getBook.mockResolvedValue({ ...ownedBook, capabilities: ["READ_MANUSCRIPT"] });
    renderWithClient(<BookWorkspace bookId="book-1" />);
    expect(await screen.findByText("Livro")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar manuscrito" })).not.toBeInTheDocument();
    selectScene();
    await screen.findByRole("heading", { name: sceneForPlanning.title });
    expect(screen.queryByRole("button", { name: "Expandir análise com IA" })).not.toBeInTheDocument();
  });

  test("o outline vira leitura sem acoes de estrutura", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();
    expect(screen.getByText(sceneForPlanning.title)).toBeInTheDocument();

    expect(screen.getByText(/Somente leitura: voc. n.o altera a estrutura deste livro/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Nova seção" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar manuscrito" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Novo cap.tulo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Nova cena/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reordenar se..o/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reordenar cena/ })).not.toBeInTheDocument();
  });

  test("o editor da cena abre somente leitura e sem acoes proibidas", async () => {
    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();
    selectScene();

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getAllByText("Somente leitura").length).toBeGreaterThan(0);
    expect(screen.getByText(/n.o autoriza voc. a alterar o conte.do desta cena/)).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: /Salvar conte.do/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar cena" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir cena" })).not.toBeInTheDocument();

    // The metadata still shows; it is the writing that is withheld, not the reading.
    expect(screen.getByLabelText("Título")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Status")).toBeDisabled();
  });
});

function selectScene() {
  const sceneRow = screen.getByText(sceneForPlanning.title).closest("button");
  expect(sceneRow).not.toBeNull();
  fireEvent.click(sceneRow as HTMLButtonElement);
}

describe("BookWorkspace com elegibilidade de conteudo sem autoridade sobre a cena", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOutline.mockReset();
    mocks.searchParams = new URLSearchParams();
    window.localStorage.clear();
    mocks.getOutline.mockResolvedValue(outline);
    mocks.getBook.mockResolvedValue(authorBook);
    mocks.updateScene.mockResolvedValue(sceneForPlanning);
    mocks.updateSceneContent.mockResolvedValue(sceneForPlanning);
    mocks.deleteScene.mockResolvedValue(undefined);
  });

  test("a cena que o servidor projeta como nao editavel abre somente leitura", async () => {
    mocks.getScene.mockResolvedValue({ ...sceneForPlanning, canEditContent: false });

    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();
    selectScene();

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    // The browser must not read the book-scoped eligibility as permission and offer a save the
    // backend always refuses.
    expect(screen.queryByRole("button", { name: /Salvar conte.do/ })).not.toBeInTheDocument();
    expect(screen.getByText(/n.o autoriza voc. a alterar o conte.do desta cena/)).toBeInTheDocument();
  });

  // Control: the decision follows the server for the very same role, so it is the projection being
  // read and not the role being guessed at.
  test("a mesma cena projetada como editavel abre para escrita", async () => {
    mocks.getScene.mockResolvedValue({ ...sceneForPlanning, canEditContent: true });

    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();
    selectScene();

    expect(await screen.findByRole("heading", { name: sceneForPlanning.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar conte.do/ })).toBeInTheDocument();
  });
});

describe("BookWorkspace quando as capabilities nao carregam", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOutline.mockReset();
    mocks.searchParams = new URLSearchParams();
    window.localStorage.clear();
    mocks.getOutline.mockResolvedValue(outline);
    mocks.getScene.mockResolvedValue(sceneForPlanning);
  });

  test("uma falha de getBook aparece como erro com nova tentativa, nao como negacao de acesso", async () => {
    mocks.getBook.mockRejectedValue(new Error("network down"));

    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();

    // A failure is not an answer about what this user may do: saying "you do not change this book"
    // would report a transport problem as an authorization decision.
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/n.o foi poss.vel carregar suas permiss.es/i);
    expect(screen.getByRole("button", { name: /Tentar novamente/ })).toBeInTheDocument();
    expect(screen.queryByText(/Somente leitura: voc. n.o altera a estrutura deste livro/)).not.toBeInTheDocument();
    // Still conservative while it is unknown: no structure control is offered.
    expect(screen.queryByRole("textbox", { name: "Nova seção" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar manuscrito" })).not.toBeInTheDocument();
  });

  test("a nova tentativa recarrega as capabilities e devolve os controles", async () => {
    mocks.getBook.mockRejectedValueOnce(new Error("network down")).mockResolvedValue(ownedBook);

    renderWithClient(<BookWorkspace bookId="book-1" />);

    fireEvent.click(await screen.findByRole("button", { name: /Tentar novamente/ }));

    expect(await screen.findByRole("textbox", { name: "Nova seção" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  // Control: while the answer is merely on its way, the surface stays quiet and conservative instead
  // of announcing a failure that has not happened.
  test("enquanto as capabilities carregam nao ha erro nem controles de estrutura", async () => {
    mocks.getBook.mockImplementation(() => new Promise(() => undefined));

    renderWithClient(<BookWorkspace bookId="book-1" />);

    expect(await screen.findByText("Livro")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Nova seção" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exportar manuscrito" })).not.toBeInTheDocument();
  });
});
