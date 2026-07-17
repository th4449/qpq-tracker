import { describe, expect, it } from "vitest";
import { buildEgoLayout, getEgoCanvasHeight } from "./ego-layout";

function makeNodeIds(neighborCount: number): string[] {
  return ["center", ...Array.from({ length: neighborCount }, (_, i) => `node-${i}`)];
}

describe("getEgoCanvasHeight", () => {
  it("keeps sparse graphs compact", () => {
    expect(getEgoCanvasHeight(1)).toBe(440);
    expect(getEgoCanvasHeight(9)).toBe(440);
  });

  it("adds vertical room for the default 25-neighbor dense graph", () => {
    expect(getEgoCanvasHeight(26)).toBe(592);
  });
});

describe("buildEgoLayout", () => {
  it("scatters a 25-neighbor graph organically with safe vertical gaps", () => {
    const nodeIds = makeNodeIds(25);
    const height = getEgoCanvasHeight(nodeIds.length);
    const positions = buildEgoLayout(nodeIds, "center", 960, height);
    const neighbors = nodeIds.slice(1).map((id) => positions.get(id)!);
    const left = neighbors.filter((position) => position.side === "left");
    const right = neighbors.filter((position) => position.side === "right");

    expect(left).toHaveLength(13);
    expect(right).toHaveLength(12);
    expect(new Set(left.map((position) => position.x.toFixed(2))).size).toBeGreaterThan(8);
    expect(new Set(right.map((position) => position.x.toFixed(2))).size).toBeGreaterThan(8);

    for (const column of [left, right]) {
      const sorted = [...column].sort((a, b) => a.y - b.y);
      const gaps: number[] = [];
      for (let i = 1; i < sorted.length; i += 1) {
        const gap = sorted[i].y - sorted[i - 1].y;
        gaps.push(gap);
        expect(gap).toBeGreaterThanOrEqual(32);
      }
      expect(new Set(gaps.map((gap) => gap.toFixed(2))).size).toBeGreaterThan(4);
    }
  });

  it("is deterministic for the same graph and viewport", () => {
    const nodeIds = makeNodeIds(25);
    const first = buildEgoLayout(nodeIds, "center", 960, 592);
    const second = buildEgoLayout(nodeIds, "center", 960, 592);

    expect(Array.from(second.entries())).toEqual(Array.from(first.entries()));
  });

  it("reserves outward label space on a mobile-width canvas", () => {
    const positions = buildEgoLayout(makeNodeIds(4), "center", 360, 440);
    const neighbors = Array.from(positions.values()).filter((position) => position.side !== "center");
    const left = neighbors.find((position) => position.side === "left")!;
    const right = neighbors.find((position) => position.side === "right")!;

    expect(left.labelX).toBeLessThan(left.x);
    expect(left.labelX - left.maxLabelWidth).toBeGreaterThanOrEqual(0);
    expect(right.labelX).toBeGreaterThan(right.x);
    expect(right.labelX + right.maxLabelWidth).toBeLessThanOrEqual(360);
  });

  it("keeps the selected entity centered", () => {
    const positions = buildEgoLayout(makeNodeIds(6), "center", 800, 440);
    expect(positions.get("center")).toMatchObject({
      x: 400,
      y: 220,
      side: "center",
      r: 24,
    });
  });
});
