import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useRef, useState } from "react";
import { describe, expect, test } from "vitest";
import { ThemeProvider, useTheme } from "@/components/providers/theme-provider";

function ThemeProbe({ onMount }: { onMount: () => void }) {
  const { theme, setTheme } = useTheme();
  const mounted = useRef(false);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      onMount();
    }
  }, [onMount]);

  return (
    <>
      <span>{theme}</span>
      <input aria-label="Rascunho sintético" value={draft} onChange={(event) => setDraft(event.target.value)} />
      <button type="button" onClick={() => setTheme("editorial")}>Aplicar tema</button>
    </>
  );
}

describe("ThemeProvider", () => {
  test("reapplies the root theme without losing local child state", () => {
    let mounts = 0;
    render(
      <ThemeProvider>
        <ThemeProbe onMount={() => mounts++} />
      </ThemeProvider>,
    );

    expect(screen.getByText("editorial")).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute("data-theme", "editorial");
    fireEvent.change(screen.getByRole("textbox", { name: "Rascunho sintético" }), {
      target: { value: "Texto sintético" },
    });
    document.documentElement.dataset.theme = "temporary";
    fireEvent.click(screen.getByRole("button", { name: "Aplicar tema" }));

    expect(screen.getByText("editorial")).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute("data-theme", "editorial");
    expect(screen.getByRole("textbox", { name: "Rascunho sintético" })).toHaveValue("Texto sintético");
    expect(mounts).toBe(1);
  });
});
