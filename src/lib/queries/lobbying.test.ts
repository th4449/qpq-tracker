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
  for (const m of ["select", "not", "order", "limit", "eq", "in", "gte", "lte"]) {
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

import { getLobbyingStats } from "./lobbying";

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
