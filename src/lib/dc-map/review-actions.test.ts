// src/lib/dc-map/review-actions.test.ts
//
// Review decisions write to local staging from a page, so their input is
// checked twice: here, before any SQL is built, and in the transaction,
// which refuses a split or merge whose parts do not hold exactly the
// original units. These pin the first check and the shape of the second.

import { describe, expect, it } from "vitest";
import { dollarQuote, parseReviewAction, reviewSql, type ProposalDraft } from "./review-actions";

const draft = (over: Partial<ProposalDraft> = {}): ProposalDraft => ({
  county: "Loudoun", name: "Part", name_source: "reviewer", lat: 39.0, lon: -77.45,
  pnnl_keys: ["building:1"], county_building_keys: [], county_campus_keys: [], lineage_applications: [],
  county_case_numbers: [], links: [], operators_osm: [], county_building_status: {}, flags: [], ...over,
});

describe("parseReviewAction", () => {
  it("accepts a well-formed decision and trims the reviewer", () => {
    expect(parseReviewAction({ action: "accept", key: "loudoun:campus:1", reviewer: "  KH " })).toEqual({ action: "accept", key: "loudoun:campus:1", reviewer: "KH", note: null });
  });

  it("refuses a decision with no reviewer, an odd key or an unknown action", () => {
    expect(() => parseReviewAction({ action: "accept", key: "loudoun:campus:1", reviewer: " " })).toThrow(/reviewer is required/);
    expect(() => parseReviewAction({ action: "accept", key: "x'; drop table", reviewer: "KH" })).toThrow(/not a proposal or unit key/);
    expect(() => parseReviewAction({ action: "delete", key: "loudoun:campus:1", reviewer: "KH" })).toThrow(/unknown action/);
  });

  it("refuses a split part that is empty, outside the counties, or carries an unknown flag", () => {
    const base = { action: "split", key: "loudoun:campus:1", reviewer: "KH" };
    expect(() => parseReviewAction({ ...base, parts: [draft()] })).toThrow(/two parts/);
    expect(() => parseReviewAction({ ...base, parts: [draft(), draft({ pnnl_keys: [] })] })).toThrow(/no mapped unit/);
    expect(() => parseReviewAction({ ...base, parts: [draft(), draft({ lat: 40.7, lon: -74 })] })).toThrow(/outside Loudoun/);
    expect(() => parseReviewAction({ ...base, parts: [draft(), draft({ flags: ["verified" as never] })] })).toThrow(/unknown flag/);
  });

  it("refuses a merge of a proposal with itself", () => {
    expect(() => parseReviewAction({ action: "merge", keys: ["pwc:a1", "pwc:a1"], reviewer: "KH", part: draft() })).toThrow(/itself/);
  });
});

describe("reviewSql", () => {
  it("accepts only a pending row and logs the reviewer", () => {
    const sql = reviewSql({ action: "accept", key: "pwc:REZ2020-00011", reviewer: "KH", note: null });
    expect(sql).toContain("status = 'pending'");
    expect(sql).toContain("'review_log'");
    expect(sql).toMatch(/if n <> 1 then raise exception/);
  });

  it("never reopens a row a split or merge replaced", () => {
    expect(reviewSql({ action: "reopen", key: "pwc:a1", reviewer: "KH", note: null })).toContain("not payload ? 'superseded_by'");
  });

  it("checks that split parts hold exactly the original units, then inserts both as pending reviewer rows", () => {
    const sql = reviewSql({ action: "split", key: "loudoun:campus:1", reviewer: "KH", note: null, parts: [draft(), draft({ pnnl_keys: ["building:2"] })] }, ["loudoun:r-aa", "loudoun:r-bb"]);
    expect(sql).toContain("if om is distinct from nm then raise exception");
    expect(sql).toContain("union all");
    expect(sql.match(/'review-controls'/g)).toHaveLength(2);
    expect(sql).toContain("superseded_by");
  });

  it("keeps quoting balanced whatever the reviewer types", () => {
    const sneaky = "a$dc$b$do$c";
    const sql = reviewSql({ action: "reject", key: "pwc:a1", reviewer: sneaky, note: "$dcx$" });
    expect(dollarQuote(sneaky)).toBe(`$dcx$${sneaky}$dcx$`);
    // The block's own tag must not occur inside it.
    const tag = /^do (\$[a-z]+\$)/.exec(sql)![1];
    expect(sql.split(tag)).toHaveLength(3);
  });
});
