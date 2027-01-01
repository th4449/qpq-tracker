import { describe, expect, it } from "vitest";
import { formatIeCycles } from "./ie-cycles";

describe("formatIeCycles", () => {
  it("returns null when no IE rows carry a cycle", () => {
    expect(formatIeCycles([])).toBeNull();
  });

  it("names a single cycle as the only one", () => {
    expect(formatIeCycles([2024])).toBe("2024 cycle only");
  });

  it("says two cycles are added together", () => {
    expect(formatIeCycles([2026, 2024])).toBe("2024 and 2026 cycles combined");
  });

  it("lists three or more cycles in order without repeats", () => {
    expect(formatIeCycles([2026, 2022, 2024, 2024])).toBe("2022, 2024 and 2026 cycles combined");
  });
});
