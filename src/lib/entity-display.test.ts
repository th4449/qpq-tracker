// src/lib/entity-display.test.ts
import { describe, expect, it } from "vitest";
import { fecBadge, relationshipDetail } from "./entity-display";

describe("fecBadge", () => {
  it("words a failed comparison as a dated reading", () => {
    const b = fecBadge({
      fec_verified: false,
      fec_divergence_pct: { cycle: 2024, inflow: 98.03, outflow: 1.76, audited_at: "2026-05-31T21:13:42.628Z" },
    });
    expect(b?.kind).toBe("differs");
    expect(b?.label).toBe("Differed from FEC by 98% (2024 cycle, May 2026 check)");
    expect(b?.title).toContain("2024 cycle alone");
  });

  it("reports the weaker side when verified", () => {
    const b = fecBadge({
      fec_verified: true,
      fec_divergence_pct: { inflow: 5.3, outflow: 5.2, audited_at: "2026-11-16T00:00:00Z", basis: "Receipts against FEC receipts" },
    });
    expect(b?.kind).toBe("verified");
    expect(b?.label).toBe("FEC verified");
    expect(b?.title).toContain("within 5%");
    expect(b?.title).toContain("Nov 2026");
  });

  it("stops at 100% and says the tracked rows exceed the FEC figure", () => {
    const b = fecBadge({
      fec_verified: false,
      fec_divergence_pct: {
        cycle: 2024, inflow: 97.6, outflow: 161802, audited_at: "2026-11-16T19:00:00Z",
        basis: "Tracked itemized receipts $1.3M against FEC receipts less unitemized gifts $52.9M",
      },
    });
    expect(b?.label).toBe("Differed from FEC by more than 100% (2024 cycle, Nov 2026 check)");
    expect(b?.title).not.toContain("161802");
    expect(b?.title).toContain("exceed the FEC figure");
    expect(b?.title).toContain("$52.9M");
  });

  it("prints 100% as it is", () => {
    const b = fecBadge({
      fec_verified: false,
      fec_divergence_pct: { cycle: 2024, inflow: 100, outflow: null, audited_at: "2026-11-16T19:00:00Z" },
    });
    expect(b?.label).toBe("Differed from FEC by 100% (2024 cycle, Nov 2026 check)");
  });

  it("names the cycle on a verified badge", () => {
    const b = fecBadge({
      fec_verified: true,
      fec_divergence_pct: { cycle: 2024, inflow: 1.5, outflow: 0.4, audited_at: "2026-11-23T00:00:00Z" },
    });
    expect(b?.label).toBe("FEC verified, 2024 cycle");
    expect(b?.title).toContain("2024 cycle rows within 2%");
  });

  it("gives no badge when there was nothing to compare", () => {
    expect(fecBadge({ fec_verified: null, fec_divergence_pct: { cycle: 2024, inflow: null, outflow: null } })).toBeNull();
  });

  it("returns nothing when no comparison is stored", () => {
    expect(fecBadge({})).toBeNull();
  });
});

describe("relationshipDetail", () => {
  it("drops a frozen gift figure", () => {
    expect(relationshipDetail("donated_to", "Donated $77,748 to TRUMP 47 COMMITTEE, INC.")).toBe(
      "Amounts are in the donation tables on this page",
    );
    expect(relationshipDetail("donated_to", "$90,000.00 across 6 contributions")).toBe(
      "Amounts are in the donation tables on this page",
    );
  });

  it("leaves other descriptions alone", () => {
    expect(relationshipDetail("lobbied_for", "Lobbied on H.R. 1")).toBe("Lobbied on H.R. 1");
    expect(relationshipDetail("donated_to", "Inaugural committee contribution")).toBe("Inaugural committee contribution");
  });
});
