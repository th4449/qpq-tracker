#!/usr/bin/env node

// scripts/audit/totals-agree.js
//
// Checks that the same entity shows the same number wherever the site prints
// it (review of 2026-11-23, L10). Migration 338 gave every total one counting
// rule, qpq_donation_countable(metadata, side). This script takes the entities
// on the two leaderboards and compares each cached figure with what the
// entity page computes for the same entity:
//
//   Top Donors      contributions and transfers   = profile given_direct,
//                   less the entity's own money to its own campaign
//                   IE for / IE against            = profile given_ie_support / given_ie_oppose
//   Top Recipients  contributions and transfers   = profile received_direct
//
// A difference over one dollar is printed and the script exits 1. Run it
// after refresh_all_stats_caches(); rows loaded since the last refresh show
// up as differences, which is what a stale cache looks like.
//
// Usage:
//   node scripts/audit/totals-agree.js            # top 25 of each leaderboard
//   node scripts/audit/totals-agree.js --top 50

const { supabase } = require("../ingest/_lib");

const args = process.argv.slice(2);
const top = parseInt(args[args.indexOf("--top") + 1] || "25", 10) || 25;
const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

async function selfFunded(entityId) {
  let sum = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("donations")
      .select("amount")
      .eq("donor_id", entityId)
      .eq("metadata->>self_funded", "true")
      .range(from, from + 999);
    if (error) throw new Error(`self-funded rows for ${entityId}: ${error.message}`);
    for (const r of data || []) sum += Number(r.amount) || 0;
    if (!data || data.length < 1000) break;
  }
  return sum;
}

async function main() {
  const { data: rows, error } = await supabase
    .from("leaderboard_cache")
    .select("category, entity_id, entity_name, total_amount, ie_support, ie_oppose, rank")
    .in("category", ["donors", "recipients"])
    .lte("rank", top)
    .order("category")
    .order("rank");
  if (error) throw new Error(`leaderboard_cache: ${error.message}`);

  let bad = 0;
  for (const row of rows || []) {
    const { data: stats, error: sErr } = await supabase.rpc("get_entity_profile_stats", { p_entity_id: row.entity_id });
    if (sErr) throw new Error(`profile stats for ${row.entity_name}: ${sErr.message}`);
    const checks = [];
    if (row.category === "donors") {
      const own = await selfFunded(row.entity_id);
      checks.push(["giving", Number(row.total_amount), Number(stats.given_direct) - own]);
      checks.push(["IE for", Number(row.ie_support || 0), Number(stats.given_ie_support)]);
      checks.push(["IE against", Number(row.ie_oppose || 0), Number(stats.given_ie_oppose)]);
    } else {
      checks.push(["receipts", Number(row.total_amount), Number(stats.received_direct)]);
    }
    for (const [label, cached, live] of checks) {
      if (Math.abs(cached - live) > 1) {
        bad += 1;
        console.log(`DIFFERS  ${row.category} #${row.rank} ${row.entity_name}: ${label} ${money(cached)} on the leaderboard, ${money(live)} on the entity page`);
      }
    }
  }
  console.log(`${(rows || []).length} leaderboard rows checked, ${bad} figure${bad === 1 ? "" : "s"} differ`);
  process.exit(bad ? 1 : 0);
}

main().catch((e) => {
  console.error("Fatal:", e.message);
  process.exit(2);
});
