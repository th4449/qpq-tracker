#!/usr/bin/env node

// scripts/ingest/la-fec-employer-leads.js
//
// READ-ONLY lead list for the Louisiana load. Louisiana Ethics filings carry
// no employer field, so la-ethics-contributions.js could tie individual
// contributors to a company only through a curated executive list. This
// script takes the N largest individual contributors in donations
// (metadata.source = 'la_ethics', contributor type IND) that carry neither a
// payer_key nor an entergy_executive tag, searches FEC Schedule A for the
// same name at an address in the same state, and reports the employers those
// FEC rows list, with FEC sub_ids.
//
// A name match is a LEAD, not an attribution: it writes nothing.
//
// Usage:
//   node scripts/ingest/la-fec-employer-leads.js [--top 20] [--out logs/la-fec-employer-leads.json]

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv, fetchAllByKeyset } = require("./_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const PERIODS = [2018, 2020, 2022, 2024, 2026];
const WATCH = /ENTERGY|CLECO|BERNHARD|SWEPCO|SOUTHWESTERN ELECTRIC|AEP|DEMCO|SLEMCO|WASHINGTON[- ]ST\.? TAMMANY|ATMOS|CENTERPOINT|META|HUT 8|HYPERSCALE|DATA CENTER/i;

function parseArgs() {
  const a = process.argv.slice(2);
  const o = { top: 20, out: path.resolve(__dirname, "..", "..", "logs", "la-fec-employer-leads.json") };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--top" && a[i + 1]) o.top = parseInt(a[++i], 10);
    if (a[i] === "--out" && a[i + 1]) o.out = path.resolve(a[++i]);
  }
  return o;
}

const NOISE = new Set(["MR", "MRS", "MS", "DR", "JR", "SR", "II", "III", "IV", "HON"]);
function tokens(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z' -]/g, " ").split(/[\s,]+/)
    .filter((t) => t.length > 1 && !NOISE.has(t));
}

async function fecGet(params) {
  const url = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  url.searchParams.set("api_key", FEC_API_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, String(x)));
    else if (v != null) url.searchParams.set(k, String(v));
  }
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch(url.toString(), { signal: AbortSignal.timeout(90000) });
      await sleep(700);
      if (r.ok) return r.json();
      if (r.status === 429) await sleep(60000); else await sleep(3000 * attempt);
    } catch { await sleep(3000 * attempt); }
  }
  throw new Error("FEC request failed");
}

async function main() {
  const opts = parseArgs();
  // Aggregate in JS so the selection rule is visible here, not in a view.
  const rows = await fetchAllByKeyset((c) => c.from("donations").select("id, donor_id, amount, metadata")
    .filter("metadata->>source", "eq", "la_ethics")
    .filter("metadata->>la_ethics_contributor_type_code", "eq", "IND"), { label: "la_ethics IND donations" });
  const agg = new Map();
  for (const d of rows) {
    const m = d.metadata || {};
    if (m.payer_key || m.entergy_executive) continue;
    const name = String(m.la_ethics_contributor_name || "").toUpperCase().trim();
    if (!name) continue;
    const a = agg.get(name) || { name, total: 0, rows: 0, cities: new Set(), states: new Set(), donor_ids: new Set() };
    a.total += Number(d.amount); a.rows++;
    if (m.la_ethics_contributor_city) a.cities.add(m.la_ethics_contributor_city.toUpperCase());
    if (m.la_ethics_contributor_state) a.states.add(m.la_ethics_contributor_state.toUpperCase());
    a.donor_ids.add(d.donor_id);
    agg.set(name, a);
  }
  const top = [...agg.values()].sort((x, y) => y.total - x.total || y.rows - x.rows || x.name.localeCompare(y.name)).slice(0, opts.top);
  const cutoff = top.length ? top[top.length - 1].total : 0;
  const tiedAtCutoff = [...agg.values()].filter((a) => a.total === cutoff).length;

  const leads = [];
  for (const a of top) {
    const tk = tokens(a.name);
    const first = tk[0];
    const last = tk[tk.length - 1];
    const state = a.states.has("LA") || a.states.size === 0 ? "LA" : [...a.states][0];
    const payload = await fecGet({
      contributor_name: `${last}, ${first}`,
      contributor_state: state,
      two_year_transaction_period: PERIODS,
      per_page: 100,
      sort: "-contribution_receipt_date",
    });
    const hits = (payload.results || []).filter((r) => {
      const rt = new Set(tokens(r.contributor_name));
      return rt.has(first) && rt.has(last);
    });
    const byEmp = new Map();
    for (const r of hits) {
      const k = `${(r.contributor_employer || "").toUpperCase()} | ${(r.contributor_occupation || "").toUpperCase()}`;
      const e = byEmp.get(k) || { employer: r.contributor_employer, occupation: r.contributor_occupation, rows: 0, total: 0, cities: new Set(), sub_ids: [] };
      e.rows++; e.total += Number(r.contribution_receipt_amount || 0);
      if (r.contributor_city) e.cities.add(r.contributor_city.toUpperCase());
      if (e.sub_ids.length < 5) e.sub_ids.push(String(r.sub_id));
      byEmp.set(k, e);
    }
    const employers = [...byEmp.values()].sort((x, y) => y.rows - x.rows)
      .map((e) => ({ ...e, cities: [...e.cities], total: +e.total.toFixed(2), watch_hit: WATCH.test(e.employer || "") }));
    leads.push({
      la_name: a.name, la_total: +a.total.toFixed(2), la_rows: a.rows, la_cities: [...a.cities], la_states: [...a.states],
      donor_entity_ids: [...a.donor_ids], fec_state_searched: state, fec_search_count: payload.pagination && payload.pagination.count,
      fec_matched_rows: hits.length, fec_employers: employers,
    });
    const e0 = employers[0];
    console.log(`${a.name} (${[...a.cities].join("/")}) $${a.total} -> ${hits.length} FEC rows; ${employers.slice(0, 3).map((e) => `${e.employer}/${e.occupation} x${e.rows}`).join("; ") || "none"}`);
  }
  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  fs.writeFileSync(opts.out, JSON.stringify({ generated_at: new Date().toISOString(), note: "Lead list only: same-name FEC rows, not an attribution.", cutoff_total: cutoff, contributors_tied_at_cutoff: tiedAtCutoff, leads }, null, 2));
  console.log(`\nCutoff $${cutoff}; ${tiedAtCutoff} contributors tied at the cutoff. Report: ${opts.out}`);
}

main().catch((e) => { console.error("Fatal:", e.message); process.exit(1); });
