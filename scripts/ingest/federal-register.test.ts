import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Run the existing CommonJS classifier without initializing a database client.
type Doc = { type: string; action: string; title: string; abstract: string; agencies: { name: string }[] };
const classifier = { exports: {} };
runInNewContext(readFileSync(new URL("./federal-register.js", import.meta.url), "utf8"), {
  module: classifier,
  require: (path: string) => {
    if (path === "./_lib") return {};
    throw new Error(`Unexpected module: ${path}`);
  },
});
const { classifyRuleAction, classifyRuleSubtype, classifyDocumentSectors } = classifier.exports as {
  classifyRuleAction: (doc: Doc) => string | null;
  classifyRuleSubtype: (doc: Doc) => string | null;
  classifyDocumentSectors: (doc: Doc) => string[];
};

const sample = {
  type: "Rule",
  action: "Final amendment; final order.",
  title: "Medical Devices; Hematology and Pathology Devices; Classification of the Von Willebrand Factor Assay",
  abstract: "The Food and Drug Administration (FDA) is classifying the von Willebrand factor assay into class II (special controls).",
  agencies: [{ name: "Food and Drug Administration" }],
};
const shoulder = {
  ...sample,
  title: "Medical Devices; Orthopedic Devices; Classification of the Shoulder Joint Humeral (Hemi-Shoulder) Ceramic Head/Metallic Stem Cemented or Uncemented Prosthesis",
  abstract: "The Food and Drug Administration (FDA) is classifying the shoulder joint humeral (hemi-shoulder) ceramic head/metallic stem cemented or uncemented prosthesis into class II (special controls).",
};

describe("Federal Register device action classification", () => {
  it.each([sample, shoulder])("recognizes the initial De Novo action for $title", (doc) => {
    expect(classifyRuleSubtype(doc)).toBe("initial_de_novo_device_classification");
    expect(classifyRuleAction(doc)).toBe("finalized");
    expect(classifyDocumentSectors(doc)).not.toContain("agriculture");
  });

  it("does not turn reclassifications or unrelated amendments into initial classifications", () => {
    const reclassified = { ...sample, title: sample.title.replace("Classification", "Reclassification") };
    expect(classifyRuleSubtype(reclassified)).toBeNull();
    expect(classifyRuleAction(reclassified)).toBe("amended");
    expect(classifyRuleSubtype({ ...sample, agencies: [{ name: "Another agency" }] })).toBeNull();
    expect(classifyRuleSubtype({ ...sample, abstract: "" })).toBeNull();
    expect(classifyRuleSubtype({ ...sample, action: "Proposed amendment." })).toBeNull();
    expect(classifyRuleSubtype({ ...sample, abstract: sample.abstract.replace("class II ", "class III ") })).toBeNull();
  });

  it("does not change FDA withdrawals, repeals, or genuine agricultural subject tags", () => {
    expect(classifyRuleAction({ ...sample, action: "Withdrawal of proposed rule." })).toBe("withdrawn");
    expect(classifyRuleAction({ ...sample, action: "Final rule; repeal." })).toBe("repealed");
    expect(classifyDocumentSectors({ ...sample, abstract: sample.abstract + " Crop insurance." })).toContain("agriculture");
  });
});
