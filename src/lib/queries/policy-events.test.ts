// src/lib/queries/policy-events.test.ts
// Unit tests for the finance->policy query module. These use a lightweight
// chainable fake of the Supabase query builder — no live database — to assert
// that the right filters are applied and the right shapes are returned.

import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  listPolicyEvents,
  getAggregatedSpendingForEvent,
  shiftDate,
} from "./policy-events";
import type { PolicyEvent } from "@/types/database";

// A chainable stand-in for the Supabase query builder. Every builder method
// records the call and returns `this`; awaiting the builder resolves to the
// configured result. `calls` lets tests assert which filters were applied.
function makeFakeClient(result: {
  data?: unknown[];
  error?: { message: string } | null;
  count?: number;
}) {
  const calls: Array<{ method: string; args: unknown[] }> = [];

  const builder: Record<string, unknown> = {};
  const chain = (method: string) => (...args: unknown[]) => {
    calls.push({ method, args });
    return builder;
  };
  for (const m of [
    "select",
    "order",
    "range",
    "eq",
    "contains",
    "overlaps",
    "gte",
    "lte",
    "limit",
    "maybeSingle",
  ]) {
    builder[m] = chain(m);
  }
  // Make the builder awaitable.
  builder.then = (resolve: (v: unknown) => unknown) =>
    resolve({
      data: result.data ?? [],
      error: result.error ?? null,
      count: result.count ?? (result.data ? result.data.length : 0),
    });

  const client = {
    from(table: string) {
      calls.push({ method: "from", args: [table] });
      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient, calls };
}

const baseEvent: PolicyEvent = {
  id: "00000000-0000-0000-0000-000000000001",
  slug: "basel-iii-endgame-proposal",
  event_type: "rulemaking",
  regulator: "fed",
  title: "Regulatory Capital Rule: Large Banking Organizations",
  event_date: "2023-09-18",
  comment_period_start: "2023-09-18",
  comment_period_end: "2023-11-30",
  docket_or_bill_id: "FR 2023-19200",
  official_url: "https://www.federalregister.gov/documents/2023/09/18/2023-19200",
  plain_language_summary: null,
  taxonomy_slugs: ["gsib", "large_bank"],
  outcome_id: null,
  metadata: {},
  created_at: "2026-07-12T00:00:00Z",
  updated_at: "2026-07-12T00:00:00Z",
};

describe("shiftDate", () => {
  it("shifts backward across a year boundary", () => {
    expect(shiftDate("2023-09-18", -365)).toBe("2022-09-18");
  });
  it("shifts forward", () => {
    expect(shiftDate("2020-06-25", 6)).toBe("2020-07-01");
  });
  it("is stable for zero", () => {
    expect(shiftDate("2024-02-29", 0)).toBe("2024-02-29");
  });
});

describe("listPolicyEvents", () => {
  it("returns an empty list with total 0 when the table is empty", async () => {
    const { client } = makeFakeClient({ data: [], count: 0 });
    const res = await listPolicyEvents(client);
    expect(res.events).toEqual([]);
    expect(res.total).toBe(0);
  });

  it("applies event_type, regulator, sector, and date filters", async () => {
    const { client, calls } = makeFakeClient({ data: [], count: 0 });
    await listPolicyEvents(client, {
      eventType: "rulemaking",
      regulator: "fed",
      taxonomySlug: "gsib",
      dateFrom: "2023-01-01",
      dateTo: "2023-12-31",
    });
    const eqCalls = calls.filter((c) => c.method === "eq");
    expect(eqCalls).toContainEqual({ method: "eq", args: ["event_type", "rulemaking"] });
    expect(eqCalls).toContainEqual({ method: "eq", args: ["regulator", "fed"] });
    expect(calls).toContainEqual({ method: "contains", args: ["taxonomy_slugs", ["gsib"]] });
    expect(calls).toContainEqual({ method: "gte", args: ["event_date", "2023-01-01"] });
    expect(calls).toContainEqual({ method: "lte", args: ["event_date", "2023-12-31"] });
  });

  it("queries the policy_events table", async () => {
    const { client, calls } = makeFakeClient({ data: [] });
    await listPolicyEvents(client);
    expect(calls[0]).toEqual({ method: "from", args: ["policy_events"] });
  });

  it("throws a descriptive error when Supabase returns an error", async () => {
    const { client } = makeFakeClient({ error: { message: "boom" } });
    await expect(listPolicyEvents(client)).rejects.toThrow(/Failed to list policy events: boom/);
  });
});

describe("getAggregatedSpendingForEvent", () => {
  it("returns 0 without querying when the event has no taxonomy slugs", async () => {
    const { client, calls } = makeFakeClient({ data: [{ amount: 999 }] });
    const total = await getAggregatedSpendingForEvent(client, {
      ...baseEvent,
      taxonomy_slugs: [],
    });
    expect(total).toBe(0);
    expect(calls.length).toBe(0); // short-circuited, no fabricated figure
  });

  it("sums donation amounts overlapping the event's sectors and window", async () => {
    const { client, calls } = makeFakeClient({
      data: [{ amount: 100 }, { amount: 250.5 }, { amount: null }],
    });
    const total = await getAggregatedSpendingForEvent(client, baseEvent);
    expect(total).toBe(350.5);
    expect(calls).toContainEqual({
      method: "overlaps",
      args: ["financial_sector_tags", ["gsib", "large_bank"]],
    });
    // Window is the year up to the event date.
    expect(calls).toContainEqual({ method: "gte", args: ["date", "2022-09-18"] });
    expect(calls).toContainEqual({ method: "lte", args: ["date", "2023-09-18"] });
  });
});
