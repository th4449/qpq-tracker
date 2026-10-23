// src/lib/queries/election-impact.test.ts
// Mapping rules for the Elections page payload: won is only exposed when a
// result source is attached, numeric strings from jsonb become numbers, and
// the three money kinds stay separate.

import { describe, it, expect } from "vitest";
import { mapRace, mapStats2024 } from "./election-impact";

const base = {
  rowId: "r1",
  candidateId: "c1",
  candidateName: "Jane Doe",
  party: "D",
  office: "US Senate",
  state: "MI",
  district: null,
  electionYear: 2024,
  electionDate: "2024-11-05",
  won: false,
  resultSourced: false,
  resultSourceUrl: null,
  incumbent: null,
  totalRaised: "51937060.2",
  totalRaisedSourced: true,
  sourceUrl: "https://www.fec.gov/data/elections/senate/MI//2024/",
  totalPacMoney: "31000",
  ieSupportMoney: "3272445.45",
  ieOpposingMoney: "43506640.27",
  topDonors: [
    { entityId: "d1", name: "LCV VICTORY FUND", type: "pac", totalGiven: "1000000", kind: "ie_support" as const, sectors: null },
    { entityId: "d2", name: "Some PAC", type: "pac", totalGiven: "5000", kind: "direct" as const, sectors: ["energy_fossil_fuels"] },
  ],
  topOpposers: [
    { entityId: "d3", name: "Senate Leadership Fund", type: "pac", totalGiven: "40000000", kind: "ie_oppose" as const, sectors: [] },
  ],
  keyVotes: [
    { outcomeId: "o1", title: "Ratepayer Protection Act", votePosition: "nay", status: "passed", voteDate: "2026-09-30" },
  ],
  votesAfterCount: 44,
  votesBeforeCount: 56,
};

describe("mapRace", () => {
  it("hides won unless the row has a sourced result", () => {
    const unsourced = mapRace(base);
    expect(unsourced.won).toBeNull();
    expect(unsourced.resultSourced).toBe(false);

    const sourced = mapRace({ ...base, won: true, resultSourced: true, resultSourceUrl: "https://example.gov/results" });
    expect(sourced.won).toBe(true);
    expect(sourced.resultSourceUrl).toBe("https://example.gov/results");
  });

  it("keeps direct PAC giving, IE support and IE oppose as separate numbers", () => {
    const r = mapRace(base);
    expect(r.totalPacMoney).toBe(31000);
    expect(r.ieSupportMoney).toBeCloseTo(3272445.45, 2);
    expect(r.ieOpposingMoney).toBeCloseTo(43506640.27, 2);
    expect(r.totalRaised).toBeCloseTo(51937060.2, 2);
    expect(r.totalRaisedSourced).toBe(true);
  });

  it("labels each donor by kind and collects supporter sectors", () => {
    const r = mapRace(base);
    expect(r.topDonors.map((d) => d.kind)).toEqual(["ie_support", "direct"]);
    expect(r.topDonors[0].sectors).toEqual([]);
    expect(r.donorSectors).toEqual(["energy_fossil_fuels"]);
    expect(r.topOpposers[0].kind).toBe("ie_oppose");
    expect(r.topOpposers[0].totalGiven).toBe(40000000);
  });

  it("carries post-election vote counts and dates", () => {
    const r = mapRace(base);
    expect(r.votesAfterCount).toBe(44);
    expect(r.votesBeforeCount).toBe(56);
    expect(r.keyVotes[0].voteDate).toBe("2026-09-30");
  });

  it("tolerates null arrays and null total_raised", () => {
    const r = mapRace({ ...base, topDonors: null, topOpposers: null, keyVotes: null, totalRaised: null, totalRaisedSourced: false });
    expect(r.topDonors).toEqual([]);
    expect(r.keyVotes).toEqual([]);
    expect(r.totalRaised).toBeNull();
    expect(r.donorSectors).toEqual([]);
  });
});

describe("mapStats2024", () => {
  it("maps snake_case SQL stats and returns zeros when absent", () => {
    expect(mapStats2024(null).backedDirect).toBe(0);
    const s = mapStats2024({
      candidates: 699,
      backed_direct: 156,
      backed_ie: 227,
      sourced_results: 0,
      backed_direct_sourced: 0,
      backed_direct_winners: 0,
      opposed_sourced: 0,
      opposed_defeats: 0,
      pac_direct_total: "10995820.96",
      ie_support_total: "253841635.37",
      ie_oppose_total: "817684728.72",
    });
    expect(s.candidates).toBe(699);
    expect(s.backedDirect).toBe(156);
    expect(s.pacDirectTotal).toBeCloseTo(10995820.96, 2);
    expect(s.ieOpposeTotal).toBeCloseTo(817684728.72, 2);
  });
});
