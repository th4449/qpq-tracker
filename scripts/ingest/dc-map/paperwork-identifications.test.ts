// scripts/ingest/dc-map/paperwork-identifications.test.ts
import { describe, expect, it } from "vitest";
import { IDENTIFICATIONS, build } from "./paperwork-identifications.js";

type Entry = { application_number: string; applicant: string | null; document: string; page: number | null; quote: string; read_by: string; read_on: string };
const entries = IDENTIFICATIONS as Entry[];

const APPLICATIONS = [
  { record_key: "loudoun_la:ZMAP-2021-0012", application_number: "ZMAP-2021-0012", record_url: "https://example.test/zmap", source_url: null },
  { record_key: "pwc_permit:SUP2020-00037", application_number: "SUP2020-00037", record_url: "https://example.test/sup37", source_url: null },
  { record_key: "pwc_zoning:REZ2020-00022", application_number: "REZ2020-00022", record_url: null, source_url: "https://example.test/gis" },
  { record_key: "pwc_permit:SUP2021-00002", application_number: "SUP2021-00002", record_url: "https://example.test/sup2", source_url: null },
];

describe("paperwork identifications", () => {
  it("quote the words that make each case a data center application", () => {
    for (const e of entries) {
      expect(e.quote.toLowerCase(), e.application_number).toContain("data center");
      expect(e.read_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("read the three Prince William cases from the Clerk-attested ordinances", () => {
    const pwc = entries.filter((e) => /^(REZ|SUP)20/.test(e.application_number));
    expect(pwc.map((e) => e.application_number)).toEqual(["SUP2020-00037", "REZ2020-00022", "SUP2021-00002"]);
    for (const e of pwc) {
      expect(e.document).toMatch(/^Ord\. 21-\d\d \(FOIA2026-0249 file /);
      expect(e.page).toBe(1);
      expect(e.read_by).toMatch(/FOIA2026-0249/);
    }
  });

  it("build keys each lead to the staged application and keeps the reading", () => {
    const rows = build(APPLICATIONS) as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(entries.length);
    const hunter = rows.find((r) => r.application_number === "REZ2020-00022")!;
    expect(hunter.application_key).toBe("pwc_zoning:REZ2020-00022");
    expect(hunter.record_key).toBe("paperwork:pwc_zoning:REZ2020-00022:Ord. 21-48 (FOIA2026-0249 file ord21-48 REZ2020-00022 Hunter Property Rezoning.pdf):1");
    expect(hunter.source_url).toBe("https://example.test/gis");
    expect(hunter.evidence_label).toBe("lead");
    expect(new Set(rows.map((r) => r.record_key)).size).toBe(rows.length);
  });

  it("refuses an application that is not in staging", () => {
    expect(() => build(APPLICATIONS.slice(0, 1))).toThrow(/is not in staging/);
  });
});
