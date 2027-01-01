// Two Federal Register documents with the same title must not produce the
// same page title, description or header line. The rows below are the two
// Google reported as duplicates of each other on 2026-12-16, as stored.

import { describe, expect, it } from "vitest";
import { outcomeDescription, outcomeFacts, outcomeIdentity, outcomeTitle } from "./outcome-identity";

const TITLE = "Defense Federal Acquisition Regulation Supplement; Technical Amendments";

const dfars2023 = {
  type: "regulation",
  date: "2023-08-17",
  description:
    "DoD is amending the Defense Federal Acquisition Regulation Supplement (DFARS) in order to make needed editorial changes.",
  official_url:
    "https://www.federalregister.gov/documents/2023/08/17/2023-17558/defense-federal-acquisition-regulation-supplement-technical-amendments",
  metadata: {
    source: "federal_register",
    fr_agencies: ["Defense Department", "Defense Acquisition Regulations System"],
    fr_citation: "88 FR 55940",
    fr_action_raw: "Final rule; technical amendment.",
    fr_effective_on: "2023-08-17",
    fr_document_number: "2023-17558",
  },
};

const dfars2024 = {
  ...dfars2023,
  date: "2024-12-18",
  description:
    "DoD is amending the Defense Federal Acquisition Regulation Supplement (DFARS) to make needed editorial changes.",
  official_url:
    "https://www.federalregister.gov/documents/2024/12/18/2024-29228/defense-federal-acquisition-regulation-supplement-technical-amendments",
  metadata: {
    ...dfars2023.metadata,
    fr_citation: "89 FR 103368",
    fr_effective_on: "2024-12-18",
    fr_document_number: "2024-29228",
  },
};

describe("outcome identity", () => {
  it("gives two same-titled Federal Register documents different titles, descriptions and facts", () => {
    const a = outcomeIdentity(dfars2023);
    const b = outcomeIdentity(dfars2024);
    expect(outcomeTitle(TITLE, a)).toBe(`${TITLE} (88 FR 55940)`);
    expect(outcomeTitle(TITLE, b)).toBe(`${TITLE} (89 FR 103368)`);
    expect(outcomeDescription(dfars2023, a)).not.toBe(outcomeDescription(dfars2024, b));
    expect(outcomeFacts(a)).not.toEqual(outcomeFacts(b));
  });

  it("reads the kind, citation, agencies, dates and source from the row", () => {
    const id = outcomeIdentity(dfars2024);
    expect(id.kind).toBe("Final rule; technical amendment");
    expect(id.references).toEqual(["89 FR 103368"]);
    expect(id.source).toEqual({ name: "Federal Register", url: dfars2024.official_url });
    expect(outcomeFacts(id)).toEqual([
      "Final rule; technical amendment",
      "89 FR 103368",
      "Defense Department, Defense Acquisition Regulations System",
      "Published in the Federal Register Dec 18, 2024",
      "Effective Dec 18, 2024",
    ]);
    expect(outcomeDescription(dfars2024, id)).toBe(
      "Final rule; technical amendment. Defense Department, Defense Acquisition Regulations System. " +
        "Published in the Federal Register Dec 18, 2024. Effective Dec 18, 2024. 89 FR 103368. " +
        "DoD is amending the Defense Federal Acquisition Regulation Supplement (DFARS) to make needed editorial changes.",
    );
  });

  it("names an executive order by its number and keeps signing and publication apart", () => {
    const id = outcomeIdentity({
      type: "executive_order",
      date: "2025-09-05",
      official_url: "https://www.federalregister.gov/documents/2025/09/10/2025-17507/modifying-the-scope",
      metadata: {
        source: "federal_register",
        fr_agencies: ["Executive Office of the President"],
        fr_citation: "90 FR 43737",
        fr_action_raw: null,
        signing_date: "2025-09-05",
        publication_date: "2025-09-10",
        executive_order_number: "14346",
        presidential_document_type: "Executive Order",
      },
    });
    expect(id.kind).toBeNull();
    expect(id.references).toEqual(["Executive Order 14346", "90 FR 43737"]);
    expect(id.dates).toEqual([
      { label: "Signed", iso: "2025-09-05" },
      { label: "Published in the Federal Register", iso: "2025-09-10" },
    ]);
  });

  it("reads a Regulations.gov document's id, type, agency and posting date", () => {
    const id = outcomeIdentity({
      type: "regulation",
      date: "2026-12-11",
      official_url: "https://www.regulations.gov/document/EPA-R10-OAR-2025-0052-0030",
      metadata: {
        agency_id: "EPA",
        posted_date: "2026-12-11",
        effective_on: null,
        document_type: "Rule",
        regulations_gov_id: "EPA-R10-OAR-2025-0052-0030",
      },
    });
    expect(outcomeFacts(id)).toEqual([
      "Rule",
      "EPA-R10-OAR-2025-0052-0030",
      "EPA",
      "Posted on Regulations.gov Dec 11, 2026",
    ]);
    expect(id.source?.name).toBe("Regulations.gov");
  });

  it("puts no label on a date whose meaning the row does not record", () => {
    const id = outcomeIdentity({
      type: "regulation",
      date: "2024-04-28",
      official_url: "https://www.epa.gov/renewable-fuel-standard-program/e15-fuel",
      metadata: { bill_slug: "E15-YEAR-ROUND-2024", rule_action: "finalized" },
    });
    expect(id.dates).toEqual([]);
    expect(id.references).toEqual([]);
    expect(outcomeTitle("E15 Year-Round Sales", id)).toBe("E15 Year-Round Sales");
    expect(id.source).toEqual({ name: "epa.gov", url: "https://www.epa.gov/renewable-fuel-standard-program/e15-fuel" });
  });

  it("links to no source that is not a web address", () => {
    expect(outcomeIdentity({ type: "regulation", date: null, official_url: "javascript:alert(1)", metadata: null }).source).toBeNull();
    expect(outcomeIdentity({ type: "regulation", date: null, official_url: "not a url", metadata: null }).source).toBeNull();
    expect(outcomeIdentity({ type: "regulation", date: null, official_url: null, metadata: null }).source).toBeNull();
  });

  it("cuts a long abstract at a word and keeps the identifying facts", () => {
    const long = { ...dfars2024, description: "word ".repeat(200) };
    const d = outcomeDescription(long, outcomeIdentity(long));
    expect(d.length).toBeLessThanOrEqual(300);
    expect(d).toContain("89 FR 103368");
    expect(d.endsWith("word…")).toBe(true);
  });
});
