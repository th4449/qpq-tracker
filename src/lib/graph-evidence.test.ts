import { describe, expect, it } from "vitest";
import { edgesAtPoint, publicSource, withRelatedSpending, type EvidenceEdge } from "./graph-evidence";

const positions = new Map([["a", { x: 0, y: 0 }], ["b", { x: 100, y: 0 }]]);
const relation: EvidenceEdge = { source: "a", target: "b", sourceName: "A", targetName: "B", type: "opposed", verb: "opposed" };
const money = { ...relation, type: "ie_oppose", amount: 10 };
const reversed = { ...money, source: "b", target: "a" };

describe("graph evidence", () => {
  it("preserves overlapping records and directions when selecting a stroke", () => {
    expect(edgesAtPoint({ x: 50, y: 4 }, [relation, money, reversed], positions, 5)).toEqual([relation, money, reversed]);
    expect(edgesAtPoint({ x: 110, y: 0 }, [money], positions, 5)).toEqual([]);
    expect(edgesAtPoint({ x: 50, y: 6 }, [money], positions, 5)).toEqual([]);
  });
  it("links an opposition narrative to the same spender, candidate and position", () => {
    expect(withRelatedSpending(relation, [relation, money, reversed, { ...money, type: "ie_support" }])).toEqual([relation, money]);
  });
  it("only offers navigable public source protocols", () => {
    expect(publicSource("javascript:alert(1)")).toBeNull();
    expect(publicSource("https://www.fec.gov/data/")).toBe("https://www.fec.gov/data/");
  });
});
