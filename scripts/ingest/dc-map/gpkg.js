// scripts/ingest/dc-map/gpkg.js
//
// Reads GeoPackage geometry blobs without a GIS dependency. A blob is the
// "GP" header (version, flags, SRS id, optional envelope) followed by
// standard WKB. Only x and y are kept; Z and M are skipped. Also planar
// helpers for small areas in lon/lat: bounding box, area-weighted centroid
// and point-in-polygon. Used by pnnl-atlas.js (PLAN.md section 8).

const ENVELOPE_BYTES = [0, 32, 48, 48, 64];

function parseGpkgGeometry(buf) {
  if (buf.length < 8 || buf[0] !== 0x47 || buf[1] !== 0x50) throw new Error("not a GeoPackage geometry blob");
  const flags = buf[3];
  const le = (flags & 1) === 1;
  const envelopeBytes = ENVELOPE_BYTES[(flags >> 1) & 7];
  if (envelopeBytes === undefined) throw new Error(`bad envelope indicator in flags ${flags}`);
  const srsId = le ? buf.readInt32LE(4) : buf.readInt32BE(4);
  if ((flags >> 4) & 1) return { srsId, geometry: null };
  return { srsId, geometry: readWkb(buf, 8 + envelopeBytes).geometry };
}

function readWkb(buf, offset) {
  let pos = offset;
  const le = buf[pos] === 1;
  pos += 1;
  const u32 = () => { const v = le ? buf.readUInt32LE(pos) : buf.readUInt32BE(pos); pos += 4; return v; };
  const f64 = () => { const v = le ? buf.readDoubleLE(pos) : buf.readDoubleBE(pos); pos += 8; return v; };

  const raw = u32();
  // ISO WKB adds 1000 (Z), 2000 (M) or 3000 (ZM) to the type; EWKB sets
  // the two high bits instead.
  const base = raw & 0x0fffffff;
  const iso = Math.floor(base / 1000);
  const code = base % 1000;
  const dims = 2 + (iso === 1 || iso === 2 ? 1 : iso === 3 ? 2 : 0)
    + (raw & 0x80000000 ? 1 : 0) + (raw & 0x40000000 ? 1 : 0);

  const point = () => {
    const x = f64(), y = f64();
    pos += 8 * (dims - 2);
    return [x, y];
  };
  const line = () => { const n = u32(); const pts = []; for (let i = 0; i < n; i++) pts.push(point()); return pts; };
  const rings = () => { const n = u32(); const rs = []; for (let i = 0; i < n; i++) rs.push(line()); return rs; };
  const members = (expected) => {
    const n = u32();
    const out = [];
    for (let i = 0; i < n; i++) {
      const m = readWkb(buf, pos);
      if (m.geometry.type !== expected) throw new Error(`expected ${expected} inside a multi geometry, got ${m.geometry.type}`);
      out.push(m.geometry.coordinates);
      pos = m.end;
    }
    return out;
  };

  let geometry;
  switch (code) {
    case 1: geometry = { type: "Point", coordinates: point() }; break;
    case 2: geometry = { type: "LineString", coordinates: line() }; break;
    case 3: geometry = { type: "Polygon", coordinates: rings() }; break;
    case 4: geometry = { type: "MultiPoint", coordinates: members("Point") }; break;
    case 5: geometry = { type: "MultiLineString", coordinates: members("LineString") }; break;
    case 6: geometry = { type: "MultiPolygon", coordinates: members("Polygon") }; break;
    default: throw new Error(`unsupported WKB geometry type ${raw}`);
  }
  return { geometry, end: pos };
}

// Every [x, y] in a geometry, whatever its nesting.
function positions(geometry) {
  const out = [];
  const walk = (c) => { if (typeof c[0] === "number") out.push(c); else c.forEach(walk); };
  walk(geometry.coordinates);
  return out;
}

function bbox(geometry) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of positions(geometry)) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return [minX, minY, maxX, maxY];
}

// Signed area and first moments of one ring (shoelace).
function ringMoments(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j], [x1, y1] = ring[i];
    const cross = x0 * y1 - x1 * y0;
    a += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  return { a: a / 2, cx: cx / 6, cy: cy / 6 };
}

// Area-weighted centroid as [x, y]. Holes subtract. A point is itself; a
// degenerate polygon falls back to the mean of its positions.
function centroid(geometry) {
  if (geometry.type === "Point") return geometry.coordinates.slice();
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates]
    : geometry.type === "MultiPolygon" ? geometry.coordinates : null;
  if (polygons) {
    let a = 0, cx = 0, cy = 0;
    for (const polygon of polygons) {
      polygon.forEach((ring, k) => {
        const m = ringMoments(ring);
        // Outer rings count positive and holes negative, whatever the winding.
        const sign = (k === 0 ? 1 : -1) * Math.sign(m.a || 1);
        a += sign * m.a;
        cx += sign * m.cx;
        cy += sign * m.cy;
      });
    }
    if (Math.abs(a) > 1e-15) return [cx / a, cy / a];
  }
  const ps = positions(geometry);
  return [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
}

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// True when the point lies inside a Polygon or MultiPolygon, outside its holes.
function pointInPolygon(point, geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates]
    : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.some((polygon) => inRing(point, polygon[0]) && !polygon.slice(1).some((hole) => inRing(point, hole)));
}

// A point inside the shape. The centroid when it falls inside; otherwise the
// middle of the widest span across the shape at the centroid's latitude
// (an L-shaped campus can have its centroid outside it).
function interiorPoint(geometry) {
  const c = centroid(geometry);
  if (geometry.type === "Point" || pointInPolygon(c, geometry)) return c;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const y = c[1];
  let best = null;
  for (const polygon of polygons) {
    const xs = [];
    for (const ring of polygon) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      if (!best || xs[k + 1] - xs[k] > best[1] - best[0]) best = [xs[k], xs[k + 1]];
    }
  }
  return best ? [(best[0] + best[1]) / 2, y] : c;
}

// Rounds every coordinate to `digits` places (6 is about 0.1 m).
function roundGeometry(geometry, digits = 6) {
  const f = 10 ** digits;
  const walk = (c) => (typeof c[0] === "number" ? c.map((v) => Math.round(v * f) / f) : c.map(walk));
  return { type: geometry.type, coordinates: walk(geometry.coordinates) };
}

module.exports = { parseGpkgGeometry, readWkb, bbox, centroid, interiorPoint, pointInPolygon, roundGeometry };
