#!/usr/bin/env node

// scripts/audit/donation-dedup-audit.js
//
// Audits `donations` for the four duplicate mechanisms that migration 117
// removes, and reports what is left. Read-only: it never writes to the
// database. Run it before pushing 117 to see the delete set on live data, and
// after pushing to confirm the table is clean.
//
// The rules here are the same ones the migration applies, in the same order:
//
//   C  migration 036's recovery rows, now that FEC has re-imported the
//      originals they were standing in for
//   A  cross-filing re-reports — the same contribution itemised in an
//      amendment or in both a 24/48-hour notice and a periodic report
//   D  one payment captured from both sides (recipient Schedule A and payer
//      Schedule B/E) or by both an itemised and an aggregate ingest
//   B  a conduit's transfer total written onto every earmark line
//
// A tuple is (donor_id, recipient_id, date, amount, type). A filing is the
// YYYYMMDD prefix of fec_image_number: one report spans many consecutive image
// pages, so only the date identifies the filing it belongs to.
//
// Usage:
//   node scripts/audit/donation-dedup-audit.js                  # audit (uses cache if fresh)
//   node scripts/audit/donation-dedup-audit.js --refresh         # re-pull the table first
//   node scripts/audit/donation-dedup-audit.js --cache path.jsonl
//   node scripts/audit/donation-dedup-audit.js --ids-out ids.json
//
// Pulling 1.5M rows over PostgREST takes roughly 25 minutes; the cache file
// makes re-runs instant and the pull itself resumes where it left off.

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { supabase } = require("../ingest/_lib");

const COLS = [
  "id", "donor_id", "recipient_id", "amount", "date", "type", "cycle",
  "src:metadata->>source",
  "txid:metadata->>fec_transaction_id",
  "subid:metadata->>fec_sub_id",
  "img:metadata->>fec_image_number",
].join(",");

const PAGE = 10000;
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    refresh: args.includes("--refresh"),
    cache: path.join(__dirname, "..", "..", "logs", "donations-dedup-cache.jsonl"),
    idsOut: null,
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--cache" && args[i + 1]) opts.cache = args[++i];
    if (args[i] === "--ids-out" && args[i + 1]) opts.idsOut = args[++i];
  }
  return opts;
}

// ---------------------------------------------------------------------------
// Pull the table, resuming from whatever the cache already holds
// ---------------------------------------------------------------------------
async function pull(cachePath) {
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  let last = ZERO_UUID;
  let n = 0;

  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 0) {
    const rl = readline.createInterface({ input: fs.createReadStream(cachePath), crlfDelay: Infinity });
    let tail = null;
    for await (const line of rl) { if (line) { tail = line; n++; } }
    if (tail) last = JSON.parse(tail).id;
    console.log(`  resuming after ${n.toLocaleString()} cached rows`);
  }

  const out = fs.createWriteStream(cachePath, { flags: "a" });
  for (;;) {
    let rows = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 6 && !rows; attempt++) {
      const r = await supabase
        .from("donations").select(COLS)
        .gt("id", last).order("id", { ascending: true }).limit(PAGE);
      if (r.error) {
        lastErr = r.error;
        await new Promise((s) => setTimeout(s, 2000 * (attempt + 1)));
      } else {
        rows = r.data;
      }
    }
    if (!rows) {
      console.error(`  ERROR pulling donations: ${lastErr && lastErr.message}`);
      process.exit(1);
    }
    if (rows.length === 0) break;
    for (const row of rows) out.write(JSON.stringify(row) + "\n");
    n += rows.length;
    last = rows[rows.length - 1].id;
    if (n % 100000 < PAGE) console.log(`  pulled ${n.toLocaleString()} rows`);
  }
  await new Promise((r) => out.end(r));
  console.log(`  cached ${n.toLocaleString()} rows in ${cachePath}`);
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
const filingOf = (r) => (r.img ? String(r.img).slice(0, 8) : "");
const hasCents = (a) => Math.round(Number(a) * 100) % 100 !== 0;
const SRC_RANK = {
  fec_pac_inflows: 0, fec_individual_donors: 1, fec_pac_outflows: 2,
  fec_dark_money_f5: 3, fec_seed: 4, fec_pac_disbursements: 5,
};
const rankOf = (r) => (SRC_RANK[r.src] !== undefined ? SRC_RANK[r.src] : 9);

// Returns { del: [{row, rule}], keep: [row] } for one tuple group.
function classify(group) {
  const del = [];
  let keep = group;
  const amount = Number(group[0].amount);
  const drop = (rows, rule) => {
    for (const r of rows) del.push({ row: r, rule });
    keep = keep.filter((r) => !rows.includes(r));
  };

  if (keep.length > 1) {
    const recovered = keep.filter((r) => r.txid && String(r.txid).includes("RECOVERED"));
    if (recovered.length > 0 && keep.length > recovered.length) drop(recovered, "C");
  }
  if (keep.length > 1) {
    const filings = keep.map(filingOf).filter(Boolean);
    const distinct = [...new Set(filings)];
    if (distinct.length > 1 || (filings.length > 0 && filings.length < keep.length)) {
      const newest = distinct.sort().pop();
      drop(keep.filter((r) => filingOf(r) !== newest), "A");
    }
  }
  if (keep.length > 1) {
    const sources = new Set(keep.map((r) => r.src || ""));
    if (sources.size > 1) {
      const ordered = [...keep].sort((a, b) => rankOf(a) - rankOf(b) || a.id.localeCompare(b.id));
      drop(ordered.slice(1), "D");
    }
  }
  if (keep.length > 4 && amount >= 1000 && hasCents(amount)) {
    drop(keep.slice(1), "B");
  }
  return { del, keep };
}

// ---------------------------------------------------------------------------
async function audit(cachePath, idsOut) {
  const rl = readline.createInterface({ input: fs.createReadStream(cachePath), crlfDelay: Infinity });
  const groups = new Map();
  let rows = 0;
  let dollars = 0;
  for await (const line of rl) {
    if (!line) continue;
    const r = JSON.parse(line);
    rows++; dollars += Number(r.amount);
    const key = [r.donor_id, r.recipient_id, r.date, r.amount, r.type || ""].join("|");
    let g = groups.get(key);
    if (!g) { g = []; groups.set(key, g); }
    g.push(r);
  }

  const RULES = {
    C: "migration 036 recovery rows superseded by the re-ingested original",
    A: "same contribution re-reported in a later filing",
    D: "one payment captured by two ingests (both sides / itemised + aggregate)",
    B: "conduit transfer total repeated once per earmark line",
  };
  const stat = { A: { g: 0, r: 0, d: 0 }, B: { g: 0, r: 0, d: 0 }, C: { g: 0, r: 0, d: 0 }, D: { g: 0, r: 0, d: 0 } };
  const bySource = new Map();
  const byType = new Map();
  const ids = { A: [], B: [], C: [], D: [] };
  const residual = { groups: 0, rows: 0, dollars: 0 };
  const biggest = [];

  for (const g of groups.values()) {
    const { del, keep } = classify(g);
    const seenRule = new Set();
    for (const { row, rule } of del) {
      const amt = Number(row.amount);
      stat[rule].r++; stat[rule].d += amt;
      if (!seenRule.has(rule)) { stat[rule].g++; seenRule.add(rule); }
      ids[rule].push(row.id);
      const s = bySource.get(row.src || "(none)") || { r: 0, d: 0 };
      s.r++; s.d += amt; bySource.set(row.src || "(none)", s);
      const t = byType.get(row.type || "(none)") || { r: 0, d: 0 };
      t.r++; t.d += amt; byType.set(row.type || "(none)", t);
    }
    if (del.length > 0) {
      biggest.push({ copies: g.length, kept: keep.length, amount: Number(g[0].amount),
        removed: del.length * Number(g[0].amount), date: g[0].date, type: g[0].type || "",
        rules: [...new Set(del.map((d) => d.rule))].join("+"),
        donor: g[0].donor_id, recipient: g[0].recipient_id });
    }
    if (keep.length > 1) {
      residual.groups++; residual.rows += keep.length - 1;
      residual.dollars += (keep.length - 1) * Number(g[0].amount);
    }
  }

  const totalRows = Object.values(stat).reduce((a, v) => a + v.r, 0);
  const totalDollars = Object.values(stat).reduce((a, v) => a + v.d, 0);

  console.log(`\n=== donations ===`);
  console.log(`rows ${rows.toLocaleString()}   tracked ${fmt(dollars)}   distinct tuples ${groups.size.toLocaleString()}`);

  console.log(`\n=== duplicates by rule ===`);
  for (const k of ["A", "B", "D", "C"]) {
    console.log(`  ${k}  ${String(stat[k].g).padStart(6)} tuples  ${String(stat[k].r).padStart(7)} rows  ${fmt(stat[k].d).padStart(16)}   ${RULES[k]}`);
  }
  console.log(`  --  ${" ".repeat(6)}          ${String(totalRows).padStart(7)} rows  ${fmt(totalDollars).padStart(16)}   ` +
    `${(100 * totalRows / rows).toFixed(2)}% of rows, ${(100 * totalDollars / dollars).toFixed(2)}% of dollars`);
  console.log(`  after cleanup: ${(rows - totalRows).toLocaleString()} rows, ${fmt(dollars - totalDollars)}`);

  console.log(`\n=== removed rows by ingest source ===`);
  for (const [s, v] of [...bySource].sort((a, b) => b[1].d - a[1].d)) {
    console.log(`  ${s.padEnd(26)} ${String(v.r).padStart(7)} rows  ${fmt(v.d).padStart(16)}`);
  }

  console.log(`\n=== removed rows by donation type ===`);
  for (const [t, v] of [...byType].sort((a, b) => b[1].d - a[1].d)) {
    console.log(`  ${t.padEnd(26)} ${String(v.r).padStart(7)} rows  ${fmt(v.d).padStart(16)}`);
  }

  console.log(`\n=== 15 tuples losing the most money ===`);
  biggest.sort((a, b) => b.removed - a.removed);
  for (const b of biggest.slice(0, 15)) {
    console.log(`  ${String(b.copies).padStart(4)} copies -> ${b.kept}   ${fmt(b.amount).padStart(14)} each   ${fmt(b.removed).padStart(15)} removed   ${b.date}  ${b.type.padEnd(23)} rule ${b.rules}`);
    console.log(`       donor ${b.donor}  recipient ${b.recipient}`);
  }

  console.log(`\n=== left in place ===`);
  console.log(`  ${residual.groups.toLocaleString()} tuples still hold ${residual.rows.toLocaleString()} repeat rows (${fmt(residual.dollars)}).`);
  console.log(`  These are same-filing repeats that FEC itemisation produces legitimately:`);
  console.log(`  primary + general on one day, and many small identical earmarks routed`);
  console.log(`  through one conduit. Resolving them needs memo_code and election`);
  console.log(`  designation, which we do not currently store.`);

  if (idsOut) {
    fs.writeFileSync(idsOut, JSON.stringify(ids, null, 1));
    console.log(`\nwrote ${totalRows.toLocaleString()} ids to ${idsOut}`);
  }
}

async function main() {
  const opts = parseArgs();
  console.log("=== donation dedup audit ===");
  if (opts.refresh || !fs.existsSync(opts.cache)) {
    console.log(`Pulling donations into ${opts.cache} ...`);
    await pull(opts.cache);
  } else {
    console.log(`Using cache ${opts.cache} (pass --refresh to re-pull)`);
  }
  await audit(opts.cache, opts.idsOut);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
