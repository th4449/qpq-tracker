#!/usr/bin/env node

// scripts/audit/fec-reconciliation.js
//
// Compares what the tracker holds for a committee with what the committee
// reported to the FEC for one cycle, like for like, and stores the reading on
// the entity. The entity page turns the reading into its FEC badge (fecBadge
// in src/lib/entity-display.ts).
//
// DEFINITIONS
//
// The tracker loads itemized lines: Schedule A receipts and the Schedule B
// lines that carry money to another committee. It does not load unitemized
// gifts (under $200, never itemized by the FEC) or operating costs. Each side
// is compared with the FEC lines that cover the same money.
//
//   Receipts side ("inflow")
//     Tracked: rows the committee received (recipient_id) with cycle = the
//       audited cycle that pass qpq_donation_countable. Conduit memo lines,
//       self-transfers, unverified name matches, quarantined rows and
//       superseded filings are out. Independent expenditures and
//       electioneering communications are not receipts and are out.
//     FEC: receipts less individual_unitemized_contributions.
//
//   Giving side ("outflow")
//     Tracked: rows the committee gave (donor_id) with cycle = the audited
//       cycle that pass qpq_donation_countable, independent expenditures and
//       electioneering communications left out.
//     FEC: fed_candidate_committee_contributions (Form 3X line 23,
//       contributions to committees) plus transfers_to_affiliated_committee
//       (line 22). Operating costs, refunds and independent expenditures are
//       not in this figure. A candidate committee's totals carry no
//       contributions line, so its giving side is not compared.
//
//   Divergence: abs(tracked - FEC) / FEC * 100, one decimal. A side with
//     nothing tracked and nothing at the FEC is not compared (null). A side
//     with tracked money and an FEC figure of zero reads 100.
//
//   Verified: every compared side is under 10%. With no side to compare the
//     committee gets no reading (fec_verified null) and the page shows no
//     badge. The same when the FEC has no totals for the cycle: both sides
//     used to be compared with $0 and stored as "differed by 100%". And a
//     committee whose tracked receipts include lump lines from a conduit
//     (ActBlue, WinRed) is not marked verified however close the sum is: the
//     lump carries other donors' gifts, some of them unitemized, so a match
//     can be two errors cancelling (DCCC, 106% on $89.8M of ActBlue lines).
//     Review of 2026-11-23, L12 and L13.
//
// The tracked sums come from fec_reconciliation_tracked_totals (migration
// 325). The FEC figures are the committee's totals row for the cycle. They are
// asked for 100 committees at a time from the four totals listings,
// /v1/totals/pac-party/, /v1/totals/house-senate/, /v1/totals/presidential/
// and /v1/totals/ie-only/ (Form 5 filers, C9 ids), each of which takes a
// repeated committee_id. These are the four tables the single-committee route
// /v1/committee/<id>/totals/?cycle=<cycle> reads from, so a committee none of
// them returns has no totals for the cycle. The single route was the only one
// before 2026-11-23 and is still used for a handful of committees and when a
// listing call fails. It manages about 1,000 committees an hour; asking it
// about every committee the listings leave out (over a thousand with no 2024
// totals) stalled the first full run. The two routes were compared on
// 2026-11-23 and 2026-11-24 on every committee the single route had answered
// for; the counts are in docs/reports/QPQ-FEC-Reconciliation-2026-11-16.md.
//
// STORED ON THE ENTITY (metadata, merged, other keys untouched)
//
//   fec_verified         true, false or null
//   fec_divergence_pct   { cycle, inflow, outflow, audited_at, basis }
//                        basis is one sentence with the four dollar figures.
//   fec_cycle_totals     { cycle, receipts, unitemized_individual_contributions,
//                          disbursements, contributions_to_committees,
//                          transfers_to_affiliates, independent_expenditures,
//                          coverage_end_date, source_url, fetched_at }
//                        merged into the stored object, so keys written by
//                        other scripts stay.
//
// A committee whose stored reading is for another cycle is skipped unless
// --force is given. Those readings come from the cycle-specific audits
// (fec-ai-superpacs.js, dc-payer-pacs-cycle.js).
//
// Usage:
//   node scripts/audit/fec-reconciliation.js                    # every pac or organization entity with an FEC id, cycle 2024
//   node scripts/audit/fec-reconciliation.js --audited          # only committees that carry a stored reading
//   node scripts/audit/fec-reconciliation.js --cycle 2024
//   node scripts/audit/fec-reconciliation.js --committee C00867937
//   node scripts/audit/fec-reconciliation.js --committees ids.txt  # a file of committee ids, one per line
//   node scripts/audit/fec-reconciliation.js --top 25           # top 25 by tracked giving
//   node scripts/audit/fec-reconciliation.js --dry-run          # no database writes
//   node scripts/audit/fec-reconciliation.js --resume           # skip committees already in today's result log
//   node scripts/audit/fec-reconciliation.js --report-only      # rebuild the report from the result log
//   node scripts/audit/fec-reconciliation.js --log <file>       # result log to write or read
//   node scripts/audit/fec-reconciliation.js --shard 0/3 --log a.jsonl   # one third of the queue; run 1/3 and 2/3
//                                                                 # beside it, concatenate the logs, then --report-only
//
// Output:
//   logs/fec-reconciliation-<cycle>-<date>.jsonl   one line per committee
//   docs/reports/QPQ-FEC-Reconciliation.csv        every committee
//   docs/reports/QPQ-FEC-Reconciliation.md         counts and the 20 largest gaps
//
// Requires FEC_API_KEY in .env.local. Three calls per 100 committees, plus
// one for each committee the three did not return. The key's limit is in the
// x-ratelimit-limit header (60 a minute on 2026-11-16; the standard key is
// about 1,000 an hour). Calls are spaced 1.5 seconds apart. A 429 waits and
// retries. Asked for one committee at a time, 9,300 committees took about
// nine hours; the database writes are now the slower half of a run.

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv } = require("../ingest/_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const THRESHOLD_PCT = 10;
const RPC_BATCH = 50;
// The four totals listings that take a repeated committee_id, and how many
// committees go in one call (per_page tops out at 100).
const FEC_BATCH_ENDPOINTS = ["pac-party", "house-senate", "presidential", "ie-only"];
const FEC_BATCH = 100;
// Entities stamped at once. Each stamp reads and writes one entity.
const WRITE_POOL = 6;

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const cycle = parseInt(argVal("--cycle") || "2024", 10);
const top = argVal("--top") ? parseInt(argVal("--top"), 10) : null;
const onlyCommittee = argVal("--committee");
// A file of committee ids, one per line: re-run just those.
const committeesFile = argVal("--committees");
const onlyCommittees = committeesFile
  ? new Set(fs.readFileSync(committeesFile, "utf-8").split(/\s+/).filter((c) => /^C\d{8}$/.test(c)))
  : null;
const sleepMs = parseInt(argVal("--sleep") || "1500", 10);
const dryRun = args.includes("--dry-run");
const auditedOnly = args.includes("--audited");
const force = args.includes("--force");
const resume = args.includes("--resume");
const reportOnly = args.includes("--report-only");
// --shard k/n keeps every n-th committee of the sorted queue, starting at k,
// so n copies can share the FEC key's 60 calls a minute. Each copy takes its
// own --log; a shard writes no report.
const shardArg = (argVal("--shard") || "").match(/^(\d+)\/(\d+)$/);
const shard = shardArg ? { k: Number(shardArg[1]), n: Number(shardArg[2]) } : null;

const ROOT = path.resolve(__dirname, "..", "..");
const TODAY = new Date().toISOString().slice(0, 10);
const logPath = argVal("--log")
  ? path.resolve(argVal("--log"))
  : path.join(ROOT, "logs", `fec-reconciliation-${cycle}-${TODAY}.jsonl`);

// $348.8M, $1.9M, $45K, $800.
function money(n) {
  const v = Number(n) || 0;
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}$${Math.round(a / 1e3)}K`;
  return `${sign}$${Math.round(a)}`;
}

const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

// ---------------------------------------------------------------------------
// Pure comparison. Exported for tests.
// ---------------------------------------------------------------------------

// One side of the comparison. Null when there is nothing on either side.
function sidePct(tracked, fec) {
  if (!(fec > 0) && !(tracked > 0)) return null;
  if (!(fec > 0)) return 100;
  return round1((Math.abs(tracked - fec) / fec) * 100);
}

// fecRow is the first result of /committee/<id>/totals/, or null when the FEC
// has no totals for the cycle. tracked is a row of
// fec_reconciliation_tracked_totals.
function compare(tracked, fecRow) {
  if (!fecRow) {
    return {
      inflow: null,
      outflow: null,
      verified: null,
      status: "no_fec_totals",
      basis: `The FEC reports no totals for this committee in the ${cycle} cycle, so nothing was compared`,
      fec: {
        has_row: false, receipts: 0, unitemized: 0, itemizable: 0, disbursements: 0,
        contributions: null, transfers: null, giving: null, independent_expenditures: 0,
        committee_type: null, designation: null, coverage_end_date: null,
      },
    };
  }
  const row = fecRow;
  const receipts = Number(row.receipts || 0);
  // A negative unitemized line (refunds outweighing gifts in the period) would
  // otherwise raise the comparison figure above total receipts.
  const unitemized = Math.max(0, Number(row.individual_unitemized_contributions || 0));
  const fecItemizable = Math.max(0, receipts - unitemized);
  // Form 3X totals carry the contributions line. Candidate committee totals
  // (Forms 3 and 3P) do not.
  const hasGivingLine = !fecRow || "fed_candidate_committee_contributions" in row;
  const contributions = Number(row.fed_candidate_committee_contributions || 0);
  const transfers = Number(row.transfers_to_affiliated_committee || 0);
  const fecGiving = hasGivingLine ? contributions + transfers : null;

  const inflow = sidePct(tracked.receipts, fecItemizable);
  const outflow = hasGivingLine ? sidePct(tracked.giving, fecGiving) : null;
  const compared = [inflow, outflow].filter((p) => p !== null);
  const passes = compared.length === 0 ? null : compared.every((p) => p < THRESHOLD_PCT);
  // Conduit lump lines counted as receipts block the verified badge.
  const conduit = Number(tracked.receipts_conduit || 0);
  const conduitBlocks = passes === true && conduit > 0;
  const verified = conduitBlocks ? null : passes;

  const inText = inflow === null
    ? "No itemized receipts on either side"
    : `Tracked itemized receipts ${money(tracked.receipts)} against FEC receipts less unitemized gifts ${money(fecItemizable)}`;
  const outText = !hasGivingLine
    ? "giving not compared, a candidate committee's FEC totals carry no contributions line"
    : outflow === null
      ? "no contributions or transfers on either side"
      : `tracked contributions and transfers ${money(tracked.giving)} against FEC contributions to committees plus transfers to affiliates ${money(fecGiving)}`;

  const conduitText = conduitBlocks
    ? `; ${money(conduit)} of the tracked receipts are lump lines from a conduit that carry other donors' gifts, so the committee is not marked verified until they are set aside`
    : "";

  return {
    inflow,
    outflow,
    verified,
    status: conduitBlocks ? "conduit_lines_counted" : verified === null ? "nothing_to_compare" : verified ? "verified" : "divergent",
    basis: `${inText}; ${outText}${conduitText}`,
    fec: {
      has_row: Boolean(fecRow),
      receipts,
      unitemized,
      itemizable: fecItemizable,
      disbursements: Number(row.disbursements || 0),
      contributions: hasGivingLine ? contributions : null,
      transfers: hasGivingLine ? transfers : null,
      giving: fecGiving,
      independent_expenditures: Number(row.independent_expenditures || 0),
      committee_type: row.committee_type || null,
      designation: row.committee_designation || null,
      coverage_end_date: row.coverage_end_date ? String(row.coverage_end_date).slice(0, 10) : null,
    },
  };
}

const within = (a, b) => b > 0 && Math.abs(a - b) / b * 100 < THRESHOLD_PCT;
// The dated sum explains a gap only when it differs from the cycle-tag sum.
const dateShift = (tagged, byDate, fec) => Math.abs(byDate - tagged) > 0.01 * fec;

// A one-line cause for a side that fails, from the side figures the tracked
// totals function returns. Null when the side passes or is not compared.
function inflowCause(t, f, pct) {
  if (pct === null || pct < THRESHOLD_PCT) return null;
  if (!(f.itemizable > 0)) return "tracked receipts in a cycle where the FEC reports none";
  if (!(t.receipts > 0)) {
    if (t.receipts_by_date > 0) return "cycle mismatch: receipts dated in the cycle carry another cycle tag";
    if (t.receipts_memo > 0) return "only conduit memo lines are loaded";
    return "receipts not loaded";
  }
  if (t.receipts < f.itemizable) {
    if (dateShift(t.receipts, t.receipts_by_date, f.itemizable) && within(t.receipts_by_date, f.itemizable)) return "cycle mismatch: rows dated in the cycle carry another cycle tag";
    if (t.receipts_memo > 0 && within(t.receipts + t.receipts_memo, f.itemizable)) return "conduit memo lines set aside stand in for donors not loaded";
    return `itemized donors partly loaded (${Math.round(t.receipts / f.itemizable * 100)}% of the FEC figure)`;
  }
  if (t.receipts_conduit > 0 && Math.abs(t.receipts - t.receipts_conduit - f.itemizable) < Math.abs(t.receipts - f.itemizable)) {
    return `conduit lines (${money(t.receipts_conduit)}) counted beside the itemized donors`;
  }
  if (dateShift(t.receipts, t.receipts_by_date, f.itemizable) && within(t.receipts_by_date, f.itemizable)) return "cycle mismatch: rows from another period carry this cycle tag";
  return "tracked exceeds the FEC figure: repeated rows or rows from another cycle";
}

function outflowCause(t, f, pct) {
  if (pct === null || pct < THRESHOLD_PCT) return null;
  if (!(f.giving > 0)) return "tracked giving where the FEC reports no contributions or transfers";
  if (!(t.giving > 0)) {
    if (t.giving_by_date > 0) return "cycle mismatch: giving dated in the cycle carries another cycle tag";
    return "contributions and transfers not loaded";
  }
  if (t.giving < f.giving) {
    if (dateShift(t.giving, t.giving_by_date, f.giving) && within(t.giving_by_date, f.giving)) return "cycle mismatch: rows dated in the cycle carry another cycle tag";
    if (t.giving_not_countable > 0 && within(t.giving + t.giving_not_countable, f.giving)) return "rows set aside as not countable make up the gap";
    return `contributions and transfers partly loaded (${Math.round(t.giving / f.giving * 100)}% of the FEC figure)`;
  }
  if (dateShift(t.giving, t.giving_by_date, f.giving) && within(t.giving_by_date, f.giving)) return "cycle mismatch: rows from another period carry this cycle tag";
  return "tracked exceeds the FEC figure: repeated rows, rows from another cycle or giving the FEC files on another line";
}

// ---------------------------------------------------------------------------
// FEC API
// ---------------------------------------------------------------------------
// One GET with the rate-limit wait and retries. Returns { ok, status, payload }.
// A 404 is returned, not retried: the caller decides what it means.
async function fecGet(url, label) {
  let waits = 0;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "fec-reconciliation/2.0" },
        signal: AbortSignal.timeout(45000),
      });
      if (r.status === 429) {
        // Rate limited. Wait out the window. This does not use up an attempt.
        waits += 1;
        if (waits > 70) return { ok: false, error: "rate limited for over an hour" };
        const wait = Math.min(Number(r.headers.get("retry-after")) || 60, 600);
        console.warn(`  429 for ${label}, waiting ${wait}s`);
        await sleep(wait * 1000);
        attempt -= 1;
        continue;
      }
      if (r.status === 404) return { ok: false, status: 404, error: "HTTP 404" };
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { ok: true, status: r.status, payload: await r.json() };
    } catch (e) {
      console.warn(`  fetch error for ${label} (attempt ${attempt}): ${String(e.message).slice(0, 100)}`);
      await sleep(5000 * attempt);
    } finally {
      await sleep(sleepMs);
    }
  }
  return { ok: false, error: "fetch failed" };
}

// One committee's totals row for the cycle. The FEC answers 404 when the
// committee has no record in the cycle (New Republican Majority Fund,
// C00300483, last filed in 2008); that is "no totals for the cycle", the same
// as an empty result, and not a failed fetch.
async function fetchFecTotals(apiKey, committeeId) {
  const url = new URL(`${FEC_BASE}/committee/${committeeId}/totals/`);
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("cycle", String(cycle));
  url.searchParams.set("per_page", "1");
  const res = await fecGet(url, committeeId);
  if (res.status === 404) return { ok: true, row: null };
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, row: (res.payload.results || [])[0] || null };
}

// The totals rows of up to FEC_BATCH committees, keyed by committee id. A
// committee missing from the map was returned by none of the four listings
// and has no totals for the cycle. Null when a call failed, so the caller
// falls back to single calls for the whole batch.
async function fetchFecTotalsBatch(apiKey, committeeIds) {
  const rows = new Map();
  for (const endpoint of FEC_BATCH_ENDPOINTS) {
    for (let page = 1; ; page++) {
      const url = new URL(`${FEC_BASE}/totals/${endpoint}/`);
      url.searchParams.set("api_key", apiKey);
      url.searchParams.set("cycle", String(cycle));
      url.searchParams.set("per_page", String(FEC_BATCH));
      url.searchParams.set("page", String(page));
      for (const id of committeeIds) url.searchParams.append("committee_id", id);
      const res = await fecGet(url, `${endpoint} totals, ${committeeIds.length} committees`);
      if (!res.ok) return null;
      for (const row of res.payload.results || []) {
        if (row.committee_id && Number(row.cycle) === cycle && !rows.has(row.committee_id)) rows.set(row.committee_id, row);
      }
      if (page >= (res.payload.pagination?.pages || 1)) break;
    }
  }
  return rows;
}

// Runs fn over items, at most size at a time.
async function inPool(items, size, fn) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
async function loadCommittees() {
  const out = [];
  const PAGE = 500;
  for (let from = 0; ; from += PAGE) {
    let q = supabase
      .from("entities")
      .select("id, name, external_ids, prev_verified:metadata->fec_verified, prev:metadata->fec_divergence_pct")
      .not("external_ids->>fec_committee_id", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (auditedOnly) q = q.not("metadata->fec_divergence_pct", "is", null);
    // Committees stored as organizations (101 of them on 2026-11-23, Bob Casey
    // for Senate among them) carry FEC ids too.
    else q = q.in("type", ["pac", "organization"]);
    if (onlyCommittee) q = q.eq("external_ids->>fec_committee_id", onlyCommittee);
    const { data, error } = await q;
    if (error) throw new Error(`loading committees: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

async function trackedTotals(ids) {
  const map = new Map();
  async function run(batch) {
    const { data, error } = await supabase.rpc("fec_reconciliation_tracked_totals", { pac_ids: batch, p_cycle: cycle });
    if (error) {
      if (batch.length === 1) throw new Error(`tracked totals for ${batch[0]}: ${error.message}`);
      // A batch with a very large committee can pass the statement timeout.
      const mid = Math.ceil(batch.length / 2);
      await run(batch.slice(0, mid));
      await run(batch.slice(mid));
      return;
    }
    for (const row of data || []) {
      const t = {};
      for (const [k, v] of Object.entries(row)) t[k] = k === "entity_id" ? v : Number(v || 0);
      map.set(row.entity_id, t);
    }
  }
  for (let i = 0; i < ids.length; i += RPC_BATCH) {
    await run(ids.slice(i, i + RPC_BATCH));
    const n = Math.min(i + RPC_BATCH, ids.length);
    if (n % 500 === 0 || n === ids.length) console.log(`    tracked totals ${n}/${ids.length}`);
  }
  return map;
}

// Reads the entity's metadata again and merges, so a change another session
// made during a long run is kept.
async function stamp(entityId, fecId, result, auditedAt) {
  const { data, error } = await supabase.from("entities").select("metadata").eq("id", entityId).single();
  if (error) throw new Error(`reading ${entityId}: ${error.message}`);
  const meta = data.metadata || {};
  const next = {
    ...meta,
    fec_verified: result.verified,
    fec_divergence_pct: {
      cycle,
      inflow: result.inflow,
      outflow: result.outflow,
      audited_at: auditedAt,
      basis: result.basis,
    },
  };
  // The totals row carries the committee type (H, S and P are candidate
  // committees; X, Y and Z are party committees). The leaderboard labels and
  // the sector cards read it, so it is filled in where the entity has none.
  // The designation (P principal, A authorized, D leadership, J joint
  // fundraising) is what keeps a leadership PAC out of an industry's totals.
  if (result.fec.committee_type && !meta.fec_committee_type) next.fec_committee_type = result.fec.committee_type;
  if (result.fec.designation && !meta.fec_committee_designation) next.fec_committee_designation = result.fec.designation;
  if (result.fec.has_row) {
    next.fec_cycle_totals = {
      ...(meta.fec_cycle_totals && Number(meta.fec_cycle_totals.cycle) === cycle ? meta.fec_cycle_totals : {}),
      cycle,
      receipts: result.fec.receipts,
      unitemized_individual_contributions: result.fec.unitemized,
      disbursements: result.fec.disbursements,
      contributions_to_committees: result.fec.contributions,
      transfers_to_affiliates: result.fec.transfers,
      independent_expenditures: result.fec.independent_expenditures,
      coverage_end_date: result.fec.coverage_end_date,
      source_url: `https://www.fec.gov/data/committee/${fecId}/?cycle=${cycle}`,
      fetched_at: auditedAt,
    };
  }
  const { error: upErr } = await supabase.from("entities").update({ metadata: next }).eq("id", entityId);
  if (upErr) throw new Error(`writing ${entityId}: ${upErr.message}`);
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
function readLog() {
  if (!fs.existsSync(logPath)) return [];
  const byEntity = new Map();
  for (const line of fs.readFileSync(logPath, "utf-8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      byEntity.set(r.id, r); // a later line for the same entity replaces the earlier one
    } catch { /* a line cut short by a stopped run */ }
  }
  return [...byEntity.values()];
}

// The dollar gap on the worse failing side.
function dollarGap(r) {
  let gap = 0;
  if (r.inflow !== null && r.inflow >= THRESHOLD_PCT) gap = Math.max(gap, Math.abs(r.tracked.receipts - r.fec.itemizable));
  if (r.outflow !== null && r.outflow >= THRESHOLD_PCT) gap = Math.max(gap, Math.abs(r.tracked.giving - (r.fec.giving || 0)));
  return gap;
}

function causeOf(r) {
  return [
    inflowCause(r.tracked, r.fec, r.inflow) && `Receipts: ${inflowCause(r.tracked, r.fec, r.inflow)}`,
    outflowCause(r.tracked, r.fec, r.outflow) && `Giving: ${outflowCause(r.tracked, r.fec, r.outflow)}`,
  ].filter(Boolean).join(". ");
}

function writeReport(rows) {
  const outDir = path.join(ROOT, "docs", "reports");
  fs.mkdirSync(outDir, { recursive: true });
  const done = rows.filter((r) => r.status !== "fetch_failed");
  const verified = done.filter((r) => r.status === "verified");
  const divergent = done.filter((r) => r.status === "divergent");
  const nothing = done.filter((r) => r.status === "nothing_to_compare");
  const noTotals = done.filter((r) => r.status === "no_fec_totals");
  const conduitHeld = done.filter((r) => r.status === "conduit_lines_counted");
  const failed = rows.filter((r) => r.status === "fetch_failed");
  const moved = verified.filter((r) => r.prev_verified !== true);
  const lost = done.filter((r) => r.prev_verified === true && r.status !== "verified");

  const inOnly = divergent.filter((r) => r.inflow >= THRESHOLD_PCT && !(r.outflow >= THRESHOLD_PCT));
  const outOnly = divergent.filter((r) => r.outflow >= THRESHOLD_PCT && !(r.inflow >= THRESHOLD_PCT));
  const both = divergent.filter((r) => r.inflow >= THRESHOLD_PCT && r.outflow >= THRESHOLD_PCT);
  const receiptsNotLoaded = inOnly.filter((r) => !(r.tracked.receipts > 0) && r.outflow !== null);

  const causeCounts = new Map();
  for (const r of divergent) {
    for (const c of [inflowCause(r.tracked, r.fec, r.inflow) && "Receipts: " + inflowCause(r.tracked, r.fec, r.inflow), outflowCause(r.tracked, r.fec, r.outflow) && "Giving: " + outflowCause(r.tracked, r.fec, r.outflow)]) {
      if (!c) continue;
      const key = c.replace(/\(\d+% of the FEC figure\)/, "").replace(/\(\$[^)]*\) /, "").trim();
      causeCounts.set(key, (causeCounts.get(key) || 0) + 1);
    }
  }

  const csvCell = (v) => (v === null || v === undefined ? "" : typeof v === "string" ? JSON.stringify(v) : String(v));
  const csv = [
    "name,fec_id,committee_type,status,prev_verified,tracked_receipts,fec_receipts,fec_unitemized,fec_itemizable_receipts,inflow_div_pct,tracked_giving,fec_contributions_to_committees,fec_transfers_to_affiliates,outflow_div_pct,dollar_gap,tracked_receipts_by_date,tracked_receipts_conduit,tracked_receipts_memo_set_aside,tracked_giving_by_date,tracked_independent_expenditures,fec_independent_expenditures,cause",
    ...rows.map((r) => (r.status === "fetch_failed"
      ? [csvCell(r.name), r.fec_id, "", r.status].join(",")
      : [
        csvCell(r.name), r.fec_id, csvCell(r.fec.committee_type), r.status, csvCell(r.prev_verified),
        r.tracked.receipts.toFixed(0), r.fec.receipts.toFixed(0), r.fec.unitemized.toFixed(0), r.fec.itemizable.toFixed(0), csvCell(r.inflow),
        r.tracked.giving.toFixed(0), csvCell(r.fec.contributions), csvCell(r.fec.transfers), csvCell(r.outflow),
        dollarGap(r).toFixed(0), r.tracked.receipts_by_date.toFixed(0), r.tracked.receipts_conduit.toFixed(0), r.tracked.receipts_memo.toFixed(0),
        r.tracked.giving_by_date.toFixed(0), r.tracked.independent_expenditures.toFixed(0), r.fec.independent_expenditures.toFixed(0), csvCell(causeOf(r)),
      ].join(","))),
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "QPQ-FEC-Reconciliation.csv"), csv);

  const top20 = [...divergent].sort((a, b) => dollarGap(b) - dollarGap(a)).slice(0, 20);
  const pct = (p) => (p === null ? "n/a" : `${Math.round(p)}%`);
  const md = [
    "# QPQ-FEC reconciliation",
    "",
    `Run ${TODAY}, cycle ${cycle}. Written by \`scripts/audit/fec-reconciliation.js\`. Every committee is in \`QPQ-FEC-Reconciliation.csv\`.`,
    "",
    "## Counts",
    "",
    `- Committees checked: ${done.length}`,
    `- Verified, every compared side under ${THRESHOLD_PCT}%: ${verified.length}`,
    `- Moved to verified in this run: ${moved.length}`,
    `- Differ by ${THRESHOLD_PCT}% or more on a side: ${divergent.length}`,
    `  - receipts side only: ${inOnly.length} (${receiptsNotLoaded.length} of them have no receipts loaded and a giving side that passes)`,
    `  - giving side only: ${outOnly.length}`,
    `  - both sides: ${both.length}`,
    `- Nothing to compare, no badge: ${nothing.length}`,
    `- No FEC totals for the cycle, no badge: ${noTotals.length}`,
    `- Within ${THRESHOLD_PCT}% but conduit lump lines counted as receipts, no badge until they are set aside: ${conduitHeld.length}`,
    `- Verified before, not verified now: ${lost.length}`,
    `- FEC fetch failed, stored reading left as it was: ${failed.length}`,
    "",
    "## Causes among the committees that differ",
    "",
    "| Cause | Committees |",
    "|---|---:|",
    ...[...causeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `| ${c} | ${n} |`),
    "",
    "## The 20 largest gaps",
    "",
    "Ranked by the dollar gap on the worse failing side. The cause is read from the row counts, not checked by hand.",
    "",
    "| Committee | FEC id | Tracked receipts | FEC itemizable receipts | Gap | Tracked giving | FEC contributions and transfers | Gap | Cause |",
    "|---|---|---:|---:|---:|---:|---:|---:|---|",
    ...top20.map((r) =>
      `| ${r.name} | ${r.fec_id} | ${money(r.tracked.receipts)} | ${money(r.fec.itemizable)} | ${pct(r.inflow)} | ${money(r.tracked.giving)} | ${r.fec.giving === null ? "n/a" : money(r.fec.giving)} | ${pct(r.outflow)} | ${causeOf(r)} |`),
    "",
    "## Definitions",
    "",
    `- Tracked receipts: rows the committee received with cycle ${cycle} that pass \`qpq_donation_countable\`. Independent expenditures are not receipts.`,
    "- FEC itemizable receipts: receipts less unitemized individual contributions. The FEC does not itemize gifts under $200 and the tracker cannot hold them.",
    `- Tracked giving: rows the committee gave with cycle ${cycle} that pass \`qpq_donation_countable\`, independent expenditures left out.`,
    "- FEC giving: contributions to committees (Form 3X line 23) plus transfers to affiliated committees (line 22). Operating costs are not in it. Candidate committees have no such line and their giving side is not compared.",
    `- Gap: abs(tracked - FEC) / FEC. A committee is verified when every compared side is under ${THRESHOLD_PCT}%.`,
    "- Tracked figures are sums of loaded rows. A gap is a statement about what is loaded. It is not a statement about the committee.",
    "",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "QPQ-FEC-Reconciliation.md"), md);

  console.log("\n=== SUMMARY ===");
  console.log(`  Checked: ${done.length}`);
  console.log(`  Verified: ${verified.length} (${moved.length} moved to verified)`);
  console.log(`  Differ: ${divergent.length} (receipts only ${inOnly.length}, giving only ${outOnly.length}, both ${both.length})`);
  console.log(`  Nothing to compare: ${nothing.length}`);
  console.log(`  No FEC totals: ${noTotals.length}`);
  console.log(`  Held for conduit lump lines: ${conduitHeld.length}`);
  console.log(`  Fetch failed: ${failed.length}`);
  console.log("  CSV: docs/reports/QPQ-FEC-Reconciliation.csv");
  console.log("  MD:  docs/reports/QPQ-FEC-Reconciliation.md");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  if (reportOnly) {
    writeReport(readLog());
    return;
  }
  const apiKey = requireEnv("FEC_API_KEY");
  console.log("=== FEC reconciliation ===");
  console.log(`  Cycle: ${cycle}   Dry run: ${dryRun}   Audited only: ${auditedOnly}   Spacing: ${sleepMs}ms`);
  console.log(`  Result log: ${path.relative(ROOT, logPath)}\n`);

  const loaded = await loadCommittees();
  const valid = loaded.filter((p) => /^C\d{8}$/.test(p.external_ids?.fec_committee_id || ""))
    .filter((p) => !onlyCommittees || onlyCommittees.has(p.external_ids.fec_committee_id));
  const otherCycle = valid.filter((p) => !force && p.prev && p.prev.cycle != null && Number(p.prev.cycle) !== cycle);
  let queue = valid.filter((p) => !otherCycle.includes(p));
  console.log(`  ${loaded.length} committees loaded, ${valid.length} with a valid FEC id, ${otherCycle.length} skipped (stored reading is for another cycle)`);

  const tracked = await trackedTotals(queue.map((p) => p.id));
  queue.sort((a, b) => (tracked.get(b.id)?.giving || 0) - (tracked.get(a.id)?.giving || 0));
  if (top) queue = queue.slice(0, top);
  if (shard) {
    queue = queue.filter((_, i) => i % shard.n === shard.k);
    console.log(`  Shard ${shard.k} of ${shard.n}: ${queue.length} committees`);
  }

  const already = new Set(resume ? readLog().filter((r) => r.status !== "fetch_failed").map((r) => r.id) : []);
  if (resume) console.log(`  Resuming: ${already.size} committees already in the result log`);
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  if (!resume && !dryRun && fs.existsSync(logPath)) fs.renameSync(logPath, `${logPath}.${Date.now()}.bak`);
  const out = dryRun ? null : fs.createWriteStream(logPath, { flags: "a" });

  const fecCache = new Map();
  const position = new Map(queue.map((p, i) => [p.id, i + 1]));
  const pending = queue.filter((p) => !already.has(p.id));

  async function handle(pac) {
    const fecId = pac.external_ids.fec_committee_id;
    const t = tracked.get(pac.id);
    const head = `[${position.get(pac.id)}/${queue.length}] ${pac.name} (${fecId})`;
    const fec = fecCache.get(fecId);
    const base = {
      id: pac.id,
      name: pac.name,
      fec_id: fecId,
      prev_verified: pac.prev_verified ?? null,
      prev_inflow: pac.prev?.inflow ?? null,
      prev_outflow: pac.prev?.outflow ?? null,
      prev_audited_at: pac.prev?.audited_at ?? null,
    };
    if (!fec.ok || !t) {
      console.log(`${head} FAILED (${fec.ok ? "no tracked totals" : fec.error}), stored reading left as it was`);
      if (out) out.write(JSON.stringify({ ...base, status: "fetch_failed" }) + "\n");
      return;
    }
    const result = compare(t, fec.row);
    const auditedAt = new Date().toISOString();
    const line =
      `${head} receipts ${money(t.receipts)} vs ${money(result.fec.itemizable)} (${result.inflow ?? "n/a"}%), ` +
      `giving ${money(t.giving)} vs ${result.fec.giving === null ? "n/a" : money(result.fec.giving)} (${result.outflow ?? "n/a"}%) ${result.status}`;
    if (dryRun) {
      console.log(line);
      return;
    }
    try {
      await stamp(pac.id, fecId, result, auditedAt);
    } catch (e) {
      console.log(`${line}\n  WRITE FAILED: ${e.message}`);
      out.write(JSON.stringify({ ...base, status: "fetch_failed" }) + "\n");
      return;
    }
    console.log(line);
    out.write(JSON.stringify({
      ...base, status: result.status, verified: result.verified, inflow: result.inflow, outflow: result.outflow,
      basis: result.basis, audited_at: auditedAt, tracked: t, fec: result.fec,
    }) + "\n");
  }

  for (let b = 0; b < pending.length; b += FEC_BATCH) {
    const chunk = pending.slice(b, b + FEC_BATCH);
    const ids = [...new Set(chunk.map((p) => p.external_ids.fec_committee_id))].filter((id) => !fecCache.has(id));
    // The listings cost one call each, so a few committees are cheaper asked
    // for singly.
    if (ids.length > FEC_BATCH_ENDPOINTS.length) {
      const rows = await fetchFecTotalsBatch(apiKey, ids);
      if (rows) for (const id of ids) fecCache.set(id, { ok: true, row: rows.get(id) || null });
      else console.warn("  batch totals failed, asking for each committee singly");
    }
    for (const id of ids) {
      if (!fecCache.has(id)) fecCache.set(id, await fetchFecTotals(apiKey, id));
    }
    await inPool(chunk, WRITE_POOL, handle);
  }
  if (out) {
    await new Promise((resolve) => out.end(resolve));
    if (shard) console.log("  Shard done. Concatenate the shard logs and run --report-only for the report.");
    else writeReport(readLog());
  }
}

module.exports = { sidePct, compare, inflowCause, outflowCause, money };

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
  });
}
