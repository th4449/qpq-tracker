// scripts/dc-map/geo/shapefile.js
//
// Reads ESRI shapefiles (.shp geometry, .dbf attributes) without a GIS
// dependency, for the Census TIGER files behind the map's base layer
// (PLAN.md sections 8 and 10). Supports null, polyline and polygon records,
// which is all TIGER roads and county boundaries use.

const fs = require("fs");

// Polygon parts are rings; a ring is outer when clockwise (shapefile rule)
// and a hole otherwise. Returns GeoJSON Polygon or MultiPolygon.
function ringsToPolygon(rings) {
  const area = (r) => r.reduce((a, [x0, y0], i) => { const [x1, y1] = r[(i + 1) % r.length]; return a + (x1 - x0) * (y1 + y0); }, 0);
  const inRing = ([x, y], r) => {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const polygons = [];
  const holes = [];
  for (const r of rings) (area(r) > 0 ? polygons.push([r]) : holes.push(r));
  for (const h of holes) {
    const home = polygons.find((p) => inRing(h[0], p[0]));
    if (home) home.push(h);
    else polygons.push([h.slice().reverse()]);
  }
  return polygons.length === 1 ? { type: "Polygon", coordinates: polygons[0] } : { type: "MultiPolygon", coordinates: polygons };
}

function readShp(file) {
  const b = fs.readFileSync(file);
  if (b.readInt32BE(0) !== 9994) throw new Error(`${file} is not a shapefile`);
  const shapes = [];
  let pos = 100;
  while (pos < b.length) {
    const contentBytes = b.readInt32BE(pos + 4) * 2;
    const start = pos + 8;
    const type = b.readInt32LE(start);
    if (type === 0) {
      shapes.push(null);
    } else if (type === 3 || type === 5) {
      const numParts = b.readInt32LE(start + 36);
      const numPoints = b.readInt32LE(start + 40);
      const partsAt = start + 44;
      const pointsAt = partsAt + 4 * numParts;
      const parts = [];
      for (let p = 0; p < numParts; p++) {
        const from = b.readInt32LE(partsAt + 4 * p);
        const to = p + 1 < numParts ? b.readInt32LE(partsAt + 4 * (p + 1)) : numPoints;
        const pts = [];
        for (let i = from; i < to; i++) pts.push([b.readDoubleLE(pointsAt + 16 * i), b.readDoubleLE(pointsAt + 16 * i + 8)]);
        parts.push(pts);
      }
      shapes.push(type === 3
        ? (parts.length === 1 ? { type: "LineString", coordinates: parts[0] } : { type: "MultiLineString", coordinates: parts })
        : ringsToPolygon(parts));
    } else {
      throw new Error(`${file}: unsupported shape type ${type}`);
    }
    pos = start + contentBytes;
  }
  return shapes;
}

function readDbf(file) {
  const b = fs.readFileSync(file);
  const count = b.readUInt32LE(4);
  const headerBytes = b.readUInt16LE(8);
  const recordBytes = b.readUInt16LE(10);
  const fields = [];
  for (let at = 32; b[at] !== 0x0d; at += 32) {
    fields.push({ name: b.toString("latin1", at, at + 11).replace(/\0.*$/, ""), type: String.fromCharCode(b[at + 11]), length: b[at + 16] });
  }
  const rows = [];
  for (let r = 0; r < count; r++) {
    let at = headerBytes + r * recordBytes + 1;
    const row = {};
    for (const f of fields) {
      const raw = b.toString("utf8", at, at + f.length).trim();
      row[f.name] = f.type === "N" || f.type === "F" ? (raw === "" ? null : Number(raw)) : raw;
      at += f.length;
    }
    rows.push(row);
  }
  return rows;
}

// Features from a .shp/.dbf pair given the path without extension.
function readShapefile(base) {
  const shapes = readShp(`${base}.shp`);
  const rows = readDbf(`${base}.dbf`);
  if (shapes.length !== rows.length) throw new Error(`${base}: ${shapes.length} shapes but ${rows.length} rows`);
  return shapes.map((geometry, i) => ({ type: "Feature", properties: rows[i], geometry }));
}

// Douglas–Peucker on lon/lat with the tolerance in metres at the line's
// latitude. Keeps both ends.
function simplifyLine(points, toleranceM) {
  if (points.length < 3) return points;
  const lat = points[0][1] * (Math.PI / 180);
  const kx = 111320 * Math.cos(lat), ky = 110540;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, z] = stack.pop();
    const [ax, ay] = [points[a][0] * kx, points[a][1] * ky];
    const [zx, zy] = [points[z][0] * kx, points[z][1] * ky];
    const dx = zx - ax, dy = zy - ay, len2 = dx * dx + dy * dy;
    let worst = -1, worstD = 0;
    for (let i = a + 1; i < z; i++) {
      const px = points[i][0] * kx - ax, py = points[i][1] * ky - ay;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worstD) { worstD = d; worst = i; }
    }
    if (worstD > toleranceM) { keep[worst] = 1; stack.push([a, worst], [worst, z]); }
  }
  return points.filter((_, i) => keep[i]);
}

module.exports = { readShp, readDbf, readShapefile, ringsToPolygon, simplifyLine };
