import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { Select } from "@/components/ui/select";

describe("Select", () => {
  test("keeps native select semantics and reports the chosen value", () => {
    const onChange = vi.fn();
    render(
      <label>
        Status
        <Select defaultValue="PLANNING" onChange={onChange}>
          <option value="PLANNING">Planejamento</option>
          <option value="WRITING">Escrita</option>
        </Select>
      </label>,
    );

    const select = screen.getByRole("combobox", { name: "Status" });
    fireEvent.change(select, { target: { value: "WRITING" } });

    expect(onChange).toHaveBeenCalledOnce();
    expect(select).toHaveValue("WRITING");
  });
});
