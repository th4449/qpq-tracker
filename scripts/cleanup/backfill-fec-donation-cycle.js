#!/usr/bin/env node

// scripts/cleanup/backfill-fec-donation-cycle.js
//
// Executable form of migration 161 (DC-2, 2026-10-14): donations.cycle was
// null on every row written by fec-pac-inflows.js and fec-pac-outflows.js
// (412,167 rows), so the payer PACs' 2025-26 giving sat outside every
// cycle-filtered total. The FEC defines the two-year transaction period by
// the transaction date (an odd year belongs to the following even year's
// cycle). The one-statement migration ran past the Supabase connector's
// statement timeout, so this walks the table a month at a time through
// PostgREST. Restricted to FEC-sourced rows so state-portal rows (VPAP) are
// untouched. Idempotent: only rows whose cycle is still null are touched.
//
// Usage: node scripts/cleanup/backfill-fec-donation-cycle.js [--from 2013-01] [--to 2026-12] [--dry-run]

const { supabase, sleep } = require("../ingest/_lib");

const SOURCES = ["fec_pac_inflows", "fec_pac_outflows", "fec_dark_money_f9", "fec_dark_money_f5"];
const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const DRY_RUN = args.includes("--dry-run");
const FROM = argVal("--from", "2013-01");
const TO = argVal("--to", new Date().toISOString().slice(0, 7));

function* months(from, to) {
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    const start = `${y}-${String(m).padStart(2, "0")}-01`;
    const ny = m === 12 ? y + 1 : y; const nm = m === 12 ? 1 : m + 1;
    const end = `${ny}-${String(nm).padStart(2, "0")}-01`;
    yield { start, end, cycle: y + (y % 2) };
    y = ny; m = nm;
  }
}

const dayAfter = (d) => new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10);
const midpoint = (a, b) => new Date((Date.parse(a) + Date.parse(b)) / 2).toISOString().slice(0, 10);

async function updateRange(a, b, cycle) {
  const { error } = await supabase.from("donations").update({ cycle })
    .is("cycle", null).gte("date", a).lt("date", b).in("metadata->>source", SOURCES);
  if (!error) return;
  if (!/timeout|canceling/i.test(error.message)) {
    console.warn(`  ${a}..${b}: ${error.message.slice(0, 120)}; retrying once`);
    await sleep(3000);
    const { error: again } = await supabase.from("donations").update({ cycle })
      .is("cycle", null).gte("date", a).lt("date", b).in("metadata->>source", SOURCES);
    if (!again) return;
    console.warn(`  ${a}..${b}: ${again.message.slice(0, 120)}; giving up on this range`);
    return;
  }
  if (dayAfter(a) >= b) {
    // a single day still too large for one statement: retry it a few times
    for (let i = 0; i < 4; i++) {
      await sleep(2000);
      const { error: e2 } = await supabase.from("donations").update({ cycle })
        .is("cycle", null).gte("date", a).lt("date", b).in("metadata->>source", SOURCES);
      if (!e2) return;
    }
    console.warn(`  ${a}: single day keeps timing out; left for a re-run`);
    return;
  }
  const m = midpoint(a, b);
  await updateRange(a, m, cycle);
  await updateRange(m, b, cycle);
}

async function main() {
  let total = 0;
  for (const { start, end, cycle } of months(FROM, TO)) {
    // Count first so the log is informative and the update is skipped when idle.
    const { count, error: cErr } = await supabase.from("donations")
      .select("id", { count: "exact", head: true })
      .is("cycle", null).gte("date", start).lt("date", end).in("metadata->>source", SOURCES);
    if (cErr) { console.error(`${start}: count failed: ${cErr.message}`); continue; }
    if (!count) continue;
    if (DRY_RUN) { console.log(`${start}: ${count} rows -> cycle ${cycle} (dry run)`); total += count; continue; }
    // The PostgREST role's statement timeout is short, so a range that times
    // out is split in half, down to a single day, instead of being skipped.
    await updateRange(start, end, cycle);
    const { count: left } = await supabase.from("donations").select("id", { count: "exact", head: true })
      .is("cycle", null).gte("date", start).lt("date", end).in("metadata->>source", SOURCES);
    console.log(`${start}: ${count} rows -> cycle ${cycle}${left ? ` (${left} still null)` : ""}`);
    total += count - (left || 0);
  }
  console.log(`\n${DRY_RUN ? "would update" : "updated"} ${total} rows`);
}

main().catch((e) => { console.error("Fatal:", e); process.exit(1); });
