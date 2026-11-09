// src/lib/dc-map/basemap.test.ts
//
// The base layer is encoded by scripts/dc-map/geo/build-basemap.js and
// decoded by the page. A round trip must land within half a quantum
// (0.5e-5 degrees, about half a metre). Also pins the shapefile reader's
// ring rule and the line simplifier the build uses.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { decodeLine, decodeRoads, decodeUtilities, inMultiPolygon, rewindForD3, utilitiesAt, utilityAt, type UtilitiesFile } from "./basemap";

const require = createRequire(import.meta.url);
const { encodeLine, SCALE } = require("../../../scripts/dc-map/geo/build-basemap.js");
const { ringsToPolygon, simplifyLine } = require("../../../scripts/dc-map/geo/shapefile.js");

describe("basemap encoding", () => {
  it("round-trips a road within half a quantum", () => {
    const line: [number, number][] = [[-77.4510712, 39.0265733], [-77.4498, 39.02701], [-77.44012345, 39.0301]];
    const back = decodeLine(encodeLine(line), SCALE);
    back.forEach(([x, y], i) => {
      expect(Math.abs(x - line[i][0])).toBeLessThanOrEqual(0.5 / SCALE + 1e-12);
      expect(Math.abs(y - line[i][1])).toBeLessThanOrEqual(0.5 / SCALE + 1e-12);
    });
  });

  it("decodes a file into named MultiLineStrings", () => {
    const roads = decodeRoads({ scale: SCALE, roads: [{ n: "Loudoun County Pkwy", k: "highway", p: [encodeLine([[-77.5, 39], [-77.4, 39.1]])] }] });
    expect(roads[0]).toMatchObject({ name: "Loudoun County Pkwy", kind: "highway", geometry: { type: "MultiLineString" } });
    expect(roads[0].geometry.coordinates[0]).toEqual([[-77.5, 39], [-77.4, 39.1]]);
  });
});

describe("rewindForD3", () => {
  it("turns a counterclockwise outer ring clockwise and its hole counterclockwise", () => {
    const ccwOuter = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
    const cwHole = [[1, 1], [1, 2], [2, 2], [2, 1], [1, 1]];
    const out = rewindForD3({ type: "Polygon", coordinates: [ccwOuter, cwHole] });
    expect(out.coordinates[0]).toEqual(ccwOuter.slice().reverse());
    expect(out.coordinates[1]).toEqual(cwHole.slice().reverse());
    // Already in D3 order: unchanged.
    expect(rewindForD3(out)).toEqual(out);
  });
});

describe("shapefile helpers", () => {
  it("treats clockwise rings as outer and counterclockwise rings as holes", () => {
    const outer = [[0, 0], [0, 4], [4, 4], [4, 0], [0, 0]];
    const hole = [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]];
    expect(ringsToPolygon([outer, hole])).toEqual({ type: "Polygon", coordinates: [outer, hole] });
  });

  it("drops points closer to the line than the tolerance and keeps the ends", () => {
    // About 0.11 m off the straight line at this latitude: dropped at 3 m.
    const pts = [[-77.5, 39], [-77.499, 39.000001], [-77.498, 39]];
    expect(simplifyLine(pts, 3)).toEqual([[-77.5, 39], [-77.498, 39]]);
    // About 111 m off: kept.
    expect(simplifyLine([[-77.5, 39], [-77.499, 39.001], [-77.498, 39]], 3)).toHaveLength(3);
  });
});

describe("utility service areas", () => {
  // Two squares side by side; the western one has a hole in its middle.
  const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  const file: UtilitiesFile = {
    scale: SCALE, built: "2026-11-09", attribution: "test", license: "test", note: "",
    areas: [
      { utility: "West Power", short: "West", kind: "investor_owned", source_id: "1", p: [[encodeLine(square(-77.6, 38.9, -77.5, 39.0)), encodeLine(square(-77.56, 38.94, -77.54, 38.96))]] },
      { utility: "East Cooperative", short: "East", kind: "cooperative", source_id: "2", p: [[encodeLine(square(-77.5, 38.9, -77.4, 39.0))]] },
    ],
  };
  const areas = decodeUtilities(file);

  it("decodes rings back to degrees", () => {
    expect(areas[0].geometry.coordinates[0][0][0][0]).toBeCloseTo(-77.6, 5);
    expect(areas[0].geometry.coordinates[0]).toHaveLength(2);
  });

  it("finds the area holding a point, honours holes, and returns null outside", () => {
    expect(utilityAt(areas, -77.58, 38.92)?.short).toBe("West");
    expect(utilityAt(areas, -77.45, 38.95)?.short).toBe("East");
    expect(utilityAt(areas, -77.55, 38.95)).toBeNull();
    expect(utilityAt(areas, -77.3, 38.95)).toBeNull();
    expect(inMultiPolygon(areas[1].geometry, -77.5, 38.95) || inMultiPolygon(areas[0].geometry, -77.5, 38.95)).toBe(true);
  });

  it("names every area where two overlap", () => {
    const overlapping = decodeUtilities({ ...file, areas: [file.areas[0], { ...file.areas[1], p: [[encodeLine(square(-77.59, 38.9, -77.4, 39.0))]] }] });
    expect(utilitiesAt(overlapping, -77.58, 38.92).map((a) => a.short)).toEqual(["West", "East"]);
    expect(utilitiesAt(overlapping, -77.45, 38.92).map((a) => a.short)).toEqual(["East"]);
    expect(utilitiesAt(overlapping, -77.3, 38.92)).toEqual([]);
  });
});
