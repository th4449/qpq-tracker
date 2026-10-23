// scripts/score/crypto-anomaly-score.test.ts
//
// Guards the pure helpers of the crypto anomaly scorer. Corrections of
// 2026-10-23 covered here: weekend token moves were compared with a benchmark
// return of 0 (tokens trade 7 days, the macro basket 5); decoupling and
// magnitude used |z| so a move against the event's direction scored like one
// with it; influence double counted money sent into another crypto-linked
// entity and ignored the standard exclusions; the lobbying test scanned a
// whole lifetime of filings with a pattern that matched "securities"; and
// nothing flagged events sitting on top of a market-wide shock.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const s = require("./crypto-anomaly-score.js");

const priceMapFrom = (entries: Array<[string, number, number?]>) =>
  new Map(entries.map(([d, close, volume]) => [d, { close, volume: volume ?? null }]));

describe("directionalScale", () => {
  it("scores only the expected direction", () => {
    expect(s.directionalScale(3, "bullish")).toBe(100);
    expect(s.directionalScale(-3, "bullish")).toBe(0);
    expect(s.directionalScale(-3, "bearish")).toBe(100);
    expect(s.directionalScale(3, "bearish")).toBe(0);
  });
  it("falls back to two-sided when no direction is recorded", () => {
    expect(s.directionalScale(-3, null)).toBe(100);
    expect(s.directionalScale(2, undefined)).toBe(50);
  });
  it("maps 1 sigma to 0 and caps at 100", () => {
    expect(s.directionalScale(1, "bullish")).toBe(0);
    expect(s.directionalScale(10, "bullish")).toBe(100);
    expect(s.directionalScale(NaN, "bullish")).toBe(0);
  });
});

describe("alignToBenchmark", () => {
  it("measures the token over the benchmark's trading intervals, so weekend moves land on Monday", () => {
    // Fri 2024-05-17, Sat, Sun, Mon 2024-05-20
    const token = priceMapFrom([["2024-05-17", 100], ["2024-05-18", 110], ["2024-05-19", 120], ["2024-05-20", 121]]);
    const bench = new Map([["2024-05-17", 0.001], ["2024-05-20", 0.002]]);
    const r = s.alignToBenchmark(token, bench);
    expect([...r.keys()]).toEqual(["2024-05-20"]);
    expect(r.get("2024-05-20")).toBeCloseTo(0.21, 10);
  });
  it("skips a benchmark day the token has no close for", () => {
    const token = priceMapFrom([["2024-05-17", 100], ["2024-05-21", 101]]);
    const bench = new Map([["2024-05-17", 0], ["2024-05-20", 0], ["2024-05-21", 0]]);
    expect(s.alignToBenchmark(token, bench).size).toBe(0);
  });
});

describe("combineReturns", () => {
  it("averages whichever series have a return on each date", () => {
    const a = new Map([["d1", 0.02], ["d2", 0.04]]);
    const b = new Map([["d1", 0.0]]);
    const c = s.combineReturns([a, b]);
    expect(c.get("d1")).toBeCloseTo(0.01);
    expect(c.get("d2")).toBeCloseTo(0.04);
    expect(s.combineReturns([])).toBeNull();
  });
});

describe("confoundersFor", () => {
  it("flags events within 5 days of the spot ETF approvals", () => {
    const fit21 = s.confoundersFor("2024-05-22", "ETHUSD");
    expect(fit21.map((c: { date: string }) => c.date)).toEqual(["2024-05-23"]);
    expect(s.confoundersFor("2024-01-05", "BTCUSD")).toHaveLength(1);
    expect(s.confoundersFor("2024-01-15", "BTCUSD")).toHaveLength(1);
  });
  it("does not flag events further away", () => {
    expect(s.confoundersFor("2024-05-16", "ETHUSD")).toHaveLength(0);
    expect(s.confoundersFor("2024-01-16", "BTCUSD")).toHaveLength(0);
  });
  it("every seeded confounder carries a primary-source citation", () => {
    for (const c of s.MARKET_CONFOUNDERS) expect(c.source_url).toMatch(/^https:\/\/www\.(sec|ic3)\.gov\//);
    expect(s.MARKET_CONFOUNDERS.map((c: { date: string }) => c.date)).toEqual(
      expect.arrayContaining(["2024-01-10", "2024-05-23"]));
  });
  it("respects a symbol-specific confounder", () => {
    const list = [{ date: "2025-01-01", label: "x", source_url: "https://example.org", affects: ["XRPUSD"] }];
    expect(s.confoundersFor("2025-01-02", "XRPUSD", list)).toHaveLength(1);
    expect(s.confoundersFor("2025-01-02", "BTCUSD", list)).toHaveLength(0);
  });
});

describe("compositeScore", () => {
  const sub = { pre_event: 100, decoupling: 100, magnitude: 100, volume: 100 };
  it("halves the price-based part for a confounded event but not influence", () => {
    const clean = s.compositeScore(sub, 100, []);
    expect(clean.score).toBe(100);
    const conf = s.compositeScore(sub, 100, [{ date: "2024-05-23" }]);
    expect(conf.factor).toBe(0.5);
    expect(conf.raw).toBe(100);
    expect(conf.score).toBeCloseTo(0.9 * 100 * 0.5 + 0.1 * 100);
  });
});

describe("cryptoLobbyingInWindow", () => {
  const f = (year: number, period: string, issues: string, metadata = {}) =>
    ({ filing_year: year, filing_period: period, specific_issues: issues, metadata });
  it("keeps crypto filings whose quarter ended in the 12 months before the event", () => {
    const filings = [
      f(2024, "1st Quarter (Jan 1 - Mar 31)", "Issues related to digital asset market structure"),
      f(2023, "2nd Quarter (Apr 1 - June 30)", "Stablecoin legislation"),
      f(2022, "4th Quarter (Oct 1 - Dec 31)", "Crypto tax reporting"), // before the window
      f(2024, "2nd Quarter (Apr 1 - June 30)", "FIT21 digital asset bill"), // quarter ends after the event
      f(2024, "1st Quarter (Jan 1 - Mar 31)", "Securities regulation; SEC oversight"), // not crypto
      f(2024, "1st Quarter (Jan 1 - Mar 31)", "Blockchain", { superseded_by_amendment: "x" }), // superseded
    ];
    const kept = s.cryptoLobbyingInWindow(filings, "2023-05-23", "2024-05-22");
    expect(kept.map((k: { specific_issues: string }) => k.specific_issues)).toEqual([
      "Issues related to digital asset market structure",
      "Stablecoin legislation",
    ]);
  });
  it("no longer matches generic securities language", () => {
    expect(s.CRYPTO_LOBBY_RE.test("Securities and Exchange Commission oversight")).toBe(false);
    expect(s.CRYPTO_LOBBY_RE.test("cryptocurrency")).toBe(true);
    expect(s.CRYPTO_LOBBY_RE.test("tokenization of real-world assets")).toBe(true);
    expect(s.CRYPTO_LOBBY_RE.test("Bitcoin mining")).toBe(true);
  });
});

describe("summarizeInfluenceDonations", () => {
  const fairshake = "fairshake";
  const rows = [
    { recipient_id: fairshake, amount: 25_000_000, type: "corporate", metadata: {} }, // Coinbase -> Fairshake: internal
    { recipient_id: "cand-a", amount: 10_000_000, type: "independent_expenditure", metadata: { support_oppose: "O" } },
    { recipient_id: "cand-b", amount: 2_000_000, type: "independent_expenditure", metadata: { support_oppose: "S" } },
    { recipient_id: "cand-c", amount: 5_000, type: "pac", metadata: {} },
    { recipient_id: "cand-d", amount: 3_300, type: "pac", metadata: { is_conduit_memo: "true" } },
    { recipient_id: "cand-e", amount: 1_000, type: "individual", metadata: { unverified_name_match: true } },
    { recipient_id: "cand-f", amount: 999, type: "independent_expenditure", metadata: {} }, // IE with no side
  ];
  it("excludes internal transfers and flagged rows and splits IEs by side", () => {
    const m = s.summarizeInfluenceDonations(rows, new Set([fairshake]));
    expect(m.internal_transfers).toBe(25_000_000);
    expect(m.direct).toBe(5_000);
    expect(m.direct_recipients).toBe(1);
    expect(m.ie_support).toBe(2_000_000);
    expect(m.ie_oppose).toBe(10_000_000);
    expect(m.excluded_count).toBe(2);
  });
  it("scores direct giving and supporting IEs only", () => {
    const m = s.summarizeInfluenceDonations(rows, [fairshake]);
    const sc = s.influenceScore({ cryptoLobbyingFilings: 1, direct: m.direct, ieSupport: m.ie_support });
    expect(sc).toBeCloseTo(30 + (2_005_000 / 5_000_000) * 70);
    expect(s.influenceScore({ cryptoLobbyingFilings: 0, direct: 50_000_000, ieSupport: 0 })).toBe(70);
  });
});

describe("eventStudy", () => {
  // Build a 7-day token series and a 5-day benchmark. The token is flat apart
  // from small noise, then jumps on a weekend inside the event window.
  const days: string[] = [];
  for (let i = 0; i < 280; i++) days.push(s.addDays("2023-09-01", i));
  const isWeekday = (d: string) => { const g = new Date(d + "T00:00:00Z").getUTCDay(); return g !== 0 && g !== 6; };
  const noise = (i: number) => ((i * 7919) % 13 - 6) / 1000; // deterministic +/-0.6%
  const eventDate = "2024-05-15"; // a Wednesday; window 2024-05-10 .. 2024-05-16

  const build = (jump: number) => {
    let p = 100;
    const token = new Map<string, { close: number; volume: number }>();
    days.forEach((d, i) => {
      p = p * (1 + noise(i));
      if (d === "2024-05-11") p = p * (1 + jump); // Saturday inside the window
      token.set(d, { close: p, volume: 1000 });
    });
    const bench = new Map<string, number>();
    days.filter(isWeekday).forEach((d, i) => bench.set(d, noise(i + 3) / 2));
    return { token, bench };
  };

  it("counts a weekend jump in the window and scores it for a bullish event", () => {
    const { token, bench } = build(0.2);
    const res = s.eventStudy(token, bench, { event_date: eventDate, direction: "bullish" });
    expect(res.skip).toBeNull();
    expect(res.stats.alignment).toBe("benchmark trading days");
    expect(res.stats.decZ).toBeGreaterThan(3);
    expect(res.sub.decoupling).toBe(100);
    expect(res.sub.magnitude).toBe(100);
  });

  it("scores the same rise at 0 for a bearish event", () => {
    const { token, bench } = build(0.2);
    const res = s.eventStudy(token, bench, { event_date: eventDate, direction: "bearish" });
    expect(res.sub.decoupling).toBe(0);
    expect(res.sub.magnitude).toBe(0);
    expect(res.sub.pre_event).toBe(0);
  });

  it("scores a fall for a bearish event", () => {
    const { token, bench } = build(-0.2);
    const res = s.eventStudy(token, bench, { event_date: eventDate, direction: "bearish" });
    expect(res.sub.decoupling).toBe(100);
  });

  it("extends a Friday event's window to the next benchmark trading day", () => {
    const { token, bench } = build(0);
    const res = s.eventStudy(token, bench, { event_date: "2024-05-17", direction: "bullish" });
    expect(res.stats.window).toEqual(["2024-05-12", "2024-05-20"]);
  });

  it("refuses a too-short estimation window", () => {
    const token = new Map([["2024-05-14", { close: 1, volume: 1 }], ["2024-05-15", { close: 1, volume: 1 }]]);
    expect(s.eventStudy(token, null, { event_date: "2024-05-15" }).skip).toBe("insufficient estimation window");
  });
});
