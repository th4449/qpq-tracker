// src/lib/money-flow/layout.test.ts
// The /money-flow chart once dropped every gift from a sector PAC to a
// candidate's committee, because both ends were PACs. These tests hold the
// layout to: no drawable dollar is lost, and columns follow roles.

import { describe, expect, it } from "vitest";
import {
  buildFlowLayout,
  compactMoney,
  displayName,
  shortName,
  type GraphEdge,
  type GraphNode,
  type GraphPayload,
} from "./layout";

const node = (id: string, role: GraphNode["role"], kind = "pac", extra: Partial<GraphNode> = {}): GraphNode => ({
  id, entity_id: id.slice(2), label: id, kind, role, ...extra,
});
const gift = (source: string, target: string, amount: number, kind: GraphEdge["kind"] = "direct"): GraphEdge => ({
  source, target, type: "donation", kind, amount, count: 1,
});

function payload(nodes: GraphNode[], edges: GraphEdge[]): GraphPayload {
  return { nodes, edges };
}

describe("buildFlowLayout", () => {
  it("draws a sector PAC's gift to a candidate committee that is itself a PAC", () => {
    const layout = buildFlowLayout(payload(
      [node("m:boeing", "sector"), node("r:scalise-for-congress", "candidate", "pac")],
      [gift("m:boeing", "r:scalise-for-congress", 5000)],
    ));
    expect(layout).not.toBeNull();
    expect(layout!.links).toHaveLength(1);
    expect(layout!.links[0].amount).toBe(5000);
    expect(layout!.columns.map((c) => c.key)).toEqual(["sector", "recipient"]);
  });

  it("keeps every dollar: drawn bands sum to the edges sent", () => {
    const edges = [
      gift("s:donor", "m:pac-a", 900),
      gift("s:donor", "m:pac-b", 100),
      gift("m:pac-a", "r:cand", 400),
      gift("m:pac-a", "r:other_cand", 300),
      gift("m:pac-b", "r:party", 80),
      gift("m:pac-a", "r:cand", 150, "ie_oppose"),
      gift("s:donor", "r:cand", 25),
    ];
    const layout = buildFlowLayout(payload(
      [
        node("s:donor", "source", "person"), node("m:pac-a", "sector"), node("m:pac-b", "sector"),
        node("r:cand", "candidate", "person"), node("r:party", "party"),
        { id: "r:other_cand", entity_id: null, label: null, kind: "group", role: "candidate", members: 12 },
      ],
      edges,
    ))!;
    const drawn = layout.links.reduce((a, l) => a + l.amount, 0);
    expect(drawn).toBe(edges.reduce((a, e) => a + (e.amount ?? 0), 0));
    expect(layout.undrawn).toBe(0);
    expect(layout.nodes.find((n) => n.id === "r:other_cand")!.name).toBe("12 other candidates");
    // spending against is kept apart from gifts
    expect(layout.links.filter((l) => l.kind === "ie_oppose")).toHaveLength(1);
  });

  it("puts a PAC funded by another sector PAC one column to the right", () => {
    const layout = buildFlowLayout(payload(
      [
        node("s:donor", "source", "organization"), node("m:fairshake", "sector"), node("m:daj", "sector"),
        node("r:cand", "candidate", "person"),
      ],
      [
        gift("s:donor", "m:fairshake", 1000),
        gift("m:fairshake", "m:daj", 600),
        gift("m:daj", "r:cand", 550, "ie_support"),
        gift("m:fairshake", "r:cand", 300, "ie_support"),
      ],
    ))!;
    expect(layout.columns.map((c) => c.key)).toEqual(["source", "sector", "sector2", "recipient"]);
    expect(layout.nodes.find((n) => n.id === "m:daj")!.column).toBe("sector2");
    expect(layout.undrawn).toBe(0);
  });

  it("does not open a column for a small transfer, and reports it as undrawn", () => {
    const layout = buildFlowLayout(payload(
      [
        node("s:donor", "source", "person"), node("m:aipac", "sector"), node("m:dmfi", "sector"),
        node("r:cand", "candidate", "person"),
      ],
      [
        gift("s:donor", "m:dmfi", 1000),
        gift("m:aipac", "m:dmfi", 46),
        gift("m:aipac", "r:cand", 700),
        gift("m:dmfi", "r:cand", 70),
      ],
    ))!;
    expect(layout.columns.map((c) => c.key)).toEqual(["source", "sector", "recipient"]);
    expect(layout.undrawn).toBe(46);
  });

  it("links votes only from drawn recipients, and sizes no band by a vote", () => {
    const layout = buildFlowLayout(payload(
      [
        node("m:pac", "sector"), node("r:member", "candidate", "person"),
        node("o:bill", "outcome", "outcome", { label: "GENIUS Act", members: 1 }),
      ],
      [
        gift("m:pac", "r:member", 5000),
        { source: "r:member", target: "o:bill", type: "voted_on", vote_position: "Yea" },
        { source: "r:absent", target: "o:bill", type: "voted_on", vote_position: "Nay" },
      ],
    ))!;
    expect(layout.votes).toHaveLength(1);
    expect(layout.links).toHaveLength(1);
    expect(layout.columns.at(-1)!.key).toBe("outcome");
  });

  it("returns null when there is no money to draw", () => {
    expect(buildFlowLayout(payload([node("m:pac", "sector")], []))).toBeNull();
    expect(buildFlowLayout(null)).toBeNull();
  });
});

describe("names and figures", () => {
  it("sets FEC capitals in title case and keeps known initialisms", () => {
    expect(displayName("AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE POLITICAL ACTION COMMITTEE", "pac"))
      .toBe("American Israel Public Affairs Committee PAC");
    expect(displayName("NRCC", "pac")).toBe("NRCC");
    expect(displayName("BLUE WAVE ACTION D/B/A BWA", "pac")).toBe("Blue Wave Action d/b/a BWA");
    expect(displayName("United Democracy Project", "pac")).toBe("United Democracy Project");
  });

  it("shows people without middle initials, titles or inverted order", () => {
    expect(displayName("KIM, DAVID", "person")).toBe("David Kim");
    expect(displayName("Gary M. Lauder", "person")).toBe("Gary Lauder");
    expect(displayName("Don Rep. Davis", "person")).toBe("Don Davis");
    expect(displayName("Jr. Angus King", "person")).toBe("Angus King");
    expect(displayName("King, Angus S. Jr.", "person")).toBe("Angus King");
  });

  it("keeps a closing PAC when a name is shortened", () => {
    const org = shortName("American Israel Public Affairs Committee", 24);
    const pac = shortName("American Israel Public Affairs Committee PAC", 24);
    expect(org).not.toBe(pac);
    expect(pac.endsWith(" PAC")).toBe(true);
    expect(pac.length).toBeLessThanOrEqual(24);
  });

  it("writes compact dollar figures", () => {
    expect(compactMoney(198_353_794)).toBe("$198M");
    expect(compactMoney(9_865_493)).toBe("$9.9M");
    expect(compactMoney(51_000)).toBe("$51K");
    expect(compactMoney(6_500)).toBe("$6.5K");
    expect(compactMoney(500)).toBe("$500");
  });
});
