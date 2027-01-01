// src/lib/queries/lobbying.test.ts
// Regression test for the /lobbying stats bar. The "Revolving Door" card
// once counted lobbyview_lobbyists, a table LobbyView's bulk CSVs never
// fill, so it read 0 while the Explorer (lda_lobbyist_positions, migration
// 155) showed thousands. Both must now read the same cached RPC figure.

import { describe, it, expect, vi, beforeEach } from "vitest";

// A chainable stand-in for the Supabase client. Every table read resolves to
// an empty result; rpc("get_revolving_door_stats") returns the cached stats
// payload. Every call is recorded so the test can assert which tables and
// RPCs the function touched.
const calls: Array<{ method: string; args: unknown[] }> = [];

function makeBuilder() {
  const builder: Record<string, unknown> = {};
  const chain = (method: string) => (...args: unknown[]) => {
    calls.push({ method, args });
    return builder;
  };
  for (const m of ["select", "not", "order", "limit", "eq", "in", "gte", "lte", "gt"]) {
    builder[m] = chain(m);
  }
  builder.then = (resolve: (v: unknown) => unknown) =>
    resolve({ data: [], error: null, count: 0 });
  return builder;
}

const fakeClient = {
  from(table: string) {
    calls.push({ method: "from", args: [table] });
    return makeBuilder();
  },
  rpc(name: string, params?: unknown) {
    calls.push({ method: "rpc", args: [name, params] });
    if (name === "get_revolving_door_stats") {
      return Promise.resolve({
        data: {
          former_officials: 7124,
          filings: 136508,
          registrants: 2758,
          first_year: 2023,
          last_year: 2026,
          sweep: [],
        },
        error: null,
      });
    }
    return Promise.resolve({ data: null, error: null });
  },
};

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => fakeClient,
}));

import {
  getLobbyingStats,
  getEntityLobbyingProfile,
  summarizeEntityLobbying,
  type EntityLobbyingFiling,
} from "./lobbying";

describe("getLobbyingStats", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("takes the revolving door count from get_revolving_door_stats", async () => {
    const stats = await getLobbyingStats();
    expect(stats.revolving_door_count).toBe(7124);
    expect(
      calls.some((c) => c.method === "rpc" && c.args[0] === "get_revolving_door_stats"),
    ).toBe(true);
  });

  it("never reads lobbyview_lobbyists, which is always empty", async () => {
    await getLobbyingStats();
    const tables = calls.filter((c) => c.method === "from").map((c) => c.args[0]);
    expect(tables).not.toContain("lobbyview_lobbyists");
  });
});

// The client money rule (migration 394c). A client that files its own LDA
// report includes its payments to outside firms in that report, so the
// firms' reports for the same quarter must not be added again. PhRMA once
// read $141.3M on 443 filings: its own reports plus the firms' reports
// inside them.
describe("summarizeEntityLobbying", () => {
  const CLIENT = "client-1";
  const filing = (f: Partial<EntityLobbyingFiling>): EntityLobbyingFiling => ({
    amount: 0,
    filing_year: 2025,
    issue_area_codes: [],
    registrant_entity_id: null,
    bills_referenced: [],
    lobbyists: [],
    filed_by: "firm",
    counts_for_client: true,
    ...f,
  });

  const filings: EntityLobbyingFiling[] = [
    // Q1: the client's own report, and a firm's report it already includes.
    filing({ amount: 1_000_000, registrant_entity_id: CLIENT, filed_by: "client", issue_area_codes: ["HCR"] }),
    filing({ amount: 200_000, registrant_entity_id: "firm-a", counts_for_client: false, issue_area_codes: ["HCR", "BUD"] }),
    // Q2: no own report, so the firm's report counts.
    filing({ amount: 300_000, registrant_entity_id: "firm-a", issue_area_codes: ["TAX"] }),
    // An own report filed under another spelling of the client's name.
    filing({ amount: 500_000, filing_year: 2023, registrant_entity_id: "client-alt-spelling", filed_by: "client", issue_area_codes: ["DEF"] }),
  ];

  const { regIds, build } = summarizeEntityLobbying(filings, CLIENT, 2026);
  const profile = build(new Map([["firm-a", "Firm A"]]));

  it("counts the own report and not the firm reports inside it", () => {
    expect(profile.total_spent).toBe(1_800_000);
    expect(profile.filing_count).toBe(3);
    expect(profile.recent_spent).toBe(1_300_000);
    expect(profile.by_year).toEqual([
      { year: 2023, amount: 500_000 },
      { year: 2025, amount: 1_300_000 },
    ]);
  });

  it("treats every own report as in-house, whatever the registrant id", () => {
    expect(profile.in_house_spent).toBe(1_500_000);
    expect(regIds).toEqual(["firm-a"]);
  });

  it("still lists each firm's full reported income from the client", () => {
    expect(profile.registrants).toEqual([{ name: "Firm A", amount: 500_000 }]);
  });

  it("sums issues over counted filings only", () => {
    expect(profile.top_issues.map((i) => [i.code, i.amount])).toEqual([
      ["HCR", 1_000_000],
      ["DEF", 500_000],
      ["TAX", 300_000],
    ]);
  });

  it("breaks issue ties on the number of filings listing the code", () => {
    const tie = summarizeEntityLobbying(
      [
        filing({ amount: 100, filed_by: "client", registrant_entity_id: CLIENT, issue_area_codes: ["AAA", "ZZZ"] }),
        filing({ amount: 50, counts_for_client: false, registrant_entity_id: "firm-b", issue_area_codes: ["ZZZ"] }),
      ],
      CLIENT,
      2026,
    ).build(new Map());
    expect(tie.top_issues.map((i) => i.code)).toEqual(["ZZZ", "AAA"]);
  });
});

describe("getEntityLobbyingProfile", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("reads the counted view, not the raw filings table", async () => {
    const profile = await getEntityLobbyingProfile("client-1");
    expect(profile).toBeNull();
    const tables = calls.filter((c) => c.method === "from").map((c) => c.args[0]);
    expect(tables).toContain("lobbying_filings_counted");
    expect(tables).not.toContain("lobbying_filings");
    expect(
      calls.some((c) => c.method === "eq" && c.args[0] === "client_entity_id" && c.args[1] === "client-1"),
    ).toBe(true);
  });
});
