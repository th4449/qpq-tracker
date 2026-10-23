// scripts/ingest/election-results.test.ts
//
// Pins the result rule from migrations 292/299: election_results.won (and the
// vote columns) come only from a sourced results file that names its source.
// The FEC financial-summary and current-member seed paths used to write
// won = false / won = true by default; the site then showed Won/Lost labels
// no source supported.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { parseSourcedResults, electionResultPayload, isSourcedResult } = require("./election-results.js");

const base = {
  name: "Bernie Moreno",
  state: "OH",
  office: "US Senate",
  election_year: 2024,
  election_type: "general",
};

describe("election-results result rule", () => {
  it("leaves won and vote columns out of an unsourced row", () => {
    const row = electionResultPayload({ ...base, won: true, vote_count: 5 }, "e1", null);
    expect(row).not.toHaveProperty("won");
    expect(row).not.toHaveProperty("vote_count");
    expect(row).not.toHaveProperty("vote_percentage");
    expect(row).not.toHaveProperty("margin_of_victory");
  });

  it("writes won and the source keys for a sourced result", () => {
    const [r] = parseSourcedResults({
      source_url: "https://history.house.gov/Institution/Election-Statistics/2024election/",
      source: "Clerk of the House",
      retrieved_on: "2026-10-23",
      results: [{ ...base, won: true, vote_count: 2857383, vote_percentage: 50.09 }],
    });
    expect(isSourcedResult(r)).toBe(true);
    const row = electionResultPayload(r, "e1", null);
    expect(row.won).toBe(true);
    expect(row.vote_count).toBe(2857383);
    expect(row.metadata.result_source_url).toMatch(/^https:\/\//);
    expect(row.metadata.result_source).toBe("Clerk of the House");
  });

  it("keeps an existing row's result source when an unsourced path re-runs", () => {
    const existing = { result_source_url: "https://example.gov/r.xlsx", result_source: "FEC" };
    const row = electionResultPayload({ ...base, metadata: { fec_status: "C" } }, "e1", existing);
    expect(row).not.toHaveProperty("won");
    expect(row.metadata.result_source_url).toBe("https://example.gov/r.xlsx");
    expect(row.metadata.fec_status).toBe("C");
  });

  it("rejects a results file without a source", () => {
    expect(() => parseSourcedResults({ source: "x", results: [] })).toThrow(/source_url/);
    expect(() => parseSourcedResults({ source_url: "https://a.gov/f", results: [] })).toThrow(/source/);
    expect(() =>
      parseSourcedResults({ source_url: "https://a.gov/f", source: "x", results: [{ ...base }] }),
    ).toThrow(/won/);
  });

  it("has no hard-coded won value left in the script", () => {
    const src = readFileSync(new URL("./election-results.js", import.meta.url), "utf-8");
    expect(src).not.toMatch(/won:\s*(true|false)\b/);
    expect(src).not.toMatch(/winner_indicator/);
  });
});
