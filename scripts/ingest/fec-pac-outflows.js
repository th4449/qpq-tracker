#!/usr/bin/env node

// scripts/ingest/fec-pac-outflows.js
//
// Fetches FEC Schedule B disbursements (direct candidate contributions and
// transfers) and Schedule E independent expenditures for tracked PACs, then
// upserts each as a `donations` row pointing from the PAC to the recipient
// entity. Mirrors the architecture of fec-pac-inflows.js but in the donor
// direction.
//
// Why this exists. The P7-T1 reconciliation audit found that the median
// PAC's outflow divergence against FEC is greater than 50% — meaning we
// have ingested almost no PAC-to-candidate disbursements. WINRED at $0
// tracked outflow vs $1.68B FEC, Senate Majority PAC at $0 vs $391M,
// Congressional Leadership Fund at $0 vs $243M. The credibility-invariant
// methodology label discloses "tracked direct giving" rather than
// pretending these are totals, but the page is editorially incomplete
// until this script runs.
//
// What it stamps. For each PAC committee_id:
//   1. Schedule B disbursements where disbursement_purpose_category is
//      'CONTRIBUTIONS' — i.e. direct candidate or committee contributions.
//      Donation type = 'direct'.
//
//      A voided or returned check is filed as a NEGATIVE line ("VOIDED 1/28/26
//      CONTRIBUTION", -$5,000) beside the re-issued positive one. Taking the
//      absolute value counted a $5,000 gift three times; found 2026-10-14 on
//      AEP's PAC (40% over FEC) and in 1,834 stored rows across 204 PACs. A
//      negative line now cancels the matching earlier positive line (same
//      recipient, same amount, dated on or before it) and neither is stored;
//      an unmatched negative line is skipped.
//   2. Schedule E independent expenditures — money spent for or against
//      a named candidate. Donation type = 'independent_expenditure',
//      metadata.support_oppose set to 'S' or 'O'.
//
//      The FEC publishes the same expenditure up to three times: as a 24- or
//      48-hour notice (Form 24, is_notice=true) when it is disseminated, again
//      on the committee's next periodic report (Form 3X), and as a memo line
//      (memo_code X) when a report line subtotals other lines. The FEC's own
//      independent-expenditure total counts periodic report lines only. So:
//      memo lines are dropped; a notice dated on or before the committee's
//      coverage_end_date (pass it as opts.coverageEnd from
//      /committee/<id>/totals/) is dropped because the report line supersedes
//      it; notices after that date are kept and flagged metadata.fec_is_notice
//      so a profile can say "plus $X in 24/48-hour notices since". Without a
//      coverage date, a notice is dropped when a report line names the same
//      candidate for the same amount within 30 days (2026-10-14: Guardrails
//      Alliance read $1.84M against FEC's $285K before this rule).
//
// Recipient resolution. Each row carries either recipient_committee_id
// or candidate_id (Schedule E uses candidate_id; Schedule B uses
// recipient_name and recipient_committee_id). The script looks up an
// existing entity by FEC committee id first, then by FEC candidate id,
// then by normalized name. If none match, it creates a minimal entity
// row keyed on the FEC id with a one-time stub description so the
// downstream UI has something to render.
//
// Idempotency. The donations table has a partial unique index on
// metadata->>'fec_sub_id' from migration 047. Reruns insert nothing.
//
// Cycle. Every row is stamped donations.cycle = --cycle (DC-2, 2026-10-14).
// Before that the column was left null, so a 2025-26 disbursement could not
// be told from a 2023-24 one without parsing its date, and the payer PACs'
// post-2024 giving was invisible to every cycle-filtered total.
//
// As a module. Other ingests (fec-ai-superpacs.js) require this file and call
// processScheduleB / processScheduleE with an explicit cycle; the CLI entry
// point only runs when the file is executed directly.
//
// Usage:
//   node scripts/ingest/fec-pac-outflows.js                       # all PACs with FEC ID, cycle 2024
//   node scripts/ingest/fec-pac-outflows.js --committee C00835959 # one PAC
//   node scripts/ingest/fec-pac-outflows.js --committees C00227546,C00428623 --cycle 2026
//                                                                 # a named payer set, one cycle
//   node scripts/ingest/fec-pac-outflows.js --top 25              # top 25 by outflow gap from audit
//   node scripts/ingest/fec-pac-outflows.js --cycle 2022          # different cycle
//   node scripts/ingest/fec-pac-outflows.js --max-pages 50        # cap pagination, default 50
//   node scripts/ingest/fec-pac-outflows.js --min-amount 200      # threshold per row
//   node scripts/ingest/fec-pac-outflows.js --schedule b          # only Schedule B
//   node scripts/ingest/fec-pac-outflows.js --schedule e          # only Schedule E
//   node scripts/ingest/fec-pac-outflows.js --dry-run             # preview only
//
// Requires FEC_API_KEY in .env.local.

const { supabase, sleep, requireEnv, insertDonationDeduped, refreshHomepageStatsCache,
        personDisplayName, canResolveRecipientByName } = require("./_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";
const SLEEP_MS = 4000;   // 4s between calls keeps us under FEC's 1000/hr cap
const PER_PAGE = 100;

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};

const DRY_RUN = args.includes("--dry-run");
const CYCLE = parseInt(argVal("--cycle") || "2024", 10);
const MAX_PAGES = parseInt(argVal("--max-pages") || "50", 10);
const MIN_AMOUNT = parseFloat(argVal("--min-amount") || "200");
const TOP = argVal("--top") ? parseInt(argVal("--top"), 10) : null;
const COMMITTEE_ARG = argVal("--committee");
const COMMITTEES_ARG = argVal("--committees");   // comma-separated FEC committee ids
const SCHEDULE = (argVal("--schedule") || "both").toLowerCase();  // b | e | both

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);


// ---------------------------------------------------------------------------
// Schedule B fetch (committee disbursements with purpose_category=CONTRIBUTIONS)
// Paginated by sort=-disbursement_amount with cursor on last_index + last_disbursement_amount.
// ---------------------------------------------------------------------------
async function fetchScheduleBPage(committeeId, cycle, lastIndex, lastAmount) {
  const url = new URL(`${FEC_BASE}/schedules/schedule_b/`);
  url.searchParams.set("api_key", FEC_API_KEY);
  url.searchParams.set("committee_id", committeeId);
  url.searchParams.set("two_year_transaction_period", String(cycle));
  url.searchParams.set("per_page", String(PER_PAGE));
  url.searchParams.set("sort", "-disbursement_amount");
  url.searchParams.set("disbursement_purpose_category", "CONTRIBUTIONS");
  if (lastIndex) url.searchParams.set("last_index", lastIndex);
  if (lastAmount !== null && lastAmount !== undefined) {
    url.searchParams.set("last_disbursement_amount", String(lastAmount));
  }
  return fecFetch(url);
}

// One FEC request with the waits a multi-hour sweep needs: the key allows
// ~1,000 requests an hour, so a 429 means wait out the window, not skip the
// PAC's remaining pages; transient network and 5xx failures are retried.
async function fecFetch(url) {
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
        signal: AbortSignal.timeout(90000),
      });
    } catch (e) {
      if (attempt >= 4) throw e;
      await sleep(5000 * (attempt + 1));
      continue;
    }
    if (r.status === 429 && attempt < 10) {
      console.warn("  FEC rate limit reached — waiting 120s");
      await sleep(120000);
      continue;
    }
    if (r.status >= 500 && attempt < 4) {
      await sleep(5000 * (attempt + 1));
      continue;
    }
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      throw new Error(`FEC ${r.status}: ${body.slice(0, 200)}`);
    }
    await sleep(SLEEP_MS);
    return r.json();
  }
}


// ---------------------------------------------------------------------------
// Schedule E fetch (independent expenditures for or against a candidate)
// ---------------------------------------------------------------------------
async function fetchScheduleEPage(committeeId, cycle, lastIndex, lastAmount) {
  const url = new URL(`${FEC_BASE}/schedules/schedule_e/`);
  url.searchParams.set("api_key", FEC_API_KEY);
  url.searchParams.set("committee_id", committeeId);
  url.searchParams.set("cycle", String(cycle));
  url.searchParams.set("per_page", String(PER_PAGE));
  url.searchParams.set("sort", "-expenditure_amount");
  if (lastIndex) url.searchParams.set("last_index", lastIndex);
  if (lastAmount !== null && lastAmount !== undefined) {
    url.searchParams.set("last_expenditure_amount", String(lastAmount));
  }
  return fecFetch(url);
}


// ---------------------------------------------------------------------------
// Recipient resolution. Tries FEC committee id, FEC candidate id, then name.
// Creates a minimal stub entity when no match is found.
// ---------------------------------------------------------------------------
const _committeeCache = new Map(); // FEC committee_id -> entity_id
const _candidateCache = new Map(); // FEC candidate_id -> entity_id
const _nameCache = new Map();      // normalized name -> entity_id

function normName(n) {
  return (n || "").trim().toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
}

async function findOrCreateRecipient(opts) {
  const { fec_committee_id, fec_candidate_id, recipient_name, type_hint } = opts;

  // 1. Try committee id
  if (fec_committee_id) {
    if (_committeeCache.has(fec_committee_id)) return _committeeCache.get(fec_committee_id);
    const { data } = await supabase
      .from("entities").select("id")
      .filter("external_ids->>fec_committee_id", "eq", fec_committee_id)
      .limit(1).maybeSingle();
    if (data) {
      _committeeCache.set(fec_committee_id, data.id);
      return data.id;
    }
    // 1b. An earlier id of the same committee. Filers go on writing the id of
    //     an earlier committee of the same name (PACs still write C00002931
    //     for the NRCC, which last filed under it in 2012). When such a record
    //     was merged into the current one, the earlier id lives on in
    //     internal_key_aliases; without this lookup the row made a new record
    //     under the stale id (FEC id corrections of 2026-11-24, migrations 345,
    //     350 and 351).
    for (const key of [`fec_committee:${fec_committee_id}`, `fec_candidate_cmte:${fec_committee_id}`, `fec_pac:${fec_committee_id}`]) {
      const { data: viaAlias } = await supabase
        .from("entities").select("id")
        .contains("external_ids", { internal_key_aliases: [key] })
        .limit(1).maybeSingle();
      if (viaAlias) {
        _committeeCache.set(fec_committee_id, viaAlias.id);
        return viaAlias.id;
      }
    }
  }

  // 2. Try candidate id (people). A member of Congress carries every FEC
  //    candidate id they have ever filed under in external_ids.fec_candidate_ids
  //    (DC-1 crosswalk), so a House member's Senate-run id resolves to the
  //    same row as their House id. Restricted to persons: since DC-1 the
  //    candidate's own campaign committee (type pac) carries the same id, and
  //    an independent expenditure is for or against the person, not the
  //    committee (2026-10-14: American Mission's Obernolte IE had landed on
  //    "JAY OBERNOLTE FOR CONGRESS").
  if (fec_candidate_id) {
    if (_candidateCache.has(fec_candidate_id)) return _candidateCache.get(fec_candidate_id);
    const { data } = await supabase
      .from("entities").select("id")
      .eq("type", "person")
      .filter("external_ids->>fec_candidate_id", "eq", fec_candidate_id)
      .limit(1).maybeSingle();
    if (data) {
      _candidateCache.set(fec_candidate_id, data.id);
      return data.id;
    }
    const { data: viaList } = await supabase
      .from("entities").select("id")
      .eq("type", "person")
      .filter("external_ids->fec_candidate_ids", "cs", JSON.stringify([fec_candidate_id]))
      .limit(1).maybeSingle();
    if (viaList) {
      _candidateCache.set(fec_candidate_id, viaList.id);
      return viaList.id;
    }
  }

  // 3. Try by name (case-insensitive). A name alone may resolve to a
  // committee, an organization, or a person who carries a candidate or
  // member id, never to a private contributor row: that is how House
  // Majority PAC's spending against Rep. Mike Garcia landed on a retired
  // builder named Michael Garcia (migration 150). See canResolveRecipientByName.
  if (recipient_name) {
    const key = normName(recipient_name);
    if (_nameCache.has(key)) return _nameCache.get(key);
    const candidates = Array.from(new Set([recipient_name, personDisplayName(recipient_name)]));
    for (const candidate of candidates) {
      const { data } = await supabase
        .from("entities").select("id, name, type, external_ids, metadata")
        .ilike("name", candidate)
        .limit(5);
      const safe = (data || []).find(canResolveRecipientByName);
      if (safe) {
        _nameCache.set(key, safe.id);
        return safe.id;
      }
      if ((data || []).length > 0) {
        console.warn(`  name match refused for "${recipient_name}": only private contributor rows carry that name`);
      }
    }
  }

  // 4. Create a stub. When the name is already taken by a row the guard
  // above refused, a candidate id makes the stub distinguishable; without
  // one there is nothing to hang an identity on, so the row is skipped.
  if (!recipient_name) return null;
  let stubName = type_hint === "person" ? personDisplayName(recipient_name) : recipient_name;
  const { data: taken } = await supabase
    .from("entities").select("id, name, type, external_ids, metadata")
    .ilike("name", stubName)
    .limit(1);
  if (taken && taken.length > 0) {
    if (!fec_candidate_id) {
      console.warn(`  skipping "${recipient_name}": name taken by a private contributor row and no candidate id to distinguish it`);
      return null;
    }
    stubName = `${stubName} (FEC candidate ${fec_candidate_id})`;
  }
  const insertRow = {
    name: stubName,
    type: type_hint || "person",
    description: null,
    external_ids: Object.fromEntries(
      Object.entries({
        fec_committee_id: fec_committee_id || null,
        fec_candidate_id: fec_candidate_id || null,
      }).filter(([, v]) => v != null),
    ),
    metadata: {
      source: "fec_pac_outflows",
      created_via: "outflow_recipient_stub",
    },
  };
  const { data: created, error } = await supabase
    .from("entities").insert(insertRow).select("id").maybeSingle();
  if (error || !created) return null;
  if (fec_committee_id) _committeeCache.set(fec_committee_id, created.id);
  if (fec_candidate_id) _candidateCache.set(fec_candidate_id, created.id);
  _nameCache.set(normName(recipient_name), created.id);
  return created.id;
}


// ---------------------------------------------------------------------------
// Donation type for Schedule B contributions. Default 'direct' for explicit
// candidate contributions; transfers to affiliated party committees keep the
// 'pac' type so downstream filters can distinguish.
// ---------------------------------------------------------------------------
function disbursementType(row) {
  const entityType = (row.recipient_committee_entity_type || "").toUpperCase();
  if (entityType === "PTY" || entityType === "CCM") return "party";
  // All PAC disbursements use the 'pac' type, including direct candidate
  // contributions. The donations_type_check constraint only allows
  // 'individual', 'pac', 'party', and 'independent_expenditure'.
  return "pac";
}


// ---------------------------------------------------------------------------
// Insert a Schedule B disbursement as a donation row (PAC -> recipient).
// Idempotent on metadata.fec_sub_id, and amendment-aware: a disbursement
// re-reported in a later filing, or already captured from the recipient's
// Schedule A, updates the existing row rather than adding a second (_lib.js).
// ---------------------------------------------------------------------------
// insertDonationDeduped returns "error" on a transient network or database
// failure ("TypeError: fetch failed", 2026-10-15, C00113803). The row is then
// simply not stored, and after a delete-and-re-ingest that is lost data. Retry
// with backoff; a row that still fails is counted so the caller can refuse to
// call the PAC complete.
let _rowErrors = 0;
async function insertWithRetry(row) {
  let result = "error";
  for (let attempt = 0; attempt < 4; attempt++) {
    result = await insertDonationDeduped(row);
    if (result !== "error") return result;
    await sleep(3000 * (attempt + 1));
  }
  _rowErrors++;
  console.error(`  row still failing after retries: ${row.metadata?.fec_sub_id || "(no sub_id)"} ${row.amount} on ${row.date}`);
  return result;
}
function takeRowErrors() { const n = _rowErrors; _rowErrors = 0; return n; }

async function insertDisbursement(row, pacId, recipientId, cycle = CYCLE) {
  const amount = Number(row.disbursement_amount || 0);
  if (!(amount >= MIN_AMOUNT)) return false;   // negatives are reversals, handled in cancelVoids
  const date = row.disbursement_date || null;
  const subId = row.sub_id || null;
  if (DRY_RUN) return true;
  const result = await insertWithRetry({
    donor_id: pacId,
    recipient_id: recipientId,
    amount,
    date,
    cycle,
    type: disbursementType(row),
    source_url: `https://www.fec.gov/data/disbursements/?committee_id=${row.committee_id}&recipient_name=${encodeURIComponent(row.recipient_name || "")}`,
    metadata: {
      source: "fec_pac_outflows",
      schedule: "B",
      fec_sub_id: subId,
      fec_image_number: row.image_number || null,
      fec_transaction_id: row.transaction_id || null,
      fec_disbursement_purpose: row.disbursement_purpose_category || null,
      fec_disbursement_description: row.disbursement_description || null,
      fec_recipient_committee_id: row.recipient_committee_id || null,
      fec_recipient_state: row.recipient_state || null,
      fec_transaction_type: row.disbursement_type || null,
    },
  });
  return result !== "error";
}


// ---------------------------------------------------------------------------
// Insert a Schedule E independent expenditure as a donation row
// (PAC -> targeted candidate). type='independent_expenditure'.
// ---------------------------------------------------------------------------
async function insertIndependentExpenditure(row, pacId, recipientId, cycle = CYCLE) {
  // Apply the minimum to the magnitude and preserve signed FEC adjustments.
  const amount = Number(row.expenditure_amount || 0);
  if (!Number.isFinite(amount) || Math.abs(amount) < MIN_AMOUNT) return false;
  const date = row.expenditure_date || null;
  const subId = row.sub_id || null;
  if (DRY_RUN) return true;
  const result = await insertWithRetry({
    donor_id: pacId,
    recipient_id: recipientId,
    amount,
    date,
    cycle,
    type: "independent_expenditure",
    source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${row.committee_id}&candidate_id=${row.candidate_id || ""}`,
    metadata: {
      source: "fec_pac_outflows",
      schedule: "E",
      fec_sub_id: subId,
      fec_image_number: row.image_number || null,
      fec_transaction_id: row.transaction_id || null,
      support_oppose: row.support_oppose_indicator || null,
      fec_is_notice: !!row.is_notice,
      fec_filing_form: row.filing_form || null,
      fec_report_type: row.report_type || null,
      fec_amendment_indicator: row.amendment_indicator || null,
      fec_memo_code: row.memo_code || null,
      fec_candidate_id: row.candidate_id || null,
      fec_candidate_name: row.candidate_name || null,
      fec_candidate_office: row.candidate_office || null,
      fec_candidate_state: row.candidate_office_state || null,
      fec_candidate_district: row.candidate_office_district || null,
      fec_expenditure_date: row.expenditure_date || null,
      fec_dissemination_date: row.dissemination_date || null,
      fec_payee_name: row.payee_name || null,
      fec_office_sought: row.office_sought || null,
      fec_purpose: row.expenditure_description || null,
      fec_transaction_type: row.support_oppose_indicator === "O" ? "24A" : "24E",
    },
  });
  return result !== "error";
}


// ---------------------------------------------------------------------------
// Walk Schedule B for one PAC.
// ---------------------------------------------------------------------------
// Pair each negative (void / return) line with the matching earlier positive
// line and drop both. Returns the surviving positive lines.
function cancelVoids(rows) {
  const recipientKey = (r) => (r.recipient_committee_id || normName(r.recipient_name)) + "|" + Math.abs(Number(r.disbursement_amount || 0)).toFixed(2);
  const positives = rows.filter((r) => Number(r.disbursement_amount || 0) > 0);
  const negatives = rows.filter((r) => Number(r.disbursement_amount || 0) < 0);
  const consumed = new Set();
  let cancelled = 0;
  for (const neg of negatives) {
    const key = recipientKey(neg);
    const negDate = neg.disbursement_date || "";
    // the latest positive line on or before the void, not already cancelled
    const match = positives
      .filter((p) => !consumed.has(p) && recipientKey(p) === key && (p.disbursement_date || "") <= negDate)
      .sort((a, b) => (b.disbursement_date || "").localeCompare(a.disbursement_date || ""))[0];
    if (match) { consumed.add(match); cancelled++; }
  }
  return { kept: positives.filter((p) => !consumed.has(p)), cancelled, unmatchedNegatives: negatives.length - cancelled };
}

// Every Schedule B line for one PAC and cycle. Throws if any page fails
// after fecFetch's retries: a partial page set can hold a gift whose void sits
// on the missing page, and storing it would count a cancelled cheque.
async function fetchScheduleBRows(pac, { cycle = CYCLE, maxPages = MAX_PAGES } = {}) {
  let lastIndex = null;
  let lastAmount = null;
  let pageNum = 0;
  const rows = [];
  while (pageNum < maxPages) {
    pageNum++;
    let payload;
    try {
      payload = await fetchScheduleBPage(pac.fec_id, cycle, lastIndex, lastAmount);
    } catch (e) {
      throw new Error(`Sched B page ${pageNum} failed: ${e.message?.slice(0, 120)}`);
    }
    const results = payload.results || [];
    if (results.length === 0) break;
    rows.push(...results);
    const last = results[results.length - 1];
    lastIndex = last.sub_id || last.transaction_id || null;
    lastAmount = last.disbursement_amount;
    if (results.length < PER_PAGE) break;
  }
  return { rows, pages: pageNum };
}

// Cancel voids across the complete line set, then store what survives.
async function storeScheduleBRows(pac, rows, pages, { cycle = CYCLE } = {}) {
  let inserted = 0;
  let total = 0;
  const { kept, cancelled, unmatchedNegatives } = cancelVoids(rows);
  for (const row of kept) {
    total += Number(row.disbursement_amount || 0);
    const recipientId = await findOrCreateRecipient({
      fec_committee_id: row.recipient_committee_id || null,
      fec_candidate_id: null,
      recipient_name: row.recipient_name || null,
      type_hint: row.recipient_committee_entity_type === "CAN" ? "person" : "organization",
    });
    if (!recipientId) continue;
    const ok = await insertDisbursement(row, pac.id, recipientId, cycle);
    if (ok) inserted++;
  }
  console.log(`  Schedule B: ${inserted} rows, ~${fmt(total)} across ${pages} pages; ${cancelled} voided/returned lines cancelled against their originals${unmatchedNegatives ? `, ${unmatchedNegatives} unmatched negative lines skipped` : ""}`);
  return inserted;
}

// Fetch every page, then store. If any page fails, store nothing for this PAC
// this run (the next run fills it in) rather than a partial, void-blind set.
async function processScheduleB(pac, { cycle = CYCLE, maxPages = MAX_PAGES } = {}) {
  let fetched;
  try {
    fetched = await fetchScheduleBRows(pac, { cycle, maxPages });
  } catch (e) {
    console.error(`  ${e.message}; nothing stored for ${pac.fec_id} this run`);
    return 0;
  }
  return storeScheduleBRows(pac, fetched.rows, fetched.pages, { cycle });
}


// ---------------------------------------------------------------------------
// Walk Schedule E for one PAC.
// ---------------------------------------------------------------------------
async function fetchAllScheduleE(committeeId, cycle, maxPages) {
  const rows = [];
  let lastIndex = null;
  let lastAmount = null;
  let pageNum = 0;
  while (pageNum < maxPages) {
    pageNum++;
    let payload;
    try {
      payload = await fetchScheduleEPage(committeeId, cycle, lastIndex, lastAmount);
    } catch (e) {
      // Same rule as Schedule B: a partial page set is not stored. A missing
      // page can hold the report line that supersedes a notice we kept.
      throw new Error(`Sched E page ${pageNum} failed: ${e.message?.slice(0, 120)}`);
    }
    const results = payload.results || [];
    if (results.length === 0) break;
    rows.push(...results);
    const last = results[results.length - 1];
    lastIndex = last.sub_id || last.transaction_id || null;
    lastAmount = last.expenditure_amount;
    if (results.length < PER_PAGE) break;
  }
  return { rows, pages: pageNum };
}

// Which Schedule E lines count once. See the header: memo lines never; a
// notice only when no periodic report covers it yet.
function dedupeScheduleE(rows, coverageEnd) {
  const dateOf = (r) => (r.dissemination_date || r.expenditure_date || "").slice(0, 10);
  const reports = rows.filter((r) => !r.is_notice && String(r.memo_code || "").toUpperCase() !== "X");
  const kept = [];
  const dropped = { memo: 0, noticeCovered: 0, noticeMatched: 0 };
  for (const row of rows) {
    if (String(row.memo_code || "").toUpperCase() === "X") { dropped.memo++; continue; }
    if (row.is_notice) {
      const d = dateOf(row);
      if (coverageEnd && d && d <= coverageEnd) { dropped.noticeCovered++; continue; }
      if (!coverageEnd) {
        const amt = Number(row.expenditure_amount || 0);
        const t = Date.parse(d);
        const matched = reports.some((p) => p.candidate_id === row.candidate_id
          && Math.abs(Number(p.expenditure_amount || 0) - amt) < 0.005
          && Math.abs(Date.parse(dateOf(p)) - t) <= 30 * 86400000);
        if (matched) { dropped.noticeMatched++; continue; }
      }
    }
    kept.push(row);
  }
  return { kept, dropped };
}

// Pass opts.rows (from fetchAllScheduleE) when the caller has already fetched
// the complete line set, e.g. before deleting the PAC's earlier rows.
async function processScheduleE(pac, { cycle = CYCLE, maxPages = MAX_PAGES, coverageEnd = null, rows: prefetched = null } = {}) {
  let rows; let pages;
  if (prefetched) { rows = prefetched; pages = "(prefetched)"; }
  else {
    try {
      ({ rows, pages } = await fetchAllScheduleE(pac.fec_id, cycle, maxPages));
    } catch (e) {
      console.error(`  ${e.message}; nothing stored for ${pac.fec_id} this run`);
      return 0;
    }
  }
  const { kept, dropped } = dedupeScheduleE(rows, coverageEnd);
  let inserted = 0;
  let total = 0;
  let notices = 0;
  for (const row of kept) {
    total += Number(row.expenditure_amount || 0);
    if (row.is_notice) notices++;
    const recipientId = await findOrCreateRecipient({
      fec_committee_id: null,
      fec_candidate_id: row.candidate_id || null,
      recipient_name: row.candidate_name || null,
      type_hint: "person",
    });
    if (!recipientId) continue;
    const ok = await insertIndependentExpenditure(row, pac.id, recipientId, cycle);
    if (ok) inserted++;
  }
  console.log(`  Schedule E: ${inserted} rows (~${fmt(total)}, ${notices} post-report notices) from ${rows.length} lines over ${pages} pages; dropped ${dropped.memo} memo, ${dropped.noticeCovered + dropped.noticeMatched} notices superseded by report lines${coverageEnd ? ` (coverage to ${coverageEnd})` : ""}`);
  return inserted;
}


// ---------------------------------------------------------------------------
// PAC target selection. Defaults to all PACs with a structured FEC committee
// id. --committee selects one. --top N selects the top N by missing
// outflow dollars from the P7-T1 audit.
// ---------------------------------------------------------------------------
async function selectPacs() {
  if (COMMITTEES_ARG) {
    const ids = COMMITTEES_ARG.split(",").map((s) => s.trim()).filter(Boolean);
    const { data } = await supabase
      .from("entities")
      .select("id, name, external_ids")
      .eq("type", "pac")
      .in("external_ids->>fec_committee_id", ids);
    const found = new Map((data || []).map((e) => [e.external_ids.fec_committee_id, e]));
    for (const id of ids) if (!found.has(id)) console.error(`No PAC entity with fec_committee_id=${id}; skipping (create it first)`);
    return ids.filter((id) => found.has(id)).map((id) => ({ id: found.get(id).id, name: found.get(id).name, fec_id: id, missing: null }));
  }

  if (COMMITTEE_ARG) {
    const { data } = await supabase
      .from("entities")
      .select("id, name, external_ids")
      .eq("type", "pac")
      .filter("external_ids->>fec_committee_id", "eq", COMMITTEE_ARG)
      .limit(1).maybeSingle();
    if (!data) {
      console.error(`No PAC found with fec_committee_id=${COMMITTEE_ARG}`);
      return [];
    }
    return [{ id: data.id, name: data.name, fec_id: COMMITTEE_ARG, missing: null }];
  }

  if (TOP) {
    const { data } = await supabase
      .from("entities")
      .select("id, name, external_ids, metadata")
      .eq("type", "pac")
      .not("metadata->fec_divergence_pct->outflow", "is", null)
      .limit(2000);
    const scored = (data || [])
      .map((e) => {
        const fec_id = e.external_ids?.fec_committee_id;
        const div = Number(e.metadata?.fec_divergence_pct?.outflow ?? 0);
        const disbs = Number(e.metadata?.fec_cycle_totals?.disbursements ?? 0);
        const missing = (disbs * div) / 100;
        return { id: e.id, name: e.name, fec_id, missing };
      })
      .filter((p) => p.fec_id && p.missing > 0)
      .sort((a, b) => b.missing - a.missing)
      .slice(0, TOP);
    return scored;
  }

  // default: all PACs with FEC committee id
  const { data } = await supabase
    .from("entities")
    .select("id, name, external_ids")
    .eq("type", "pac")
    .filter("external_ids->>fec_committee_id", "neq", "")
    .limit(2000);
  return (data || [])
    .map((e) => ({
      id: e.id,
      name: e.name,
      fec_id: e.external_ids?.fec_committee_id,
      missing: null,
    }))
    .filter((p) => p.fec_id);
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== FEC PAC outflow ingest (Schedule B + E) ===");
  console.log(`  Cycle: ${CYCLE}`);
  console.log(`  Max pages: ${MAX_PAGES}`);
  console.log(`  Min amount: ${fmt(MIN_AMOUNT)}`);
  console.log(`  Schedule: ${SCHEDULE}`);
  console.log(`  Dry run: ${DRY_RUN}\n`);

  const pacs = await selectPacs();
  if (pacs.length === 0) {
    console.log("No target PACs.");
    return;
  }
  console.log(`Targeting ${pacs.length} PACs.\n`);

  let totalB = 0;
  let totalE = 0;
  for (let i = 0; i < pacs.length; i++) {
    const pac = pacs[i];
    const tag = pac.missing != null ? ` (missing ${fmt(pac.missing)})` : "";
    console.log(`\n[${i + 1}/${pacs.length}] ${pac.name} (${pac.fec_id})${tag}`);
    if (SCHEDULE === "b" || SCHEDULE === "both") {
      totalB += await processScheduleB(pac);
    }
    if (SCHEDULE === "e" || SCHEDULE === "both") {
      totalE += await processScheduleE(pac);
    }
  }

  console.log("\n=== SUMMARY ===");
  console.log(`  PACs processed: ${pacs.length}`);
  console.log(`  Schedule B disbursement rows inserted: ${totalB}`);
  console.log(`  Schedule E independent-expenditure rows inserted: ${totalE}`);
  console.log("\nRe-run scripts/audit/fec-reconciliation.js to refresh divergence flags.");

  await refreshHomepageStatsCache();
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
  });
}

module.exports = { processScheduleB, fetchScheduleBRows, storeScheduleBRows, processScheduleE, fetchAllScheduleE, dedupeScheduleE, insertIndependentExpenditure, findOrCreateRecipient, selectPacs, takeRowErrors };
