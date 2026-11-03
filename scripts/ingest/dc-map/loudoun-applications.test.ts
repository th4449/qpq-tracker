// scripts/ingest/dc-map/loudoun-applications.test.ts
//
// The Loudoun inventory turns Esri ring lists into GeoJSON and merges
// applications that carry several outlines (PLAN.md section 8). Pins ring
// orientation (clockwise outer, counterclockwise hole), the merge, and the
// PNNL containment that ties a site to an application.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { esriToGeoJson, toCandidate, mergeByKey, linkRecords, textWhere } = require("./loudoun-applications.js");

type Pt = [number, number];
// Clockwise with y up: outer ring in Esri order.
const outerCw: Pt[] = [[0, 0], [0, 4], [4, 4], [4, 0], [0, 0]];
const holeCcw: Pt[] = [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]];
const farCw: Pt[] = [[10, 10], [10, 11], [11, 11], [11, 10], [10, 10]];

const feature = (oid: number, number: string, rings: Pt[][]) => ({
  attributes: { OBJECTID: oid, LA_APPLICATION_NUMBER: number, LA_APPLICATION_NAME: "X DATA CENTER", LA_APPLICATION_TYPE: "ZMAP",
                LA_APPROVAL_DATE: Date.UTC(2023, 11, 13), LA_PROJECT_NAME: null, LA_DESCRIPTION: " ", LA_UPDATE_DATE: null },
  geometry: { rings },
  retrieved_at: "2026-11-02T00:00:00Z",
});
const pnnl = [
  { pnnl_key: "building:a", centroid_lon: 3, centroid_lat: 3 },
  { pnnl_key: "building:hole", centroid_lon: 1.5, centroid_lat: 1.5 },
  { pnnl_key: "building:far", centroid_lon: 10.5, centroid_lat: 10.5 },
];

describe("esriToGeoJson", () => {
  it("makes a clockwise ring an outer ring and puts a counterclockwise ring inside it as a hole", () => {
    expect(esriToGeoJson([outerCw, holeCcw])).toEqual({ type: "Polygon", coordinates: [outerCw, holeCcw] });
  });

  it("makes two clockwise rings a MultiPolygon", () => {
    expect(esriToGeoJson([outerCw, farCw])).toEqual({ type: "MultiPolygon", coordinates: [[outerCw], [farCw]] });
  });
});

describe("toCandidate and mergeByKey", () => {
  it("records the PNNL sites inside the outline, not those in a hole or elsewhere", () => {
    const c = toCandidate("legislative", feature(7, "ZMAP-2022-0008", [outerCw, holeCcw]), pnnl, ["pnnl_point"]);
    expect(c).toMatchObject({
      record_key: "loudoun_la:ZMAP-2022-0008", approval_date: "2023-12-13", description: null,
      pnnl_keys: ["building:a"], license: "public-record", county: "Loudoun",
    });
    expect(c.source_url).toContain("OBJECTID%3D7");
  });

  it("merges outlines that share an application number", () => {
    const rows = [
      toCandidate("legislative", feature(9, "SPEX-2022-0024", [farCw]), pnnl, ["text"]),
      toCandidate("legislative", feature(8, "SPEX-2022-0024", [outerCw]), pnnl, ["pnnl_point"]),
      toCandidate("legislative", feature(3, "ZMOD-2022-0028", [outerCw]), pnnl, ["pnnl_point"]),
    ];
    const merged = mergeByKey(rows);
    expect(merged).toHaveLength(2);
    const spex = merged.find((m: { record_key: string }) => m.record_key === "loudoun_la:SPEX-2022-0024");
    expect(spex.object_ids).toEqual([8, 9]);
    expect(spex.geojson.type).toBe("MultiPolygon");
    expect(spex.pnnl_keys.sort()).toEqual(["building:a", "building:far", "building:hole"]);
    expect(spex.matched_by.sort()).toEqual(["pnnl_point", "text"]);
    expect(spex.source_url).toContain("OBJECTID+in+(8,9)");
  });

  it("searches every text field for the three spellings", () => {
    expect(textWhere(["A", "B"]).match(/like/g)).toHaveLength(6);
  });
});

describe("linkRecords", () => {
  it("gives a legislative application the LandMARC page of the plan with its number, or a LandMARC search when there is no plan id", () => {
    const [a, b] = linkRecords(
      [{ application_number: "ZMAP-2011-0002" }, { application_number: "ZMOD-1999-0002" }],
      [{ plan_number: "ZMAP-2011-0002", plan_guid: "0E9FAEB5-24FF-4934-9126-EA29070CC374" }],
    );
    expect(a.record_url).toBe("https://loudouncountyvaeg.tylerhost.net/prod/selfservice#/plan/0E9FAEB5-24FF-4934-9126-EA29070CC374?tab=attachments");
    expect(a.record_link).toBe("record");
    expect(b.record_url).toBe("https://loudouncountyvaeg.tylerhost.net/prod/selfservice#/search?m=1&fm=1&ps=10&pn=1&em=true&st=ZMOD-1999-0002");
    expect(b.record_link).toBe("search");
  });
});
