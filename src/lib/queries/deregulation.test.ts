// src/lib/queries/deregulation.test.ts
// Regression test for /deregulation. The page once read policy_outcomes
// with .limit(500) and summed lobbying_filings pages PostgREST caps at
// 1,000 rows, so it showed 500 of 2,308 rolled-back rules and $12.07M of
// $1.30B. Every figure must now come from the migration 291 RPCs, and the
// mapping must keep named positions apart from keyword matches.

import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDeregulationNetwork } from "./deregulation";

function makeClient(calls: Array<{ method: string; args: unknown[] }>) {
  return {
    from(table: string) {
      calls.push({ method: "from", args: [table] });
      throw new Error(`table read not allowed: ${table}`);
    },
    rpc(name: string, params?: unknown) {
      calls.push({ method: "rpc", args: [name, params] });
      switch (name) {
        case "get_deregulation_stats":
          return Promise.resolve({
            data: {
              withdrawn: 49, repealed: 275, amended: 0, total: 324, withdrawn_proposals: 177,
              rules_with_named_positions: 0, rules_topical_only: 8,
              named_entities: 0, topical_only_entities: 365,
              named_edges: 0, topical_edges: 451, edges_dated_before_publication: 0,
              named_clients: 0, named_clients_with_filings: 0, named_clients_all_issue_spend: 0,
              topical_clients: 365, topical_clients_with_filings: 335,
              topical_clients_all_issue_spend: "1301120844.87",
            },
            error: null,
          });
        case "get_deregulation_rules":
          return Promise.resolve({
            data: [{
              id: "r1", title: "Rule", status: "enacted", rule_action: "repealed",
              issued_by: ["Environmental Protection Agency"], published_on: "2025-05-19",
              effective_on: "2025-05-19", sectors: ["energy_fossil_fuels", "environment"],
              named_count: 1, topical_count: 33, lobbied_count: 34, supported_count: 0,
              opposed_count: 0, commented_count: 0,
              top_entities: [
                { id: "e1", name: "Named Co", type: "organization", relationship_type: "lobbied_for", evidence_class: "named", lda_spend: "100" },
                { id: "e2", name: "Keyword Co", type: "organization", relationship_type: "lobbied_for", evidence_class: "topical", lda_spend: 50 },
              ],
            }],
            error: null,
          });
        case "get_deregulation_advocates":
          return Promise.resolve({
            data: [{
              entity_id: "e2", name: "Keyword Co", type: "organization", rule_count: 2,
              named_rule_count: 0, topical_rule_count: 2, edge_count: 2,
              all_issue_lda_spend: "84520000", has_filings: true,
            }],
            error: null,
          });
        case "get_deregulation_sector_breakdown":
          return Promise.resolve({
            data: [{ sector: "defense", rule_count: 948 }, { sector: "untagged", rule_count: 502 }],
            error: null,
          });
        default:
          return Promise.resolve({ data: null, error: { message: `unknown rpc ${name}` } });
      }
    },
  } as unknown as SupabaseClient;
}

describe("getDeregulationNetwork", () => {
  it("reads only the migration 291 RPCs, never raw tables", async () => {
    const calls: Array<{ method: string; args: unknown[] }> = [];
    const network = await getDeregulationNetwork(makeClient(calls), { ruleLimit: 50, advocateLimit: 20 });

    expect(calls.filter((c) => c.method === "from")).toHaveLength(0);
    expect(calls.map((c) => c.args[0]).sort()).toEqual([
      "get_deregulation_advocates",
      "get_deregulation_rules",
      "get_deregulation_sector_breakdown",
      "get_deregulation_stats",
    ]);

    // Hero counts come from the whole table, not a 500-row slice
    expect(network.stats.totalWithdrawn).toBe(49);
    expect(network.stats.totalRepealed).toBe(275);
    expect(network.stats.totalAmended).toBe(0);
    expect(network.stats.total).toBe(324);
    // Withdrawn proposals are reported apart and are not in the total (migration 397)
    expect(network.stats.withdrawnProposals).toBe(177);
    expect(network.stats.keywordClientsLdaSpendAllIssues).toBeCloseTo(1301120844.87, 2);
    expect(network.stats.edgesDatedBeforePublication).toBe(0);
  });

  it("keeps named positions apart from keyword matches and reads the sectors array", async () => {
    const network = await getDeregulationNetwork(makeClient([]));
    const rule = network.rules[0];

    expect(rule.issuedBy).toEqual(["Environmental Protection Agency"]);
    expect(rule.sectors).toEqual(["energy_fossil_fuels", "environment"]);
    expect(rule.namedCount).toBe(1);
    expect(rule.keywordMatchCount).toBe(33);
    expect(rule.topEntities.map((e) => e.evidence)).toEqual(["named", "keyword"]);
    expect(rule.topEntities[0].ldaSpendAllIssues).toBe(100);

    // Rules column is distinct rules, split named / keyword
    const adv = network.topAdvocates[0];
    expect(adv.ruleCount).toBe(2);
    expect(adv.namedRuleCount).toBe(0);
    expect(adv.keywordRuleCount).toBe(2);
    expect(adv.ldaSpendAllIssues).toBe(84520000);

    expect(network.sectorBreakdown).toEqual([
      { sector: "defense", count: 948 },
      { sector: "untagged", count: 502 },
    ]);
  });
});
