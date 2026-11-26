import { describe, expect, it } from "vitest";
import { projectPilot, projectPilotSchema } from "./data-center-projects";

describe("data center project pilot evidence", () => {
  it("covers the six reviewed jurisdictions and retains the CPUC hold as a decision", () => {
    expect(projectPilot.projects.map((p) => p.jurisdiction).sort()).toEqual(["CA", "GA", "LA", "NC", "OH", "VA"]);
    const california = projectPilot.projects.find((p) => p.jurisdiction === "CA");
    expect(california?.capacityMw[0].lifecycle).toBe("proposed");
    expect(california?.decisions.some((d) => d.label.includes("held E-5455"))).toBe(true);
  });

  it("rejects claims with unknown evidence or a numeric value for a confidential field", () => {
    const invalid = structuredClone(projectPilot);
    invalid.projects[0].roles[0].evidenceId = "unpublished";
    expect(projectPilotSchema.safeParse(invalid).success).toBe(false);

    const disclosure = structuredClone(projectPilot);
    const match = disclosure.projects.find((p) => p.jurisdiction === "LA")!;
    Object.assign(match.capacityMw[1].measurement, { value: 0 });
    expect(projectPilotSchema.safeParse(disclosure).success).toBe(false);
  });
});
