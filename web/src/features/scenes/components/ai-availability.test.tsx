import { screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { AiAvailability } from "./ai-availability";
import { renderWithClient } from "@/test/test-utils";
import { apiRequest } from "@/lib/api/client";

vi.mock("@/lib/api/client", () => ({ apiRequest: vi.fn() }));

describe("AI availability", () => {
  test("does not expose the control while loading or when disabled", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ sceneAnalysis: false });
    renderWithClient(<AiAvailability><button>Analisar com IA</button></AiAvailability>);
    expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument();
    await vi.waitFor(() => expect(apiRequest).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument();
  });
  test("shows the control only when the server confirms availability", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ sceneAnalysis: true });
    renderWithClient(<AiAvailability><button>Analisar com IA</button></AiAvailability>);
    expect(await screen.findByRole("button", { name: "Analisar com IA" })).toBeInTheDocument();
  });
  test("fails closed when availability cannot be obtained", async () => {
    vi.mocked(apiRequest).mockRejectedValue(new Error("unavailable"));
    renderWithClient(<AiAvailability><button>Analisar com IA</button></AiAvailability>);
    await vi.waitFor(() => expect(apiRequest).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument();
  });
  test("hides the control if a later availability check fails", async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({ sceneAnalysis: true }).mockRejectedValueOnce(new Error("unavailable"));
    const { queryClient } = renderWithClient(<AiAvailability><button>Analisar com IA</button></AiAvailability>);
    expect(await screen.findByRole("button", { name: "Analisar com IA" })).toBeInTheDocument();
    await queryClient.invalidateQueries({ queryKey: ["scene-analysis-availability"] });
    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Analisar com IA" })).not.toBeInTheDocument());
  });

});
