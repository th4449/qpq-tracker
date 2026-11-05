import { describe, expect, it } from "vitest";
import { geoMercator } from "d3";
import { IMAGERY_MAX_ZOOM, imageryTiles, imageryZoom } from "./imagery";

// Ashburn, Virginia. The standard Web Mercator tile formula puts this point in
// row 50083, column 37326 at level 17.
const ASHBURN: [number, number] = [-77.48, 39.02];

// Roughly the map's fit of the two counties into a 509-pixel column.
const projection = geoMercator().scale(30000).translate([40000, 15000]);
const base = { scale: projection.scale(), translate: projection.translate() as [number, number], width: 509, height: 600 };

function centeredOn(point: [number, number], k: number) {
  const [px, py] = projection(point)!;
  return { ...base, k, x: base.width / 2 - k * px, y: base.height / 2 - k * py };
}

describe("imageryZoom", () => {
  it("picks a level by how far the map is zoomed, and stops at the service's last", () => {
    expect(imageryZoom(30000, 1)).toBe(10);
    expect(imageryZoom(30000, 40)).toBe(15);
    expect(imageryZoom(30000, 400)).toBe(19);
    expect(imageryZoom(30000, 4000)).toBe(IMAGERY_MAX_ZOOM);
  });
});

describe("imageryTiles", () => {
  it("places the tile holding a point around that point's projected position", () => {
    const k = 128;
    const tiles = imageryTiles(centeredOn(ASHBURN, k));
    const [px, py] = projection(ASHBURN)!;
    const holding = tiles.filter((t) => px >= t.left && px < t.left + t.size && py >= t.top && py < t.top + t.size);
    expect(holding).toHaveLength(1);
    expect(holding[0].z).toBe(17);
    expect([holding[0].row, holding[0].col]).toEqual([50083, 37326]);
    expect(holding[0].url).toMatch(/\/MapServer\/tile\/17\/50083\/37326$/);
  });

  it("covers the whole view, and stays a small set", () => {
    for (const k of [1, 6, 40, 128, 400]) {
      const view = centeredOn(ASHBURN, k);
      const tiles = imageryTiles(view);
      const screen = (v: number, t: number) => v * k + t;
      expect(Math.min(...tiles.map((t) => screen(t.left, view.x)))).toBeLessThanOrEqual(0);
      expect(Math.min(...tiles.map((t) => screen(t.top, view.y)))).toBeLessThanOrEqual(0);
      expect(Math.max(...tiles.map((t) => screen(t.left + t.size, view.x)))).toBeGreaterThanOrEqual(view.width);
      expect(Math.max(...tiles.map((t) => screen(t.top + t.size, view.y)))).toBeGreaterThanOrEqual(view.height);
      expect(tiles.length).toBeLessThanOrEqual(36);
    }
  });

  it("asks for nothing when a transform would ask for too much", () => {
    expect(imageryTiles({ ...base, k: 1, x: 0, y: 0, width: 5e6, height: 5e6 })).toEqual([]);
  });
});
