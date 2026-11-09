import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input } from "./input";
import { Textarea } from "./textarea";

describe("editorial soft controls", () => {
  it("opts in to the subtle border without changing default controls", () => {
    render(<><Input aria-label="padrão" /><Input aria-label="suave" tone="editorial-soft" aria-invalid="true" /><Textarea aria-label="texto padrão" /><Textarea aria-label="texto suave" tone="editorial-soft" /></>);
    for (const label of ["padrão", "texto padrão"]) expect(screen.getByLabelText(label)).toHaveClass("border-line-strong");
    for (const label of ["suave", "texto suave"]) {
      const control = screen.getByLabelText(label);
      expect(control).toHaveClass("border-line-subtle", "hover:border-line-strong", "focus-visible:ring-2", "aria-[invalid=true]:border-red-700");
      expect(control).not.toHaveClass("border-line-strong");
    }
    expect(screen.getByLabelText("suave")).toHaveAttribute("aria-invalid", "true");
  });
});
