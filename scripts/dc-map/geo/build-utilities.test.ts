// scripts/dc-map/geo/build-utilities.test.ts
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { decodeUtilities, utilityAt } from "../../../src/lib/dc-map/basemap";

const require = createRequire(import.meta.url);
const { buildAreas, kindOf, names } = require("./build-utilities.js");
const { SCALE } = require("./build-basemap.js");

const square = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
// A stand-in county: a square around Gainesville.
const scope = [{ type: "Polygon", coordinates: [square(-77.7, 38.7, -77.4, 38.9)] }];
const fields = { name: "NAME", type: "TYPE", id: "ID" };
const feature = (name: string, type: string, id: number, ring: number[][]) => ({ type: "Feature", properties: { NAME: name, TYPE: type, ID: id }, geometry: { type: "Polygon", coordinates: [ring] } });

describe("build-utilities", () => {
  it("keeps the utilities that reach the counties and drops the rest", () => {
    const areas = buildAreas([
      feature("VIRGINIA ELECTRIC & POWER CO", "INVESTOR OWNED", 19876, square(-78, 38, -77.55, 39)),
      feature("NORTHERN VIRGINIA ELEC COOP", "COOPERATIVE", 13578, square(-77.55, 38, -77, 39)),
      feature("FAR AWAY POWER", "MUNICIPAL", 1, square(-80, 36, -79, 37)),
    ], scope, fields);
    expect(areas.map((a: { short: string }) => a.short)).toEqual(["Dominion", "NOVEC"]);
    expect(areas.map((a: { kind: string }) => a.kind)).toEqual(["investor_owned", "cooperative"]);
    expect(areas[0].source_id).toBe("19876");
    expect(areas[0].source_name).toBe("VIRGINIA ELECTRIC & POWER CO");
  });

  it("writes rings the page decodes, so a point lands in the right area", () => {
    const areas = buildAreas([
      feature("VIRGINIA ELECTRIC & POWER CO", "INVESTOR OWNED", 19876, square(-78, 38, -77.55, 39)),
      feature("NORTHERN VIRGINIA ELEC COOP", "COOPERATIVE", 13578, square(-77.55, 38, -77, 39)),
    ], scope, fields);
    const decoded = decodeUtilities({ scale: SCALE, built: "", attribution: "", license: "", note: "", areas });
    expect(utilityAt(decoded, -77.6, 38.8)?.short).toBe("Dominion");
    expect(utilityAt(decoded, -77.5, 38.8)?.short).toBe("NOVEC");
    expect(utilityAt(decoded, -76.5, 38.8)).toBeNull();
  });

  it("maps the layer's type words and leaves unknown names as they are", () => {
    expect(kindOf("INVESTOR OWNED")).toBe("investor_owned");
    expect(kindOf("COOPERATIVE")).toBe("cooperative");
    expect(kindOf("MUNICIPAL")).toBe("municipal");
    expect(kindOf("POLITICAL SUBDIVISION")).toBe("municipal");
    expect(kindOf(undefined)).toBe("other");
    expect(names("SOME OTHER UTILITY")).toEqual({ utility: "SOME OTHER UTILITY", short: "SOME OTHER UTILITY" });
    expect(names("RAPPAHANNOCK ELECTRIC COOP").short).toBe("REC");
  });
});
