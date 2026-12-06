import { describe, expect, it } from "vitest";
import { changes, defaultFilters, extendPath, pathSchema, subtotal, walk, type PathEdge } from "./graph-path";

const [a, b, c, d] = [1, 2, 3, 4].map((n) => "00000000-0000-0000-0000-" + String(n).padStart(12, "0"));
const ab: PathEdge = { source: a, target: b, type: "donation", record: null };
const cb: PathEdge = { source: c, target: b, type: "ie_oppose", record: null };

describe("saved paths", () => {
  it("extends either end and preserves the direction of the underlying claim", () => {
    const first = extendPath(null, ab);
    const second = extendPath(first, cb);
    expect(walk(second.start, second.edges)).toEqual([a, b, c]);
    expect(second.edges[1]).toEqual(cb);
    const third = extendPath(second, { ...ab, source: d, target: a });
    expect(walk(third.start, third.edges)).toEqual([d, a, b, c]);
    expect(() => extendPath(second, ab)).toThrow();
    expect(() => extendPath(second, { ...ab, source: b, target: d })).toThrow();
  });
  it("rejects unconnected, cyclic and unbounded paths and invalid filter dates", () => {
    const spec = {
      version: 1,
      start: a,
      edges: [ab, cb],
      filters: { ...defaultFilters, cycle: "2024", from: "2023-01-01", to: "2024-12-31" },
    };
    expect(pathSchema.safeParse(spec).success).toBe(true);
    for (const edges of [[cb], [ab, ab], [{ ...ab, type: "unsupported" }], Array(13).fill(ab)])
      expect(pathSchema.safeParse({ ...spec, edges }).success).toBe(false);
    for (const from of ["2024-02-31", "2025-01-01"])
      expect(pathSchema.safeParse({ ...spec, filters: { ...spec.filters, from } }).success).toBe(false);
  });
  it("detects a revision to a citation even if the amount and total did not change", () => {
    const old = [
      { id: a, amount: 2.01, url: "https://example.com/1" },
      { id: b, amount: 3.21 },
    ];
    const now = [
      { ...old[0], url: "https://example.com/2" },
      { id: c, amount: 3.21 },
    ];
    expect(subtotal(old)).toBe(5.22);
    expect(subtotal(now)).toBe(subtotal(old));
    const delta = changes(old, now);
    expect(delta.revised.map((r) => r.id)).toEqual([a]);
    expect(delta.added.map((r) => r.id)).toEqual([c]);
    expect(delta.removed.map((r) => r.id)).toEqual([b]);
    expect(changes(old, [...old].reverse()).revised).toEqual([]);
  });
});
