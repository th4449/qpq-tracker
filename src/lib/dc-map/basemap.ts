// src/lib/dc-map/basemap.ts
//
// Decodes the map's base layer files (public/data/dc-map/base.json and
// streets.json, built by scripts/dc-map/geo/build-basemap.js from Census
// TIGER). Roads are stored as integer deltas at 1/scale degrees.

export type RoadClass = "interstate" | "highway" | "ramp" | "local" | "private" | "service";

export type EncodedRoad = { n: string | null; k: RoadClass; p: number[][] };

export type BaseFile = {
  scale: number;
  attribution: string;
  built: string;
  counties: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { geoid: string; name: string; in_scope: boolean }>[];
  roads: EncodedRoad[];
};

export type StreetsFile = Omit<BaseFile, "counties">;

export type Road = { name: string | null; kind: RoadClass; geometry: GeoJSON.MultiLineString };

export function decodeLine(deltas: number[], scale: number): [number, number][] {
  const out: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < deltas.length; i += 2) {
    x += deltas[i];
    y += deltas[i + 1];
    out.push([x / scale, y / scale]);
  }
  return out;
}

// D3 draws on the sphere: an outer ring must run clockwise and a hole
// counterclockwise, or the shape is read as the whole globe minus it.
// OpenStreetMap outlines (and RFC 7946 GeoJSON) run the other way.
type Ring = GeoJSON.Position[];
const planarArea = (ring: Ring) => ring.reduce((a, p, i) => {
  const q = ring[(i + 1) % ring.length];
  return a + p[0] * q[1] - q[0] * p[1];
}, 0);
const orient = (ring: Ring, clockwise: boolean) => ((planarArea(ring) < 0) === clockwise ? ring : ring.slice().reverse());

export function rewindForD3<G extends GeoJSON.Polygon | GeoJSON.MultiPolygon>(geometry: G): G {
  const polygon = (rings: Ring[]) => rings.map((r, i) => orient(r, i === 0));
  return (geometry.type === "Polygon"
    ? { type: "Polygon", coordinates: polygon(geometry.coordinates) }
    : { type: "MultiPolygon", coordinates: geometry.coordinates.map(polygon) }) as G;
}

export function decodeRoads(file: { scale: number; roads: EncodedRoad[] }): Road[] {
  return file.roads.map((r) => ({
    name: r.n,
    kind: r.k,
    geometry: { type: "MultiLineString", coordinates: r.p.map((part) => decodeLine(part, file.scale)) },
  }));
}

// District lines (public/data/dc-map/districts.json, built by
// scripts/dc-map/geo/build-districts.js from the two counties' GIS).
export type DistrictKind = "supervisor" | "va_senate" | "va_house" | "congress";
export type DistrictsFile = {
  scale: number;
  built: string;
  attribution: string;
  note: string;
  districts: { kind: DistrictKind; county: string; label: string; label_point: [number, number]; p: number[][][] }[];
};

export function decodeDistricts(file: DistrictsFile) {
  return file.districts.map((d) => ({
    ...d,
    geometry: { type: "MultiPolygon", coordinates: d.p.map((rings) => rings.map((r) => decodeLine(r, file.scale))) } as GeoJSON.MultiPolygon,
  }));
}
