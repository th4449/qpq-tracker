// src/lib/queries/fara.test.ts
// Unit tests for the FARA query module. A fake client answers rpc() calls;
// table reads are not allowed, so a regression to a raw table scan fails.

import { describe, it, expect } from "vitest";
import { getFaraCountry, getFaraIndex, summarizeFara, type CountryCounts } from "./fara";

type RpcResult = { data: unknown; error: { message: string } | null };

function makeFakeClient(results: Record<string, RpcResult>) {
  const calls: Array<{ name: string; params: unknown }> = [];
  const client = {
    from(table: string) {
      throw new Error(`table read not allowed: ${table}`);
    },
    rpc(name: string, params?: unknown) {
      calls.push({ name, params });
      return Promise.resolve(results[name] ?? { data: null, error: { message: `unknown rpc ${name}` } });
    },
  };
  return { client: client as unknown as Parameters<typeof getFaraIndex>[0], calls };
}

const COUNTS: CountryCounts[] = [
  { country: "JAPAN", labels: 1, principals: 10, agents: 4, totalRegistrations: 20 },
  { country: "MEXICO", labels: 1, principals: 3, agents: 2, totalRegistrations: 5 },
  { country: "INTERNATIONAL", labels: 1, principals: 2, agents: 1, totalRegistrations: 1 },
  { country: "BELGIUM, BRUSSELS\nmis-parsed", labels: 1, principals: 1, agents: 0, totalRegistrations: 0 },
];

describe("summarizeFara", () => {
  it("sums counts and takes distinct agents from the database", () => {
    const s = summarizeFara(COUNTS, 5);
    expect(s.labelsAsFiled).toBe(4);
    expect(s.countries).toBe(2);
    expect(s.principals).toBe(16);
    expect(s.distinctAgents).toBe(5);
    expect(s.agentCountryPairs).toBe(7);
    expect(s.registrations).toBe(26);
  });

  it("counts DOJ names with a comma and treats dates as malformed", () => {
    const s = summarizeFara(
      [
        { country: "KOREA, SOUTH", labels: 1, principals: 4, agents: 2, totalRegistrations: 6 },
        { country: "10/12/2022", labels: 1, principals: 1, agents: 1, totalRegistrations: 1 },
      ],
      3,
    );
    expect(s.countries).toBe(1);
    expect(s.nonCountryJurisdictions).toEqual(["a malformed value"]);
  });

  it("counts merged labels once and leaves UNITED STATES out", () => {
    const s = summarizeFara(
      [
        { country: "UNITED KINGDOM", labels: 5, principals: 510, agents: 300, totalRegistrations: 600 },
        { country: "UNITED STATES", labels: 1, principals: 16, agents: 9, totalRegistrations: 17 },
      ],
      305,
      6,
    );
    expect(s.countries).toBe(1);
    expect(s.labelsAsFiled).toBe(6);
    expect(s.nonCountryJurisdictions).toEqual(["UNITED STATES"]);
  });

  it("reports non-country jurisdictions and masks malformed values", () => {
    expect(summarizeFara(COUNTS, 5).nonCountryJurisdictions).toEqual(["INTERNATIONAL", "a malformed value"]);
  });
});

describe("getFaraIndex", () => {
  it("maps the index RPC and coerces string counts", async () => {
    const { client, calls } = makeFakeClient({
      get_fara_index: {
        data: {
          countries: [{ country: "JAPAN", principals: 10, agents: 4, totalRegistrations: "20" }],
          distinctAgents: "4",
        },
        error: null,
      },
    });
    const { countries, summary } = await getFaraIndex(client);
    expect(calls).toEqual([{ name: "get_fara_index", params: undefined }]);
    expect(countries).toEqual([{ country: "JAPAN", labels: 1, principals: 10, agents: 4, totalRegistrations: 20 }]);
    expect(summary.distinctAgents).toBe(4);
    expect(summary.registrations).toBe(20);
  });

  it("throws on an RPC error instead of returning an empty index", async () => {
    const { client } = makeFakeClient({
      get_fara_index: { data: null, error: { message: "521: Web server is down" } },
    });
    await expect(getFaraIndex(client)).rejects.toThrow(/get_fara_index failed: 521/);
  });
});

describe("getFaraCountry", () => {
  it("passes the country and fills missing arrays", async () => {
    const { client, calls } = makeFakeClient({
      get_fara_country: {
        data: {
          country: "COSTA RICA",
          principals: [{ id: "p1", name: "Embassy", description: null, country: "COSTA RICA" }],
          agents: [{ id: "a1", name: "Firm", description: null, principalIds: null }],
          totalRegistrations: "1",
        },
        error: null,
      },
    });
    const c = await getFaraCountry(client, "COSTA RICA");
    expect(calls).toEqual([{ name: "get_fara_country", params: { p_country: "COSTA RICA" } }]);
    expect(c?.agents[0].principalIds).toEqual([]);
    expect(c?.labels).toEqual(["COSTA RICA"]);
    expect(c?.totalRegistrations).toBe(1);
  });

  it("returns null for a country with no principals", async () => {
    const { client } = makeFakeClient({ get_fara_country: { data: null, error: null } });
    expect(await getFaraCountry(client, "NOWHERE")).toBeNull();
  });

  // The 2026-10-28 outage: an error read as "no such country" became an
  // ISR-cached 404. It must throw so the page is not cached.
  it("throws on an RPC error instead of returning null", async () => {
    const { client } = makeFakeClient({
      get_fara_country: { data: null, error: { message: "PGRST003 pool timeout" } },
    });
    await expect(getFaraCountry(client, "JAPAN")).rejects.toThrow(/get_fara_country failed for JAPAN/);
  });
});
