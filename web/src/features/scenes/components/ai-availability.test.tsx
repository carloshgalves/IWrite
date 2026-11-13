import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AiAvailability } from "./ai-availability";
import { renderWithClient } from "@/test/test-utils";
import { ApiError, apiRequest } from "@/lib/api/client";
import { onlineManager } from "@tanstack/react-query";
import { SceneAiAnalysisPanel } from "./scene-ai-analysis-panel";
import { analyzeScene } from "@/features/scenes/api/analyze-scene";

vi.mock("@/lib/api/client", async (original) => ({ ...(await original<typeof import("@/lib/api/client")>()), apiRequest: vi.fn() }));
vi.mock("@/features/scenes/api/analyze-scene", () => ({ analyzeScene: vi.fn() }));

describe("AI availability", () => {
  test("does not expose the control while loading or when disabled", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ sceneAnalysis: false });
    renderWithClient(<AiAvailability>{() => <button>Analisar com IA</button>}</AiAvailability>);
    expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument();
    await vi.waitFor(() => expect(apiRequest).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument();
  });
  test("shows the control only when the server confirms availability", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ sceneAnalysis: true });
    renderWithClient(<AiAvailability>{() => <button>Analisar com IA</button>}</AiAvailability>);
    expect(await screen.findByRole("button", { name: "Analisar com IA" })).toBeInTheDocument();
  });
  test("fails closed when availability cannot be obtained", async () => {
    vi.mocked(apiRequest).mockRejectedValue(new Error("unavailable"));
    renderWithClient(<AiAvailability>{() => <button>Analisar com IA</button>}</AiAvailability>);
    await vi.waitFor(() => expect(apiRequest).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument();
  });
  test("hides the control if a later availability check fails", async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({ sceneAnalysis: true }).mockRejectedValueOnce(new Error("unavailable"));
    const { queryClient } = renderWithClient(<AiAvailability>{() => <button>Analisar com IA</button>}</AiAvailability>);
    expect(await screen.findByRole("button", { name: "Analisar com IA" })).toBeInTheDocument();
    await queryClient.invalidateQueries({ queryKey: ["scene-analysis-availability"] });
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument());
  });

});

describe("revalidation while a real analysis panel is open", () => {
  test("preserves focus and results, blocks new submissions during revalidation, then restores the action", async () => {
    const pending = deferred<{ sceneAnalysis: boolean }>();
    vi.mocked(apiRequest).mockResolvedValueOnce({ sceneAnalysis: true }).mockReturnValueOnce(pending.promise);
    vi.mocked(analyzeScene).mockResolvedValue({ summary: "Resumo sintético", tone: "Calmo", pacing: "Lento", strengths: [], issues: [], suggestions: [] });
    const { queryClient } = renderWithClient(<AiAvailability>{(confirmed, canSubmit) => <SceneAiAnalysisPanel sceneId="s1" contentRevision={1} contentSyncState="saved" capabilityConfirmed={confirmed} canSubmitAnalysis={canSubmit} />}</AiAvailability>);
    fireEvent.click(await screen.findByRole("button", { name: "Expandir análise com IA" }));
    fireEvent.change(screen.getByLabelText("Foco da análise"), { target: { value: "Foco sintético" } });
    fireEvent.click(screen.getByRole("button", { name: "Analisar com IA" }));
    expect(await screen.findByText("Resumo sintético")).toBeInTheDocument();
    await act(async () => { void queryClient.invalidateQueries({ queryKey: ["scene-analysis-availability"] }); });
    await waitFor(() => expect(queryClient.isFetching({ queryKey: ["scene-analysis-availability"] })).toBe(1));
    expect(screen.getByLabelText("Foco da análise")).toHaveValue("Foco sintético");
    expect(screen.getByText("Resumo sintético")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Analisar com IA" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Verificando disponibilidade da análise");
    fireEvent.submit(screen.getByRole("button", { name: "Analisar com IA" }).closest("form")!);
    expect(analyzeScene).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve({ sceneAnalysis: true }); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Analisar com IA" })).toBeEnabled());
    expect(screen.getByLabelText("Foco da análise")).toHaveValue("Foco sintético");
    expect(screen.getByText("Resumo sintético")).toBeInTheDocument();
  });

  test.each([
    ["network failure", () => Promise.reject(new Error("offline"))],
    ["session revoked", () => Promise.reject(new ApiError("revoked", 401))],
    ["access forbidden", () => Promise.reject(new ApiError("forbidden", 403))],
    ["feature disabled", () => Promise.resolve({ sceneAnalysis: false })],
  ])("hides a previously open panel after %s and prevents a paid call while checking", async (_label, finish) => {
    vi.mocked(apiRequest).mockReset().mockResolvedValueOnce({ sceneAnalysis: true });
    const pending = deferred<{ sceneAnalysis: boolean }>();
    vi.mocked(apiRequest).mockReturnValueOnce(pending.promise);
    vi.mocked(analyzeScene).mockReset();
    const { queryClient } = renderWithClient(<AiAvailability>{(confirmed, canSubmit) => <SceneAiAnalysisPanel sceneId="s1" contentRevision={1} contentSyncState="saved" capabilityConfirmed={confirmed} canSubmitAnalysis={canSubmit} />}</AiAvailability>);
    fireEvent.click(await screen.findByRole("button", { name: "Expandir análise com IA" }));
    fireEvent.change(screen.getByLabelText("Foco da análise"), { target: { value: "Foco sintético" } });
    act(() => { void queryClient.invalidateQueries({ queryKey: ["scene-analysis-availability"] }); });
    await waitFor(() => expect(screen.getByRole("button", { name: "Analisar com IA" })).toBeDisabled());
    fireEvent.submit(screen.getByRole("button", { name: "Analisar com IA" }).closest("form")!);
    expect(analyzeScene).not.toHaveBeenCalled();
    await act(async () => { try { pending.resolve(await finish()); } catch (error) { pending.reject(error); } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Expandir análise com IA" })).not.toBeInTheDocument());
  });

  test("does not abort an existing analysis during a successful background check", async () => {
    const validation = deferred<{ sceneAnalysis: boolean }>();
    const analysis = deferred<Awaited<ReturnType<typeof analyzeScene>>>();
    vi.mocked(apiRequest).mockReset().mockResolvedValueOnce({ sceneAnalysis: true }).mockReturnValueOnce(validation.promise);
    vi.mocked(analyzeScene).mockReset().mockReturnValueOnce(analysis.promise);
    const { queryClient } = renderWithClient(<AiAvailability>{(confirmed, canSubmit) => <SceneAiAnalysisPanel sceneId="s1" contentRevision={1} contentSyncState="saved" capabilityConfirmed={confirmed} canSubmitAnalysis={canSubmit} />}</AiAvailability>);
    fireEvent.click(await screen.findByRole("button", { name: "Expandir análise com IA" }));
    fireEvent.click(screen.getByRole("button", { name: "Analisar com IA" }));
    const signal = vi.mocked(analyzeScene).mock.calls[0][2]!;
    act(() => { void queryClient.invalidateQueries({ queryKey: ["scene-analysis-availability"] }); });
    await waitFor(() => expect(queryClient.isFetching({ queryKey: ["scene-analysis-availability"] })).toBe(1));
    expect(signal.aborted).toBe(false);
    await act(async () => validation.resolve({ sceneAnalysis: true }));
    expect(signal.aborted).toBe(false);
    await act(async () => analysis.resolve({ summary: "Resultado sintético", tone: "Calmo", pacing: "Lento", strengths: [], issues: [], suggestions: [] }));
    expect(await screen.findByText("Resultado sintético")).toBeInTheDocument();
  });

  test("keeps the panel but disables analysis when offline revalidation is paused", async () => {
    vi.mocked(apiRequest).mockReset().mockResolvedValue({ sceneAnalysis: true });
    const { queryClient } = renderWithClient(<AiAvailability>{(confirmed, canSubmit) => <SceneAiAnalysisPanel sceneId="s1" contentRevision={1} contentSyncState="saved" capabilityConfirmed={confirmed} canSubmitAnalysis={canSubmit} />}</AiAvailability>);
    fireEvent.click(await screen.findByRole("button", { name: "Expandir análise com IA" }));
    act(() => { onlineManager.setOnline(false); void queryClient.invalidateQueries({ queryKey: ["scene-analysis-availability"] }); });
    await waitFor(() => expect(queryClient.getQueryState(["scene-analysis-availability"])?.fetchStatus).toBe("paused"));
    expect(screen.getByRole("button", { name: "Analisar com IA" })).toBeDisabled();
  });
  afterEach(() => onlineManager.setOnline(true));

});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
