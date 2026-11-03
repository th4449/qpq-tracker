// scripts/ingest/dc-map/pwc-applications.test.ts
//
// The Prince William inventory filters whole county layers on this machine
// (PLAN.md section 8). Pins the site-point rule that keeps a planning
// record, the text rule, the merge of a case's outlines, and that county
// figures keep the field they came from.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { toLonLat } = require("./va-north.js");
const { caseUrl, permitUrl, DATA_CENTER, buildingCandidate, campusCandidate, planningCandidate, gatewayCandidates, overlayCandidate, sitePoints, mergeByKey } = require("./pwc-applications.js");

type Pt = [number, number];
// Esri order: clockwise outer rings (y up).
const square: Pt[] = [[0, 0], [0, 4], [4, 4], [4, 0], [0, 0]];
const ell: Pt[] = [[0, 0], [0, 4], [1, 4], [1, 1], [4, 1], [4, 0], [0, 0]];
const far: Pt[] = [[10, 10], [10, 11], [11, 11], [11, 10], [10, 10]];

const pnnl = [
  { pnnl_key: "building:1", layer: "building", centroid_lon: 3, centroid_lat: 3, geojson: { type: "Polygon", coordinates: [[[2, 2], [3.5, 2], [3.5, 3.5], [2, 3.5], [2, 2]]] } },
  { pnnl_key: "point:2", layer: "point", centroid_lon: 10.5, centroid_lat: 10.5, geojson: null },
];
const at = "2026-11-02T00:00:00Z";

describe("va-north", () => {
  // Control points: the county server's own WGS84 output for Data Center
  // Buildings OBJECTID 1 and 100 (2026-11-02). The server also shifts the
  // datum, about a metre here; 1.5 m is the allowance.
  it("matches the county's projection of two buildings to within 1.5 m", () => {
    const cases: [Pt, Pt][] = [
      [[11754484.572825253, 6967693.305579171], [-77.547384, 38.777742]],
      [[11733691.757783681, 6975532.576317921], [-77.620053, 38.799835]],
    ];
    for (const [native, expected] of cases) {
      const [lon, lat] = toLonLat(native);
      const metres = Math.hypot((lon - expected[0]) * 111320 * Math.cos((lat * Math.PI) / 180), (lat - expected[1]) * 110574);
      expect(metres).toBeLessThan(1.5);
    }
  });
});

describe("county data center layers", () => {
  it("keeps each GFA figure with its source and ties the building to the PNNL outline around it", () => {
    const b = buildingCandidate({
      attributes: { OBJECTID: 1, GlobalID: "{ABC-1}", BuildingName: "Example VA-1", GFA: 165230, GFASource: "Real Estate Assessments",
                    REATaxedGFA: 165230, ApprovedGFA: null, BuildingStatus: "Completed", OCCDate: Date.UTC(2017, 8, 24), DCOOD: "Yes" },
      geometry: { x: 3, y: 3 }, retrieved_at: at,
    }, pnnl);
    expect(b).toMatchObject({
      record_key: "pwc_dcb:abc-1", gfa: 165230, gfa_source: "Real Estate Assessments", assessed_gfa: 165230, approved_gfa: null,
      occupancy_date: "2017-09-24", in_dcoz: "Yes", pnnl_keys: ["building:1"], license: "public-record",
    });
    expect(b.source_url).toContain("MapServer/10/query?where=OBJECTID%3D1");
  });

  it("gives a campus an interior point even when its centroid falls outside it", () => {
    const c = campusCandidate({ attributes: { OBJECTID: 4, GlobalID: "{C-4}", CaseNumber: "REZ2018-00008", CampusName: "Campus" }, geometry: { rings: [ell] }, retrieved_at: at }, pnnl);
    expect(c.record_key).toBe("pwc_dcc:c-4");
    const [x, y] = c.interior_point;
    expect(x > 1 && y > 1).toBe(false);
  });
});

describe("planning records", () => {
  const buildings = [{ record_key: "pwc_dcb:b", geojson: { type: "Point", coordinates: [1, 3] } }];
  const points = sitePoints(pnnl, buildings, []);

  it("keeps a record whose outline holds a site point, and lists which", () => {
    const z = planningCandidate("zoning", { attributes: { OBJECTID: 5, ZoningCaseNumber: "REZ2022-00019", ZoningCaseName: "Hunter Property", ZoningDistrict: "M-2", PROFFERS: "Yes" }, geometry: { rings: [square] }, retrieved_at: at }, points);
    expect(z).toMatchObject({ record_key: "pwc_zoning:REZ2022-00019", application_type: "REZ", pnnl_keys: ["building:1"], county_keys: ["pwc_dcb:b"], matched_by: ["site_point"], approval_date: null });
  });

  it("marks the 1958 initial zoning area-wide, as an editorial inference", () => {
    const z = planningCandidate("zoning", { attributes: { OBJECTID: 3, ZoningCaseNumber: "REZ1958-0000", ZoningCaseName: "BOCS", ZoningDistrict: "A-1" }, geometry: { rings: [square] }, retrieved_at: at }, points);
    expect(z.area_wide).toBe(true);
    expect(z.area_wide_basis).toMatch(/^editorial_inference:/);
  });

  it("keeps a record by name alone, and drops one with neither", () => {
    const named = planningCandidate("permits", { attributes: { OBJECTID: 6, ZoningCaseNumber: "NCU2020-00206", UsePermitType: "NCU", ZoningCaseName: "MIDWOOD CENTER - DATA CENTER", DateApproved: Date.UTC(2020, 6, 10) }, geometry: { rings: [[[20, 20], [20, 21], [21, 21], [21, 20], [20, 20]]] }, retrieved_at: at }, points);
    expect(named).toMatchObject({ matched_by: ["text"], approval_date: "2020-07-10", application_type: "NCU" });
    const neither = planningCandidate("permits", { attributes: { OBJECTID: 7, ZoningCaseNumber: "SUP2021-00017", ZoningCaseName: "Elks Lodge LED Sign" }, geometry: { rings: [[[20, 20], [20, 21], [21, 21], [21, 20], [20, 20]]] }, retrieved_at: at }, points);
    expect(neither.matched_by).toEqual([]);
    expect(DATA_CENTER.test("KH Data Capital Development")).toBe(false);
    expect(DATA_CENTER.test("Datacenter Campus")).toBe(true);
  });

  it("merges a case's outlines and lists every district", () => {
    const rows = [
      planningCandidate("zoning", { attributes: { OBJECTID: 9, ZoningCaseNumber: "REZ2020-00011", ZoningDistrict: "M-2" }, geometry: { rings: [far] }, retrieved_at: at }, points),
      planningCandidate("zoning", { attributes: { OBJECTID: 8, ZoningCaseNumber: "REZ2020-00011", ZoningDistrict: "PBD" }, geometry: { rings: [square] }, retrieved_at: at }, points),
    ];
    const [m] = mergeByKey(rows);
    expect(m.object_ids).toEqual([8, 9]);
    expect(m.geojson.type).toBe("MultiPolygon");
    expect(m.zoning_district).toBe("PBD, M-2");
    expect(m.pnnl_keys.sort()).toEqual(["building:1", "point:2"]);
    expect(m.source_url).toContain("OBJECTID+in+(8,9)");
  });

  it("folds Digital Gateway plan features into one row per case, outlined by the limits of disturbance", () => {
    const f = (oid: number, desc: string, rings: Pt[][]) => ({ attributes: { OBJECTID: oid, FeatureDescription: desc, ZoningCaseNumber: "REZ2022-00036", CaseName: "Compass Data Center PWC Campus 1" }, geometry: { rings }, retrieved_at: at });
    const [g, ...rest] = gatewayCandidates([f(1, "Wetland", [far]), f(2, "Approximate Limits of Disturbance", [square]), f(3, "Approximate Limits of Undisturbed Area", [far])], points);
    expect(rest).toHaveLength(0);
    expect(g).toMatchObject({ record_key: "pwc_gateway:REZ2022-00036", object_ids: [2], pnnl_keys: ["building:1"], matched_by: ["gateway_layer", "text"] });
    expect(g.feature_counts).toEqual({ Wetland: 1, "Approximate Limits of Disturbance": 1, "Approximate Limits of Undisturbed Area": 1 });
  });

  it("marks the overlay area-wide", () => {
    const o = overlayCandidate({ attributes: { OBJECTID: 1, CaseNumber: "DPA2016-00003", OrdinanceNumber: "Ord. No. 16-21", ActionDate: Date.UTC(2016, 4, 17) }, geometry: { rings: [square] }, retrieved_at: at }, points);
    expect(o).toMatchObject({ record_key: "pwc_overlay:DPA2016-00003", area_wide: true, action_date: "2016-05-17", application_type: "DPA" });
  });
});

describe("record links", () => {
  it("builds ePortal case and permit pages from an id, including one inside the county's staff-app URL", () => {
    expect(caseUrl("E84871AA-43C8-4189-9B23-16244C45106E")).toBe("https://egcss.pwcgov.org/SelfService#/plan/e84871aa-43c8-4189-9b23-16244c45106e?tab=attachments");
    expect(caseUrl("https://energovappnew.pwcgov.org/energov_prod/manageplan/#/plan/a3bccddf-fb99-4d00-9e2b-41916f8455aa/summary"))
      .toBe("https://egcss.pwcgov.org/SelfService#/plan/a3bccddf-fb99-4d00-9e2b-41916f8455aa?tab=attachments");
    expect(permitUrl("18cc783b-67dd-4a38-8bda-00ea9132d778")).toContain("#/permit/18cc783b");
    expect(caseUrl(null)).toBeNull();
  });
});
