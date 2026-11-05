// src/lib/dc-map/imagery.ts
//
// The aerial view's tiles: the Virginia Base Mapping Program's most recent
// orthoimagery, from the Virginia Geographic Information Network (VGIN). The
// map's d3.geoMercator and the service's Web Mercator share one formula, so a
// tile's corners follow from the projection's scale and translate alone.

export const IMAGERY_SERVICE = "https://vginmaps.vdem.virginia.gov/arcgis/rest/services/VBMP_Imagery/MostRecentImagery_WGS/MapServer";

// The service caches tiles through level 19, about 0.3 meters a pixel.
export const IMAGERY_MAX_ZOOM = 19;

// More than a view ever needs. A bad transform must not ask the state's server
// for thousands of tiles.
const MAX_TILES = 120;

export type ImageryView = {
  scale: number;
  translate: [number, number];
  // The zoom transform.
  k: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ImageryTile = {
  key: string;
  z: number;
  col: number;
  row: number;
  // In the projection's pixels, the coordinates the zoom layer draws in.
  left: number;
  top: number;
  size: number;
  url: string;
};

// The level whose tiles show at 128 to 256 screen pixels, sharp on most screens.
export function imageryZoom(scale: number, k: number): number {
  const z = Math.ceil(Math.log2((scale * k * 2 * Math.PI) / 256));
  return Math.max(0, Math.min(IMAGERY_MAX_ZOOM, z));
}

export function imageryTiles(view: ImageryView): ImageryTile[] {
  const { scale, translate: [tx, ty], k, x, y, width, height } = view;
  const z = imageryZoom(scale, k);
  const n = 2 ** z;
  const span = (2 * Math.PI) / n;
  const size = span * scale;
  const colOf = (px: number) => Math.floor(((px - tx) / scale + Math.PI) / span);
  const rowOf = (py: number) => Math.floor(((py - ty) / scale + Math.PI) / span);
  const col0 = Math.max(0, colOf(-x / k));
  const col1 = Math.min(n - 1, colOf((width - x) / k));
  const row0 = Math.max(0, rowOf(-y / k));
  const row1 = Math.min(n - 1, rowOf((height - y) / k));
  if ((col1 - col0 + 1) * (row1 - row0 + 1) > MAX_TILES) return [];
  const tiles: ImageryTile[] = [];
  for (let row = row0; row <= row1; row++) {
    for (let col = col0; col <= col1; col++) {
      tiles.push({
        key: `${z}/${row}/${col}`,
        z,
        col,
        row,
        left: tx + scale * (col * span - Math.PI),
        top: ty + scale * (row * span - Math.PI),
        size,
        url: `${IMAGERY_SERVICE}/tile/${z}/${row}/${col}`,
      });
    }
  }
  return tiles;
}
