import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { clearDrafts } from "@/features/scenes/drafts/draft-store";
import { ApiError } from "@/lib/api/client";
import { SESSION_QUERY_KEY } from "@/features/auth/session-query-key";
import { act, fireEvent, render as testingRender, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { CharactersPanel } from "@/features/characters/components/characters-panel";
import type { CharacterResponse } from "@/features/characters/types";
import { ItemsPanel } from "@/features/items/components/items-panel";
import type { ItemResponse } from "@/features/items/types";
import { LocationsPanel } from "@/features/locations/components/locations-panel";
import type { LocationResponse } from "@/features/locations/types";

function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_QUERY_KEY, { draftScope: "scope-a" });
  return testingRender(ui, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}

function activeForm() {
  const dialog = screen.queryByRole("dialog");
  return dialog ? within(dialog) : screen;
}

const hooks = vi.hoisted(() => ({
  useCharacters: vi.fn(),
  useCreateCharacter: vi.fn(),
  useUpdateCharacter: vi.fn(),
  useDeleteCharacter: vi.fn(),
  useLocations: vi.fn(),
  useCreateLocation: vi.fn(),
  useUpdateLocation: vi.fn(),
  useDeleteLocation: vi.fn(),
  useItems: vi.fn(),
  useCreateItem: vi.fn(),
  useUpdateItem: vi.fn(),
  useDeleteItem: vi.fn(),
}));

vi.mock("@/features/characters/api/characters-hooks", () => ({
  useCharacters: hooks.useCharacters,
  useCreateCharacter: hooks.useCreateCharacter,
  useUpdateCharacter: hooks.useUpdateCharacter,
  useDeleteCharacter: hooks.useDeleteCharacter,
}));

vi.mock("@/features/locations/api/locations-hooks", () => ({
  useLocations: hooks.useLocations,
  useCreateLocation: hooks.useCreateLocation,
  useUpdateLocation: hooks.useUpdateLocation,
  useDeleteLocation: hooks.useDeleteLocation,
}));

vi.mock("@/features/items/api/items-hooks", () => ({
  useItems: hooks.useItems,
  useCreateItem: hooks.useCreateItem,
  useUpdateItem: hooks.useUpdateItem,
  useDeleteItem: hooks.useDeleteItem,
}));

const character: CharacterResponse = {
  id: "character-1",
  bookId: "book-1",
  name: "Alice",
  nickname: "Ali",
  age: 31,
  sex: "F",
  narrativeFunction: "Protagonista",
  goal: "Encontrar a chave",
  conflict: "Medo de falhar",
  arc: "Aprender a confiar",
  physicalDescription: "Cabelos escuros",
  personality: "Curiosa",
  biography: "Cartógrafa",
  notes: "Carrega um mapa",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const location: LocationResponse = {
  id: "location-1",
  bookId: "book-1",
  name: "Torre",
  type: "Ruína",
  description: "Uma torre no penhasco",
  historyContext: "Foi abandonada",
  narrativeImportance: "Guarda a chave",
  notes: "Acesso pela maré baixa",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const item: ItemResponse = {
  id: "item-1",
  bookId: "book-1",
  name: "Chave",
  type: "Artefato",
  description: "Chave de bronze",
  origin: "Torre",
  currentOwnerCharacterId: character.id,
  currentOwnerCharacter: { id: character.id, name: character.name, nickname: character.nickname },
  narrativeImportance: "Abre o arquivo",
  notes: "Tem uma inscrição",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function query<T>(data: T) {
  return { data, isLoading: false, isError: false };
}

function mutation() {
  return {
    mutate: vi.fn(),
    reset: vi.fn(),
    error: null,
    isPending: false,
    variables: undefined,
  };
}

describe("narrative entity panels", () => {
  let characterCreate: ReturnType<typeof mutation>;
  let characterUpdate: ReturnType<typeof mutation>;
  let characterDelete: ReturnType<typeof mutation>;
  let locationCreate: ReturnType<typeof mutation>;
  let locationUpdate: ReturnType<typeof mutation>;
  let locationDelete: ReturnType<typeof mutation>;
  let itemCreate: ReturnType<typeof mutation>;
  let itemUpdate: ReturnType<typeof mutation>;
  let itemDelete: ReturnType<typeof mutation>;

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    clearDrafts();
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);

    characterCreate = mutation();
    characterUpdate = mutation();
    characterDelete = mutation();
    locationCreate = mutation();
    locationUpdate = mutation();
    locationDelete = mutation();
    itemCreate = mutation();
    itemUpdate = mutation();
    itemDelete = mutation();

    hooks.useCharacters.mockReturnValue(query([character]));
    hooks.useCreateCharacter.mockReturnValue(characterCreate);
    hooks.useUpdateCharacter.mockReturnValue(characterUpdate);
    hooks.useDeleteCharacter.mockReturnValue(characterDelete);
    hooks.useLocations.mockReturnValue(query([location]));
    hooks.useCreateLocation.mockReturnValue(locationCreate);
    hooks.useUpdateLocation.mockReturnValue(locationUpdate);
    hooks.useDeleteLocation.mockReturnValue(locationDelete);
    hooks.useItems.mockReturnValue(query([item]));
    hooks.useCreateItem.mockReturnValue(itemCreate);
    hooks.useUpdateItem.mockReturnValue(itemUpdate);
    hooks.useDeleteItem.mockReturnValue(itemDelete);
  });

  test.each([
    ["location", () => <LocationsPanel bookId="book-1" />, location, hooks.useLocations, () => locationDelete],
    ["item", () => <ItemsPanel bookId="book-1" />, item, hooks.useItems, () => itemDelete],
  ] as const)("blocks editing the %s being deleted and restores it if deletion fails", (_kind, panel, entity, useQuery, getDelete) => {
    const other = { ...entity, id: "other", name: "Outra ficha" };
    useQuery.mockReturnValue(query([entity, other]));
    const view = render(panel());
    expect(screen.getByRole("button", { name: `Selecionar ${entity.name}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Selecionar Outra ficha" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Ações de ${entity.name}` })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ações de Outra ficha" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: `Selecionar ${entity.name}` }));
    fireEvent.click(screen.getByRole("button", { name: `Ações de ${entity.name}` }));
    fireEvent.click(screen.getByRole("button", { name: `Excluir ${entity.name}` }));
    Object.assign(getDelete(), { isPending: true, variables: entity.id });
    view.rerender(panel());
    expect(screen.getByLabelText("Nome")).toBeDisabled();
    expect(screen.getByRole("button", { name: `Selecionar ${entity.name}` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `Selecionar ${entity.name}` })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar Outra ficha" }));
    expect(screen.getByLabelText("Nome")).toHaveValue("Outra ficha");
    fireEvent.click(screen.getByRole("button", { name: `Selecionar ${entity.name}` }));
    expect(screen.getByLabelText("Nome")).toHaveValue("Outra ficha");
    Object.assign(getDelete(), { isPending: false, variables: undefined });
    view.rerender(panel());
    fireEvent.click(screen.getByRole("button", { name: `Selecionar ${entity.name}` }));
    expect(screen.getByLabelText("Nome")).toBeEnabled();
    expect(screen.getByLabelText("Nome")).toHaveValue(entity.name);
  });

  test.each([
    ["location", () => <LocationsPanel bookId="book-1" />, location, hooks.useLocations, () => locationDelete],
    ["item", () => <ItemsPanel bookId="book-1" />, item, hooks.useItems, () => itemDelete],
  ] as const)("keeps a different selection after a pending %s deletion", (_kind, panel, entity, useQuery, getDelete) => {
    const other = { ...entity, id: "other", name: "Outra ficha" };
    useQuery.mockReturnValue(query([entity, other]));
    render(panel());
    fireEvent.click(screen.getByRole("button", { name: `Ações de ${entity.name}` }));
    fireEvent.click(within(screen.getByRole("button", { name: `Selecionar ${entity.name}` }).closest("li")!).getByRole("button", { name: /^Excluir/ }));
    const options = getDelete().mutate.mock.calls[0][1];
    fireEvent.click(screen.getByRole("button", { name: "Selecionar Outra ficha" }));
    act(() => options.onSuccess());
    expect(screen.getByLabelText("Nome")).toHaveValue("Outra ficha");
  });

  test.each([
    ["location", () => <LocationsPanel bookId="book-1" />, location, hooks.useLocations, () => locationDelete],
    ["item", () => <ItemsPanel bookId="book-1" />, item, hooks.useItems, () => itemDelete],
  ] as const)("preserves the selected %s draft when another entry is deleted", (_kind, panel, entity, useQuery, getDelete) => {
    const other = { ...entity, id: "other", name: "Outra ficha" };
    useQuery.mockReturnValue(query([entity, other]));
    const view = render(panel());
    fireEvent.click(screen.getByRole("button", { name: `Selecionar ${entity.name}` }));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    try {
      fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Rascunho em memória" } });
      fireEvent.click(screen.getByRole("button", { name: "Ações de Outra ficha" }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir Outra ficha" }));
      act(() => getDelete().mutate.mock.calls[0][1].onSuccess());
      expect(screen.getByLabelText("Nome")).toHaveValue("Rascunho em memória");
      expect(screen.getByText(/não foi possível guardar o rascunho/i)).toBeInTheDocument();
      view.unmount();
      render(panel());
      expect(screen.getByLabelText("Nome")).toHaveValue("Rascunho em memória");
    } finally {
      write.mockRestore();
    }
  });

  test("creates, validates, edits, and deletes characters", () => {
    characterCreate.mutate.mockImplementation((payload, options) =>
      options.onSuccess({ ...character, id: "character-2", ...payload }),
    );
    characterUpdate.mutate.mockImplementation((variables, options) =>
      options.onSuccess({ ...character, ...variables.payload }),
    );

    render(<CharactersPanel bookId="book-1" />);

    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("31 anos")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Selecionar Alice/ }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Alice Silva" } });
    fireEvent.change(screen.getByLabelText("Idade"), { target: { value: "32" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(characterUpdate.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        characterId: character.id,
        payload: expect.objectContaining({ name: "Alice Silva", age: 32 }),
      }),
      expect.any(Object),
    );

    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Criar personagem" }).at(-1)!);
    expect(screen.getByText("Informe o nome do personagem.")).toBeInTheDocument();
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("Nome"), { target: { value: "  Bruno  " } });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Apelido (opcional)"), { target: { value: " B " } });
    fireEvent.change(dialog.getByLabelText(/Fun/), { target: { value: "Aliado" } });
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Criar personagem" }).at(-1)!);

    expect(characterCreate.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Bruno", nickname: "B", narrativeFunction: "Aliado" }),
      expect.any(Object),
    );

    fireEvent.click(screen.getByRole("button", { name: "Ações de Alice" }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
    expect(characterDelete.mutate).toHaveBeenCalledWith(character.id, expect.any(Object));
  });

  test("creates, edits, and deletes locations", () => {
    locationCreate.mutate.mockImplementation((payload, options) =>
      options.onSuccess({ ...location, id: "location-2", ...payload }),
    );
    locationUpdate.mutate.mockImplementation((variables, options) =>
      options.onSuccess({ ...location, ...variables.payload }),
    );

    render(<LocationsPanel bookId="book-1" />);

    expect(screen.getByText("Torre")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Selecionar (Torre|Chave)$/ }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Torre Norte" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar localiza/ }));
    expect(locationUpdate.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ locationId: location.id }),
      expect.any(Object),
    );

    fireEvent.click(screen.getByRole("button", { name: /Nova localiza/ }));
    fireEvent.click(screen.getByRole("button", { name: /Criar localiza/ }));
    expect(screen.getByText(/Informe o nome da localiza/)).toBeInTheDocument();
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "  Porto  " } });
    fireEvent.change(activeForm().getByLabelText("Tipo"), { target: { value: " Cidade " } });
    fireEvent.click(activeForm().getByRole("tab", { name: "Narrativa" }));
    fireEvent.change(activeForm().getByLabelText(/Descri/), { target: { value: "Mar aberto" } });
    fireEvent.change(activeForm().getByLabelText(/Contexto/), { target: { value: "Antigo" } });
    fireEvent.change(activeForm().getByLabelText(/Import.ncia narrativa/), { target: { value: "Partida" } });
    fireEvent.click(activeForm().getByRole("tab", { name: "Notas" }));
    fireEvent.change(activeForm().getByRole("textbox", { name: "Notas" }), { target: { value: "Ventos fortes" } });
    fireEvent.click(screen.getByRole("button", { name: /Criar localiza/ }));
    expect(locationCreate.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Porto", type: "Cidade" }),
      expect.any(Object),
    );

    fireEvent.click(screen.getByRole("button", { name: "Ações de Torre" }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir Torre" }));
    expect(locationDelete.mutate).toHaveBeenCalledWith(location.id, expect.any(Object));
  });

  test.each([
    ["erro de rede", { data: undefined, isLoading: false, isError: true }],
    ["lista parcial", query([{ ...character, id: "other", name: "Outra" }])],
  ])("preserves and displays the confirmed owner with %s", (_scenario, charactersQuery) => {
    hooks.useCharacters.mockReturnValue(charactersQuery);
    render(<ItemsPanel bookId="book-1" />);
    expect(screen.getByRole("button", { name: "Selecionar Chave" })).toHaveAccessibleDescription(/Alice/);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar Chave" }));
    const select = screen.getByLabelText("Dono atual") as HTMLSelectElement;
    expect(select).toHaveValue(character.id);
    expect(within(select).getByRole("option", { name: "Alice" })).toHaveValue(character.id);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Chave antiga" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    expect(itemUpdate.mutate).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ currentOwnerCharacterId: character.id }) }), expect.anything());
  });

  test.each([null, { id: "unrelated", name: "Nome incorreto", nickname: null }])("keeps an unresolved owner distinct from no owner when summary is %s", (summary) => {
    hooks.useCharacters.mockReturnValue(query([]));
    hooks.useItems.mockReturnValue(query([{ ...item, currentOwnerCharacter: summary }]));
    render(<ItemsPanel bookId="book-1" />);
    expect(screen.getByRole("button", { name: "Selecionar Chave" })).toHaveAccessibleDescription(/Dono indisponível no momento/);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar Chave" }));
    const select = screen.getByLabelText("Dono atual");
    expect(select).toHaveValue(character.id);
    expect(within(select).getByRole("option", { name: "Dono indisponível no momento" })).toHaveValue(character.id);
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    expect(itemUpdate.mutate).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ currentOwnerCharacterId: character.id }) }), expect.anything());
  });

  test("retains an explicit owner removal when the character query recovers", () => {
    hooks.useCharacters.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    const view = render(<ItemsPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar Chave" }));
    fireEvent.change(screen.getByLabelText("Dono atual"), { target: { value: "" } });
    hooks.useCharacters.mockReturnValue(query([character]));
    view.rerender(<ItemsPanel bookId="book-1" />);
    expect(screen.getByLabelText("Dono atual")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    expect(itemUpdate.mutate).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ currentOwnerCharacterId: null }) }), expect.anything());
  });

  test("shows no owner for an item without a relationship", () => {
    hooks.useCharacters.mockReturnValue(query([]));
    hooks.useItems.mockReturnValue(query([{ ...item, currentOwnerCharacterId: null, currentOwnerCharacter: null }]));
    render(<ItemsPanel bookId="book-1" />);
    expect(screen.getByRole("button", { name: "Selecionar Chave" })).not.toHaveAccessibleDescription(/Dono/);
    fireEvent.click(screen.getByRole("button", { name: "Selecionar Chave" }));
    expect(screen.getByLabelText("Dono atual")).toHaveValue("");
    expect((screen.getByRole("option", { name: "Nenhum dono" }) as HTMLOptionElement).selected).toBe(true);
  });

  test("creates, edits, and deletes items with an owner", () => {
    itemCreate.mutate.mockImplementation((payload, options) =>
      options.onSuccess({ ...item, id: "item-2", ...payload }),
    );
    itemUpdate.mutate.mockImplementation((variables, options) => options.onSuccess({ ...item, ...variables.payload }));

    render(<ItemsPanel bookId="book-1" />);

    expect(screen.getByText("Chave")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Selecionar (Torre|Chave)$/ }));
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Chave antiga" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    expect(itemUpdate.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: item.id }),
      expect.any(Object),
    );

    fireEvent.click(screen.getByRole("button", { name: "Novo item" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar item" }));
    expect(screen.getByText("Informe o nome do item.")).toBeInTheDocument();
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "  Mapa  " } });
    fireEvent.change(activeForm().getByLabelText("Tipo"), { target: { value: " Pista " } });
    fireEvent.change(activeForm().getByLabelText("Dono atual"), { target: { value: character.id } });
    fireEvent.click(activeForm().getByRole("tab", { name: "Narrativa" }));
    fireEvent.change(activeForm().getByLabelText(/Descri/), { target: { value: "Mapa rasgado" } });
    fireEvent.change(activeForm().getByLabelText("Origem"), { target: { value: "Torre" } });
    fireEvent.change(activeForm().getByLabelText(/Import.ncia narrativa/), { target: { value: "Guia" } });
    fireEvent.click(activeForm().getByRole("tab", { name: "Notas" }));
    fireEvent.change(activeForm().getByRole("textbox", { name: "Notas" }), { target: { value: "Metade ausente" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar item" }));
    expect(itemCreate.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Mapa", type: "Pista", currentOwnerCharacterId: character.id }),
      expect.any(Object),
    );

    fireEvent.click(screen.getByRole("button", { name: "Ações de Chave" }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir Chave" }));
    expect(itemDelete.mutate).toHaveBeenCalledWith(item.id, expect.any(Object));
  });

  test.each([
    ["personagem", () => <CharactersPanel bookId="book-1" />, "Novo personagem"],
    ["item", () => <ItemsPanel bookId="book-1" />, "Novo item"],
    ["localização", () => <LocationsPanel bookId="book-1" />, "Nova localização"],
  ])("recupera automaticamente o formulário de criação de %s após navegar", (_label, panel, newLabel) => {
    const view = render(panel());
    fireEvent.click(screen.getByRole("button", { name: newLabel }));
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Nome sintético" } });
    const recoveryField = _label === "personagem" ? "Função narrativa" : "Notas";
    if (_label !== "personagem") fireEvent.click(activeForm().getByRole("tab", { name: "Notas" }));
    fireEvent.change(_label === "personagem" ? activeForm().getByLabelText(recoveryField) : activeForm().getByRole("textbox", { name: recoveryField }), { target: { value: "Notas sintéticas" } });
    if (_label === "item") fireEvent.change(activeForm().getByLabelText("Dono atual"), { target: { value: character.id } });
    view.unmount();
    render(panel());
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Nome sintético");
    if (_label !== "personagem") fireEvent.click(activeForm().getByRole("tab", { name: "Notas" }));
    expect(_label === "personagem" ? activeForm().getByLabelText(recoveryField) : activeForm().getByRole("textbox", { name: recoveryField })).toHaveValue("Notas sintéticas");
    if (_label === "item") expect(activeForm().getByLabelText("Dono atual")).toHaveValue(character.id);
  });

  test.each([
    ["personagem", () => <CharactersPanel bookId="book-1" />],
    ["item", () => <ItemsPanel bookId="book-1" />],
    ["localização", () => <LocationsPanel bookId="book-1" />],
  ])("recupera automaticamente a edição de %s após navegar", (_label, panel) => {
    const view = render(panel());
    fireEvent.click(screen.getByRole("button", { name: _label === "personagem" ? "Selecionar Alice" : _label === "item" ? "Selecionar Chave" : "Selecionar Torre" }));
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Nome editado sintético" } });
    view.unmount();
    render(panel());
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Nome editado sintético");
    expect(screen.getByText(/Rascunho não salvo|Alterações não enviadas ao servidor/)).toBeInTheDocument();
  });

  test("um refetch de personagem preserva texto local e sinaliza revisão diferente", () => {
    const view = render(<CharactersPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Selecionar Alice/ }));
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Rascunho sintético" } });
    hooks.useCharacters.mockReturnValue({ ...query([{ ...character, name: "Alterado remotamente", updatedAt: "2026-02-01T00:00:00Z" }]), isFetching: true });
    view.rerender(<CharactersPanel bookId="book-1" />);
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Rascunho sintético");
    expect(screen.getByText(/versão no servidor mudou/i)).toBeInTheDocument();
  });

  test("falha no armazenamento mantém texto durante refetch de foco", () => {
    const view = render(<CharactersPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Rascunho em memória" } });
    expect(screen.getByText(/não foi possível guardar o rascunho/i)).toBeInTheDocument();
    hooks.useCharacters.mockReturnValue({ ...query([character]), isFetching: true });
    view.rerender(<CharactersPanel bookId="book-1" />);
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Rascunho em memória");
    write.mockRestore();
  });

  test("falha no armazenamento pede confirmação antes de cancelar a criação", () => {
    render(<CharactersPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Rascunho em memória" } });
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Rascunho em memória");
    write.mockRestore();
  });

  test("uma resposta tardia não substitui outro formulário com rascunho em memória", () => {
    let finish: ((entity: CharacterResponse) => void) | undefined;
    characterUpdate.mutate.mockImplementation((_variables, options) => { finish = options.onSuccess; });
    render(<CharactersPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Selecionar Alice/ }));
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Enviado" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Novo em memória" } });
    act(() => finish?.({ ...character, name: "Enviado" }));
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Novo em memória");
    expect(screen.getByText(/não foi possível guardar o rascunho/i)).toBeInTheDocument();
    write.mockRestore();
  });

  test("reconciliação da sessão recupera a cópia em memória quando a quota falha", () => {
    const view = render(<CharactersPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Rascunho em memória" } });
    view.unmount();
    render(<CharactersPanel bookId="book-1" />);
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Rascunho em memória");
    expect(screen.getByText(/não foi possível guardar o rascunho/i)).toBeInTheDocument();
    write.mockRestore();
  });

  test.each([
    ["Personagens", () => <CharactersPanel bookId="book-1" />, "Novo personagem"],
    ["Personagens", () => <CharactersPanel bookId="book-1" />, "Selecionar Alice"],
    ["Itens", () => <ItemsPanel bookId="book-1" />, "Novo item"],
    ["Itens", () => <ItemsPanel bookId="book-1" />, "Selecionar Chave"],
    ["Localizações", () => <LocationsPanel bookId="book-1" />, "Nova localização"],
    ["Localizações", () => <LocationsPanel bookId="book-1" />, "Selecionar Torre"],
  ])("restaura scroll em %s após foco e remontagem (%s)", (heading, panel, button) => {
    const view = render(panel());
    fireEvent.click(screen.getByRole("button", { name: button }));
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Rascunho sintético" } });
    const port = (screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: heading }).closest("section")!);
    port.scrollTop = 420;
    fireEvent.scroll(port);
    fireEvent.focus(window);
    fireEvent(document, new Event("visibilitychange"));
    view.unmount();
    render(panel());
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Rascunho sintético");
    expect((screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: heading }).closest("section")!).scrollTop).toBe(420);
  });

  test.each([
    ["Personagens", () => <CharactersPanel bookId="book-1" />, "Novo personagem"],
    ["Personagens", () => <CharactersPanel bookId="book-1" />, "Selecionar Alice"],
    ["Itens", () => <ItemsPanel bookId="book-1" />, "Novo item"],
    ["Itens", () => <ItemsPanel bookId="book-1" />, "Selecionar Chave"],
    ["Localizações", () => <LocationsPanel bookId="book-1" />, "Nova localização"],
    ["Localizações", () => <LocationsPanel bookId="book-1" />, "Selecionar Torre"],
  ])("reabre formulário sem rascunho de %s após remontagem (%s)", (heading, panel, button) => {
    const view = render(panel());
    fireEvent.click(screen.getByRole("button", { name: button }));
    const initialName = (activeForm().getByLabelText("Nome") as HTMLInputElement).value;
    const port = (screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: heading }).closest("section")!);
    port.scrollTop = 270;
    fireEvent.scroll(port);
    view.unmount();
    render(panel());
    expect(activeForm().getByLabelText("Nome")).toHaveValue(initialName);
    expect((screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: heading }).closest("section")!).scrollTop).toBe(270);
  });

  test("posições são separadas entre criar e editar a mesma categoria", () => {
    render(<CharactersPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    const port = (screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: "Personagens" }).closest("section")!);
    port.scrollTop = 420;
    fireEvent.scroll(port);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: /Selecionar Alice/ }));
    const sheetPort = screen.getByRole("heading", { name: "Personagens" }).closest("section")!;
    expect(sheetPort.scrollTop).toBe(0);
    sheetPort.scrollTop = 180;
    fireEvent.scroll(sheetPort);
    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    expect(screen.getByRole("dialog").querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]")!.scrollTop).toBe(420);
    expect(sheetPort.scrollTop).toBe(180);
  });

  test("aguarda projeção autorizada antes de restaurar e remove posições em revogação", () => {
    const view = render(<CharactersPanel bookId="book-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Novo personagem" }));
    fireEvent.change(activeForm().getByLabelText("Nome"), { target: { value: "Nome sintético" } });
    const port = (screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: "Personagens" }).closest("section")!);
    port.scrollTop = 310;
    fireEvent.scroll(port);
    view.unmount();
    hooks.useCharacters.mockReturnValue({ ...query([character]), isFetching: true });
    const pending = render(<CharactersPanel bookId="book-1" />);
    expect(screen.queryByLabelText("Nome")).not.toBeInTheDocument();
    expect((screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: "Personagens" }).closest("section")!).scrollTop).toBe(0);
    hooks.useCharacters.mockReturnValue(query([character]));
    pending.rerender(<CharactersPanel bookId="book-1" />);
    expect(activeForm().getByLabelText("Nome")).toHaveValue("Nome sintético");
    expect((screen.queryByRole("dialog")?.querySelector<HTMLElement>("[data-character-form-scroll], [data-catalog-form-scroll]") ?? screen.getByRole("heading", { name: "Personagens" }).closest("section")!).scrollTop).toBe(310);
    hooks.useCharacters.mockReturnValue({ ...query([character]), isError: true, error: new ApiError("Negado", 403) });
    pending.rerender(<CharactersPanel bookId="book-1" />);
    expect(screen.queryByLabelText("Nome")).not.toBeInTheDocument();
    expect(Object.keys(sessionStorage).some(key => key.startsWith("iwrite.catalogScroll"))).toBe(false);
  });

  test("shows loading and query errors", () => {
    hooks.useCharacters.mockReturnValue({ data: undefined, isLoading: true, isError: true });
    hooks.useLocations.mockReturnValue({ data: undefined, isLoading: true, isError: true });
    hooks.useItems.mockReturnValue({ data: undefined, isLoading: true, isError: true });

    const { unmount } = render(<CharactersPanel bookId="book-1" />);
    expect(screen.getByText(/Carregando personagens/)).toBeInTheDocument();
    unmount();

    const locations = render(<LocationsPanel bookId="book-1" />);
    expect(screen.getByText(/Carregando localiza/)).toBeInTheDocument();
    locations.unmount();

    render(<ItemsPanel bookId="book-1" />);
    expect(screen.getByText("Carregando itens...")).toBeInTheDocument();
    expect(screen.getByText(/selecionar o dono atual/)).toBeInTheDocument();
  });
});

describe("editorial creation over an existing sheet", () => {
  test.each([
    ["localização", () => <LocationsPanel bookId="book-1" />, "Nova localização"],
    ["item", () => <ItemsPanel bookId="book-1" />, "Novo item"],
  ])("preserves the selected %s draft when creation is closed", (_kind, panel, createLabel) => {
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    clearDrafts(); sessionStorage.clear();
    hooks.useCharacters.mockReturnValue(query([character]));
    hooks.useLocations.mockReturnValue(query([location])); hooks.useItems.mockReturnValue(query([item]));
    for (const hook of [hooks.useCreateLocation, hooks.useUpdateLocation, hooks.useDeleteLocation, hooks.useCreateItem, hooks.useUpdateItem, hooks.useDeleteItem]) hook.mockReturnValue(mutation());
    render(panel());
    fireEvent.click(screen.getByRole("button", { name: /^Selecionar (Torre|Chave)$/ }));
    const name = screen.getByLabelText("Nome");
    fireEvent.change(name, { target: { value: "Edição sintética" } });
    fireEvent.click(screen.getByRole("button", { name: createLabel }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Nome"), { target: { value: "Criação sintética" } });
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(dialog.getByRole("button", { name: "Sair da criação" }));
    expect(screen.getByLabelText("Nome")).toBe(name);
    expect(name).toHaveValue("Edição sintética");
  });
});
