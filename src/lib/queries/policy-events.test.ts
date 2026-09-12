// src/lib/queries/policy-events.test.ts
// Unit tests for the finance->policy query module. A lightweight chainable fake
// of the Supabase query builder stands in for a live database.

import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPolicyEventBySlug, listPolicyEvents, stanceFromRelationshipType } from "./policy-events";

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

describe("getPolicyEventBySlug", () => {
  // None of the four post-event-row queries had a timeout guard, so one
  // query stalled behind a saturated database (the 2026-09-09 03:00 UTC
  // pattern: 45s statement timeouts, gateway 520s) held the whole request
  // until Vercel's 60s limit. Every table but policy_events "hangs" here
  // (never resolves) to stand in for that; a fake-timer advance past the
  // guard's window proves the page still returns instead of waiting forever.
  it("falls back to empty sections instead of hanging when a query never resolves", async () => {
    vi.useFakeTimers();
    try {
      const eventRow = {
        id: "evt-1",
        slug: "test-event",
        outcome_id: "out-1",
        taxonomy_slugs: ["gsib"],
        lda_issue_codes: [],
        event_date: null,
      };
      const hangingBuilder = () => {
        const builder: Record<string, unknown> = {};
        const chain = () => builder;
        for (const m of [
          "select", "order", "range", "eq", "contains", "overlaps",
          "gte", "lte", "limit", "maybeSingle", "in", "not",
        ]) {
          builder[m] = chain;
        }
        // Never resolves — simulates a query stuck behind a sequential scan.
        builder.then = () => new Promise(() => {});
        return builder;
      };
      const client = {
        from(table: string) {
          if (table !== "policy_events") return hangingBuilder();
          const builder: Record<string, unknown> = {};
          const chain = () => builder;
          for (const m of ["select", "order", "range", "eq", "contains", "overlaps", "gte", "lte", "limit", "in", "not"]) {
            builder[m] = chain;
          }
          builder.maybeSingle = () => Promise.resolve({ data: eventRow, error: null });
          return builder;
        },
        rpc: () => new Promise(() => {}),
      };

      const resultPromise = getPolicyEventBySlug(
        client as unknown as SupabaseClient,
        "test-event",
      );
      await vi.advanceTimersByTimeAsync(6000);
      const result = await resultPromise;

      expect(result).not.toBeNull();
      expect(result?.outcome).toBeNull();
      expect(result?.issuing_agencies).toEqual([]);
      expect(result?.derived_positions).toEqual([]);
      expect(result?.curated_positions).toEqual([]);
      expect(result?.top_lobbying_clients).toEqual([]);
      expect(result?.spending.total_giving).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
