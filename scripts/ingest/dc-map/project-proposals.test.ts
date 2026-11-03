// scripts/ingest/dc-map/project-proposals.test.ts
//
// Pins the grouping rule in PLAN.md section 3 ("Proposed groupings"): units
// join only through containment, a shared county case, or a data center
// application that is not area-wide. A business-park rezoning that merely
// holds two campuses must not join them.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { propose, AREA_WIDE_SITES } = require("./project-proposals.js");

const site = (key: string, extra: Record<string, unknown> = {}) => ({
  pnnl_key: key, county: "Loudoun", layer: key.split(":")[0], name: null, operator: null,
  centroid_lon: -77.4, centroid_lat: 39, in_campus: [], ...extra,
});

describe("propose", () => {
  it("joins a building to the campus around it and names the group from the campus", () => {
    const [p, ...rest] = propose({ pnnl: [site("campus:1", { name: "Example Campus" }), site("building:2", { in_campus: ["campus:1"], operator: "A" })] });
    expect(rest).toHaveLength(0);
    expect(p).toMatchObject({ proposal_key: "loudoun:campus:1", name: "Example Campus", name_source: "OpenStreetMap campus", pnnl_keys: ["building:2", "campus:1"] });
    expect(p.links).toEqual([{ a: "campus:1", b: "building:2", basis: "inside_pnnl_campus", via: null }]);
    expect(p.flags).toContain("no_data_center_application_found");
  });

  it("joins through a data center application, but not through an old business-park rezoning", () => {
    const pnnl = [site("building:1", { operator: "A" }), site("building:2", { operator: "B" }), site("building:3")];
    const apps = [
      { record_key: "loudoun_la:ZMAP-1990-0001", county: "Loudoun", name: "Business Park", matched_by: ["pnnl_point"], pnnl_keys: ["building:1", "building:2", "building:3"] },
      { record_key: "loudoun_la:ZMAP-2022-0008", county: "Loudoun", application_number: "ZMAP-2022-0008", name: "X Data Center", matched_by: ["pnnl_point", "text"], pnnl_keys: ["building:1", "building:2"] },
    ];
    const out = propose({ pnnl, loudounApps: apps });
    expect(out).toHaveLength(2);
    const joined = out.find((p: { pnnl_keys: string[] }) => p.pnnl_keys.length === 2);
    expect(joined).toMatchObject({ proposal_key: "loudoun:ZMAP-2022-0008", name: "X Data Center", lineage_applications: ["loudoun_la:ZMAP-2022-0008"] });
    expect(joined.flags).toContain("operators_differ");
  });

  it("treats a data center application holding too many sites as area-wide", () => {
    const keys = Array.from({ length: AREA_WIDE_SITES + 1 }, (_, i) => `building:${i}`);
    const out = propose({ pnnl: keys.map((k) => site(k)), loudounApps: [{ record_key: "loudoun_la:CPAM-2024-0001", county: "Loudoun", matched_by: ["text"], pnnl_keys: keys }] });
    expect(out).toHaveLength(keys.length);
  });

  it("joins Prince William buildings and campuses by case number and containment", () => {
    const out = propose({
      pnnl: [site("building:9", { county: "Prince William" })],
      pwcCampuses: [{ record_key: "pwc_dcc:a", county: "Prince William", name: "Campus A", case_number: "REZ2020-00011", interior_point: [-77.6, 38.8], building_keys: [], pnnl_keys: ["building:9"] }],
      pwcBuildings: [
        { record_key: "pwc_dcb:1", county: "Prince William", planning_case_number: "REZ2020-00011", building_status: "Planned", geojson: { type: "Point", coordinates: [-77.7, 38.9] }, pnnl_keys: [] },
        { record_key: "pwc_dcb:2", county: "Prince William", planning_case_number: null, building_status: "Completed", geojson: { type: "Point", coordinates: [-77.5, 38.7] }, pnnl_keys: [] },
      ],
    });
    expect(out).toHaveLength(2);
    const a = out.find((p: { proposal_key: string }) => p.proposal_key === "pwc:REZ2020-00011");
    expect(a).toMatchObject({ name: "Campus A", name_source: "county campus layer", lat: 38.8, lon: -77.6, county_building_status: { Planned: 1 } });
    expect(a.links.map((l: { basis: string }) => l.basis).sort()).toEqual(["inside_county_campus", "same_county_case"]);
  });

  it("never joins campuses that share an old case, nor a building to one of several such campuses", () => {
    const campus = (k: string) => ({ record_key: k, county: "Prince William", name: "University Business Park", case_number: "REZ1958-0021", interior_point: [-77.5, 38.7], building_keys: [], pnnl_keys: [] });
    const out = propose({
      pnnl: [],
      pwcCampuses: [campus("pwc_dcc:a"), campus("pwc_dcc:b")],
      pwcBuildings: [{ record_key: "pwc_dcb:1", county: "Prince William", planning_case_number: "REZ1958-0021", geojson: { type: "Point", coordinates: [-77.4, 38.6] }, pnnl_keys: [] }],
    });
    expect(out).toHaveLength(3);
    expect(new Set(out.map((p: { proposal_key: string }) => p.proposal_key)).size).toBe(3);
  });

  it("leaves out units a reviewer has settled", () => {
    const out = propose({
      pnnl: [site("campus:1"), site("building:2", { in_campus: ["campus:1"] }), site("building:3")],
      claimed: [{ county: "Loudoun", pnnl_keys: ["building:2"], county_building_keys: [], county_campus_keys: [] }],
    });
    expect(out.flatMap((p: { pnnl_keys: string[] }) => p.pnnl_keys).sort()).toEqual(["building:3", "campus:1"]);
  });

  it("does not take a placeholder as a name", () => {
    const [p] = propose({
      pnnl: [site("building:1"), site("building:2")],
      loudounApps: [{ record_key: "loudoun_la:SPEX-2019-0028", county: "Loudoun", application_number: "SPEX-2019-0028", project_name: "N/A", name: "Data Center Use", matched_by: ["text"], pnnl_keys: ["building:1", "building:2"] }],
    });
    expect(p.name).toBe("Data Center Use");
  });
});
