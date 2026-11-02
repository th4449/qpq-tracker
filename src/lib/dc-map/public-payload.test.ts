// src/lib/dc-map/public-payload.test.ts
//
// The map page renders only what assertPublicPayload accepts. Lead items,
// open verification keys, unlabeled or summed money and unlicensed geometry
// must all be refused (PLAN.md sections 2 and 4). The SQL side of the same
// rules is checked by scripts/dc-map/staging/check-311-313.sql.

import { describe, it, expect } from "vitest";
import { assertPublicPayload, payloadProblems, PublicPayloadError, type DcMapPayload, type MapProject } from "./public-payload";

const source = { title: "Ord. 23-57", url: "https://example.org/ord-23-57.pdf", publication: null, date: "2023-12-13" };

function project(overrides: Partial<MapProject> = {}): MapProject {
  return {
    id: "p1",
    slug: "compass-pwc-campus-1",
    name: "Compass Datacenters PWC Campus 1",
    aliases: [],
    county: "Prince William",
    campus_id: null,
    evidence_label: "documented",
    stated_mw: null,
    stated_sqft: null,
    rules_on_acceptance: {},
    status: [{ status: "voided", effective_date: "2025-09-15", evidence_label: "documented", source }],
    geometries: [{
      kind: "campus", geojson: { type: "Polygon", coordinates: [] }, centroid: [38.8, -77.6], bbox: null,
      license: "ODbL-1.0", provenance: "pnnl", evidence_label: "documented",
    }],
    parties: [],
    actions: [{
      id: "a1", title: "REZ2022-00036", body: "pwc_bocs", action_type: "rezoning", scope: "site", basis: null,
      document_number: "Ord. 23-57", application_number: "REZ2022-00036", acceptance_date: null, action_date: "2023-12-13",
      outcome: "approved", discretionary: true, record_kind: "signed_document", evidence_label: "documented", source,
      votes: [{ official_entity_id: "o1", name: "Official A", vote: "yes", moved: true, seconded: false, party: "D",
                district: "Potomac", locator: "p. 2", evidence_label: "documented" }],
    }],
    money: [{
      official_entity_id: "o1", official_name: "Official A", money_kind: "pac", form: "cash", amount: 3000, n: 2,
      first_date: "2023-01-01", last_date: "2023-06-01", evidence_label: "documented",
      lines: [
        { date: "2023-01-01", amount: 2500, contributor: "PAC X", committee: "Friends of A", committee_kind: "supervisor",
          report_id: "1", schedule: "A", line_id: "10", relative: [{ action_id: "a1", action_date: "2023-12-13", vote: "yes", days_before: 346 }] },
        { date: "2023-06-01", amount: 500, contributor: "PAC X", committee: "Friends of A", committee_kind: "supervisor",
          report_id: "2", schedule: "A", line_id: "11", relative: [] },
      ],
    }],
    measures: [],
    ...overrides,
  };
}

const payload = (...projects: MapProject[]): DcMapPayload => ({
  generated_at: "2026-11-02T00:00:00Z",
  counties: ["Loudoun", "Prince William"],
  licenses: ["ODbL-1.0"],
  projects,
});

describe("assertPublicPayload", () => {
  it("accepts a clean payload", () => {
    expect(() => assertPublicPayload(payload(project()))).not.toThrow();
  });

  it("refuses a lead item at any depth", () => {
    expect(() => assertPublicPayload(payload(project({ evidence_label: "lead" as never })))).toThrow(PublicPayloadError);
    const p = project();
    p.actions[0].votes[0].evidence_label = "lead" as never;
    expect(payloadProblems(payload(p))).toEqual([expect.stringContaining("evidence_label lead")]);
  });

  it("refuses an item that still carries an open verification key", () => {
    const p = project() as MapProject & { open_keys?: string[] };
    p.open_keys = ["vega-bloc"];
    expect(payloadProblems(payload(p))).toEqual([expect.stringContaining("vega-bloc")]);
  });

  it("refuses money without a kind or form, or with a cross-kind total", () => {
    const noKind = project();
    noKind.money[0].money_kind = null as never;
    expect(payloadProblems(payload(noKind))).toEqual([expect.stringContaining("without kind or form")]);
    const summed = project();
    (summed.money[0] as unknown as Record<string, unknown>).total_all_kinds = 9999;
    expect(payloadProblems(payload(summed))).toEqual([expect.stringContaining("cross-kind")]);
  });

  it("refuses money that does not equal its filed lines", () => {
    const p = project();
    p.money[0].amount = 3500;
    expect(payloadProblems(payload(p))).toEqual([expect.stringContaining("does not equal its lines")]);
  });

  it("refuses unlicensed or mislabeled geometry and unsourced figures", () => {
    const p = project({ stated_mw: { value: 300, source: null } });
    p.geometries[0].license = "public-record";
    const problems = payloadProblems(payload(p));
    expect(problems).toContain("project compass-pwc-campus-1: PNNL geometry not labeled ODbL-1.0");
    expect(problems).toContain("project compass-pwc-campus-1: stated MW without a source");
  });

  it("refuses a vote outside yes, no, abstain, absent and recused", () => {
    const p = project();
    p.actions[0].votes[0].vote = "yea" as never;
    expect(payloadProblems(payload(p))).toEqual([expect.stringContaining("vote yea")]);
  });
});
