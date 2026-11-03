// scripts/ingest/dc-map/va-north.js
//
// Prince William's GIS stores geometry in NAD83 / Virginia North, US survey
// feet (EPSG:2283, the server's wkid 102746). The server's own reprojection
// to WGS84 runs ten times slower and times out under load, so the PWC
// loader asks for native coordinates and converts them here: the inverse of
// the ellipsoidal Lambert conformal conic projection (Snyder, Map
// Projections: A Working Manual, USGS PP 1395, eqs. 15-1 to 15-11 and
// 7-9), on GRS80. NAD83 is taken as WGS84; the two differ by about a metre
// here, below the precision the map uses.

const A = 6378137;
const F = 1 / 298.257222101;
const E = Math.sqrt(2 * F - F * F);
const FT_US = 1200 / 3937;
const RAD = Math.PI / 180;

// EPSG:2283 parameters.
const LAT1 = (39 + 12 / 60) * RAD;
const LAT2 = (38 + 2 / 60) * RAD;
const LAT0 = (37 + 40 / 60) * RAD;
const LON0 = -78.5 * RAD;
const X0 = 3500000;
const Y0 = 2000000;

const m = (phi) => Math.cos(phi) / Math.sqrt(1 - E * E * Math.sin(phi) ** 2);
const t = (phi) => Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2);

const N = (Math.log(m(LAT1)) - Math.log(m(LAT2))) / (Math.log(t(LAT1)) - Math.log(t(LAT2)));
const FF = m(LAT1) / (N * t(LAT1) ** N);
const RHO0 = A * FF * t(LAT0) ** N;

// [x, y] in US survey feet to [lon, lat] in degrees.
function toLonLat([xFt, yFt]) {
  const x = xFt * FT_US - X0;
  const y = RHO0 - (yFt * FT_US - Y0);
  const rho = Math.sign(N) * Math.hypot(x, y);
  const theta = Math.atan2(Math.sign(N) * x, Math.sign(N) * y);
  const tt = (rho / (A * FF)) ** (1 / N);
  let phi = Math.PI / 2 - 2 * Math.atan(tt);
  for (let i = 0; i < 15; i++) {
    const next = Math.PI / 2 - 2 * Math.atan(tt * ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2));
    if (Math.abs(next - phi) < 1e-12) { phi = next; break; }
    phi = next;
  }
  return [(theta / N + LON0) / RAD, phi / RAD];
}

// An Esri geometry (point, rings or paths) with every coordinate converted.
function esriToLonLat(g) {
  if (!g) return g;
  if (typeof g.x === "number") {
    const [x, y] = toLonLat([g.x, g.y]);
    return { x, y };
  }
  const walk = (parts) => parts.map((part) => part.map((p) => toLonLat(p)));
  if (g.rings) return { rings: walk(g.rings) };
  if (g.paths) return { paths: walk(g.paths) };
  return g;
}

module.exports = { toLonLat, esriToLonLat, WKID: 102746 };
