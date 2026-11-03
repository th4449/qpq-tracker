// scripts/ingest/dc-map/gpkg.test.ts
//
// The PNNL loader reads GeoPackage blobs with a hand-written WKB parser
// (PLAN.md section 8, no new dependency). These pin the header handling,
// byte order, Z skipping, multi geometries, the centroid with holes, and
// the county rule that keeps Polk County, Iowa (also FIPS 153) out.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseGpkgGeometry, bbox, centroid, interiorPoint, pointInPolygon, roundGeometry } = require("./gpkg.js");
const { countyFor, buildCandidates } = require("./pnnl-atlas.js");
const { assertLocal, dollarQuote } = require("./staging.js");

type Pt = [number, number];

// Builds WKB by hand. le = little-endian; z adds a Z value per point (ISO).
function wkb(le: boolean, type: number, body: (w: Writer) => void): Buffer {
  const w = new Writer(le);
  w.u8(le ? 1 : 0);
  w.u32(type);
  body(w);
  return w.done();
}
class Writer {
  parts: Buffer[] = [];
  constructor(public le: boolean) {}
  u8(v: number) { this.parts.push(Buffer.from([v])); }
  u32(v: number) { const b = Buffer.alloc(4); this.le ? b.writeUInt32LE(v) : b.writeUInt32BE(v); this.parts.push(b); }
  f64(v: number) { const b = Buffer.alloc(8); this.le ? b.writeDoubleLE(v) : b.writeDoubleBE(v); this.parts.push(b); }
  raw(b: Buffer) { this.parts.push(b); }
  done() { return Buffer.concat(this.parts); }
}
const ring = (w: Writer, pts: Pt[]) => { w.u32(pts.length); pts.forEach(([x, y]) => { w.f64(x); w.f64(y); }); };
const polygonWkb = (le: boolean, rings: Pt[][]) => wkb(le, 3, (w) => { w.u32(rings.length); rings.forEach((r) => ring(w, r)); });

// GP header: magic, version 0, flags (byte order bit 0, envelope bits 1-3), SRS id, envelope.
function gpkg(le: boolean, envelope: number, srs: number, body: Buffer): Buffer {
  const h = Buffer.alloc(8);
  h.write("GP", 0, "ascii");
  h[2] = 0;
  h[3] = (le ? 1 : 0) | (envelope << 1);
  le ? h.writeInt32LE(srs, 4) : h.writeInt32BE(srs, 4);
  const envBytes = [0, 32, 48, 48, 64][envelope];
  return Buffer.concat([h, Buffer.alloc(envBytes), body]);
}

const square: Pt[] = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
const hole: Pt[] = [[0, 0], [0, 2], [2, 2], [2, 0], [0, 0]];

describe("parseGpkgGeometry", () => {
  it("reads a little-endian point with no envelope", () => {
    const blob = gpkg(true, 0, 4326, wkb(true, 1, (w) => { w.f64(-77.45); w.f64(39.02); }));
    expect(parseGpkgGeometry(blob)).toEqual({ srsId: 4326, geometry: { type: "Point", coordinates: [-77.45, 39.02] } });
  });

  it("skips a 32-byte envelope and reads a big-endian polygon", () => {
    const { srsId, geometry } = parseGpkgGeometry(gpkg(false, 1, 4326, polygonWkb(false, [square])));
    expect(srsId).toBe(4326);
    expect(geometry).toEqual({ type: "Polygon", coordinates: [square] });
  });

  it("drops Z from an ISO point and reads a mixed-order multipolygon", () => {
    const z = wkb(true, 1001, (w) => { w.f64(1); w.f64(2); w.f64(99); });
    expect(parseGpkgGeometry(gpkg(true, 0, 4326, z)).geometry).toEqual({ type: "Point", coordinates: [1, 2] });
    const multi = wkb(true, 6, (w) => { w.u32(2); w.raw(polygonWkb(false, [square])); w.raw(polygonWkb(true, [hole])); });
    const g = parseGpkgGeometry(gpkg(true, 1, 4326, multi)).geometry;
    expect(g.type).toBe("MultiPolygon");
    expect(g.coordinates).toEqual([[square], [hole]]);
  });

  it("refuses a blob without the GP header, and reports an empty geometry", () => {
    expect(() => parseGpkgGeometry(polygonWkb(true, [square]))).toThrow(/GeoPackage/);
    const empty = gpkg(true, 0, 4326, Buffer.alloc(0));
    empty[3] |= 1 << 4;
    expect(parseGpkgGeometry(empty).geometry).toBeNull();
  });
});

describe("planar helpers", () => {
  it("computes bbox and an area-weighted centroid that respects holes", () => {
    const solid = { type: "Polygon", coordinates: [square] };
    expect(bbox(solid)).toEqual([0, 0, 4, 4]);
    expect(centroid(solid)).toEqual([2, 2]);
    // 16 - 4 area; the hole pulls the centroid away from the origin corner.
    const [cx, cy] = centroid({ type: "Polygon", coordinates: [square, hole] });
    expect(cx).toBeCloseTo((16 * 2 - 4 * 1) / 12, 10);
    expect(cy).toBeCloseTo((16 * 2 - 4 * 1) / 12, 10);
  });

  it("finds points inside polygons, outside holes", () => {
    const g = { type: "MultiPolygon", coordinates: [[square, hole]] };
    expect(pointInPolygon([3, 3], g)).toBe(true);
    expect(pointInPolygon([1, 1], g)).toBe(false);
    expect(pointInPolygon([5, 5], g)).toBe(false);
  });

  it("gives a point inside an L-shaped outline whose centroid falls outside it", () => {
    // An L of two 4x1 bars: the centroid (1.5, 1.5) is in the notch.
    const ell = { type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4], [0, 0]]] };
    expect(pointInPolygon(centroid(ell), ell)).toBe(false);
    expect(pointInPolygon(interiorPoint(ell), ell)).toBe(true);
    expect(interiorPoint({ type: "Polygon", coordinates: [square] })).toEqual([2, 2]);
  });

  it("rounds coordinates to six places", () => {
    expect(roundGeometry({ type: "Point", coordinates: [-77.123456789, 39.987654321] }).coordinates).toEqual([-77.123457, 39.987654]);
  });
});

describe("pnnl-atlas", () => {
  it("matches on state and county, so Polk County, Iowa (153) is out", () => {
    expect(countyFor("VA", "107")).toBe("Loudoun");
    expect(countyFor("VA", "153")).toBe("Prince William");
    expect(countyFor("IA", "153")).toBeNull();
    expect(countyFor("VA", "059")).toBeNull();
  });

  it("builds ODbL candidates and records which campus holds each building", () => {
    const campus = gpkg(true, 1, 4326, wkb(true, 6, (w) => { w.u32(1); w.raw(polygonWkb(true, [square])); }));
    const building = gpkg(true, 1, 4326, polygonWkb(true, [[[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]]));
    const outside = gpkg(true, 1, 4326, polygonWkb(true, [[[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]]]));
    const row = (layer: string, id: string, blob: Buffer, extra: object = {}) => ({
      layer, fid: 1, id, state_abb: "VA", county: "Loudoun County", county_id: "107", operator: "", ref: null,
      name: " ", sqft: 1234.4, lon: 0, lat: 0, type: layer, geom_hex: blob.toString("hex"), ...extra,
    });
    const out = buildCandidates([row("campus", "c1", campus), row("building", "b1", building), row("building", "b2", outside)]);
    const byKey = Object.fromEntries(out.map((c: { pnnl_key: string }) => [c.pnnl_key, c]));
    expect(byKey["campus:c1"].buildings).toEqual(["building:b1"]);
    expect(byKey["building:b1"].in_campus).toEqual(["campus:c1"]);
    expect(byKey["building:b2"].in_campus).toEqual([]);
    expect(byKey["building:b1"]).toMatchObject({ license: "ODbL-1.0", provenance: "pnnl", name: null, operator: null, footprint_sqft: 1234 });
    expect(byKey["building:b1"]).not.toHaveProperty("stated_sqft");
    expect(() => buildCandidates([row("building", "x", building, { state_abb: "IA", county_id: "153" })])).toThrow(/outside/);
  });

  it("writes to this machine only, and quotes JSON safely", () => {
    expect(() => assertLocal("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).not.toThrow();
    expect(() => assertLocal("postgresql://u:p@db.nutvmlnldtsvpqamrurt.supabase.co:5432/postgres")).toThrow(/refusing/);
    expect(dollarQuote('{"a":"$dc$"}')).toBe('$dcx${"a":"$dc$"}$dcx$');
  });
});
