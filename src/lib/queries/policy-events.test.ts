// src/lib/queries/policy-events.test.ts
// Unit tests for the finance->policy query module. A lightweight chainable fake
// of the Supabase query builder stands in for a live database.

import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listPolicyEvents, stanceFromRelationshipType } from "./policy-events";

// A chainable stand-in for the Supabase query builder. Every builder method
// records the call and returns `this`; awaiting the builder resolves to the
// configured result.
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
    "select", "order", "range", "eq", "contains", "overlaps",
    "gte", "lte", "limit", "maybeSingle", "in", "not",
  ]) {
    builder[m] = chain(m);
  }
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

describe("stanceFromRelationshipType", () => {
  it("maps support-leaning edges to support", () => {
    expect(stanceFromRelationshipType("advocated_for")).toBe("support");
    expect(stanceFromRelationshipType("lobbied_for")).toBe("support");
    expect(stanceFromRelationshipType("priority_bill_for")).toBe("support");
    expect(stanceFromRelationshipType("shaped_policy")).toBe("support");
  });
  it("maps opposition edges to oppose", () => {
    expect(stanceFromRelationshipType("opposed")).toBe("oppose");
    expect(stanceFromRelationshipType("advocated_against")).toBe("oppose");
    expect(stanceFromRelationshipType("opposed_candidate_due_to_position_on")).toBe("oppose");
  });
  it("maps comments to neutral", () => {
    expect(stanceFromRelationshipType("commented_on")).toBe("neutral");
  });
  it("maps authorship and unknown edges to unknown", () => {
    // issued_rule is an authorship edge, not a stance
    expect(stanceFromRelationshipType("issued_rule")).toBe("unknown");
    expect(stanceFromRelationshipType("donated_to")).toBe("unknown");
    expect(stanceFromRelationshipType("")).toBe("unknown");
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
