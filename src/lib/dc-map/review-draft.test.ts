// src/lib/dc-map/review-draft.test.ts
//
// A split part keeps only the links and applications that still join its
// own units, and sets its flags afresh.

import { describe, expect, it } from "vitest";
import { draftFor, type DraftContext } from "./review-draft";
import type { ReviewApplication, ReviewProject, ReviewSite } from "./data";

const site = (key: string, operator: string | null, lon: number, lat: number, layer: ReviewSite["layer"] = "building") =>
  ({ key, layer, county: "Loudoun", name: null, operator, ref: null, footprint_sqft: null, lat, lon, geojson: null, in_campus: [], buildings: [], license: "ODbL-1.0", evidence_label: "lead" }) as ReviewSite;

const project = {
  proposal_key: "loudoun:SPEX-2001-0004", county: "Loudoun", name: "BEAUMEADE NORTH", name_source: "application SPEX-2001-0004",
  lat: 39, lon: -77.45, pnnl_keys: ["building:1", "building:2", "building:3"], county_building_keys: [], county_campus_keys: [],
  lineage_applications: ["loudoun_la:SPEX-2001-0004"], county_case_numbers: [],
  links: [{ a: "building:1", b: "building:2", basis: "data_center_application", via: "loudoun_la:SPEX-2001-0004" }, { a: "building:1", b: "building:3", basis: "data_center_application", via: "loudoun_la:SPEX-2001-0004" }],
  operators_osm: ["Amazon Web Services", "Equinix"], county_building_status: {}, flags: ["operators_differ"],
  status: "pending", reviewer: null, reviewed_at: null, extracted_by: "project-proposals.js", evidence_label: "lead",
} as ReviewProject;

const ctx: DraftContext = {
  sitesByKey: new Map([site("building:1", "Equinix", -77.46, 39.01), site("building:2", "Equinix", -77.44, 39.03), site("building:3", "Amazon Web Services", -77.4, 39.0)].map((s) => [s.key, s])),
  buildingsByKey: new Map(),
  campusesByKey: new Map(),
  appsByKey: new Map([["loudoun_la:SPEX-2001-0004", { key: "loudoun_la:SPEX-2001-0004", site_keys: ["building:1", "building:2", "building:3"] } as ReviewApplication]]),
};

describe("draftFor", () => {
  it("keeps the links inside the part, places it at the mean of its points, and drops a flag that no longer holds", () => {
    const d = draftFor(["building:1", "building:2"], [project], "BEAUMEADE NORTH", ctx);
    expect(d.links).toEqual([project.links[0]]);
    expect(d.lon).toBeCloseTo(-77.45, 6);
    expect(d.lat).toBeCloseTo(39.02, 6);
    expect(d.operators_osm).toEqual(["Equinix"]);
    expect(d.flags).toEqual([]);
    expect(d.name_source).toBe("application SPEX-2001-0004");
  });

  it("rebuilds application links among the units a part still holds", () => {
    const d = draftFor(["building:2", "building:3"], [project], "X", ctx);
    expect(d.links).toEqual([{ a: "building:2", b: "building:3", basis: "data_center_application", via: "loudoun_la:SPEX-2001-0004" }]);
  });

  it("marks a new name as the reviewer's and an empty one as missing", () => {
    expect(draftFor(["building:3"], [project], "AWS building", ctx).name_source).toBe("reviewer");
    const blank = draftFor(["building:3"], [project], " ", ctx);
    expect(blank.name).toBeNull();
    expect(blank.flags).toContain("no_name");
  });
});
