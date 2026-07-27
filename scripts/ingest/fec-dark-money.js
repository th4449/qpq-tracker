#!/usr/bin/env node

// scripts/ingest/fec-dark-money.js
//
// Phase 10 — Dark Money Tracing (P10-T1).
//
// Ingests two categories of dark money spending from the FEC:
//
//   1. Form 5 — Independent expenditures by non-committee filers (501(c)(4)s,
//      501(c)(6)s, corporations, unions, etc. that are NOT registered political
//      committees). These organizations spend money for or against candidates
//      without disclosing their donors to the FEC.
//
//   2. Form 9 — Electioneering communications. Broadcast ads that mention a
//      federal candidate within 30 days of a primary or 60 days of a general
//      election. Filed by any person or organization that spends $10,000+ on
//      such communications.
//
// How it works:
//   Step 1: Discover dark money filers by querying FEC /filings/ for form_type
//           F5 (and separately /electioneering/ for Form 9 data).
//   Step 2: For each Form 5 filer, resolve or create an entity, tag with
//           tax_status and dark_money_filer metadata.
//   Step 3: Fetch their independent expenditure itemizations from
//           /schedules/schedule_e/ and insert as donation rows.
//   Step 4: Fetch electioneering communications from /electioneering/ and
//           insert as donation rows with type 'electioneering_communication'.
//
// Usage:
//   node scripts/ingest/fec-dark-money.js                       # 2024 cycle, both forms
//   node scripts/ingest/fec-dark-money.js --cycle 2022          # different cycle
//   node scripts/ingest/fec-dark-money.js --form 5              # Form 5 only
//   node scripts/ingest/fec-dark-money.js --form 9              # Form 9 only
//   node scripts/ingest/fec-dark-money.js --committee C00000000 # one filer only
//   node scripts/ingest/fec-dark-money.js --min-amount 10000    # threshold per row
//   node scripts/ingest/fec-dark-money.js --max-pages 30        # cap pagination per filer
//   node scripts/ingest/fec-dark-money.js --top 50              # top N filers by total
//   node scripts/ingest/fec-dark-money.js --dry-run             # preview only
//   node scripts/ingest/fec-dark-money.js --skip 3              # skip first N filers (resume after crash)
//
// Requires FEC_API_KEY in .env.local.

const { supabase, sleep, requireEnv, upsertEntity, classifyEntityByName, insertDonationDeduped } = require("./_lib");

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
const MAX_PAGES = parseInt(argVal("--max-pages") || "30", 10);
const MIN_AMOUNT = parseFloat(argVal("--min-amount") || "10000");
const TOP = argVal("--top") ? parseInt(argVal("--top"), 10) : null;
const COMMITTEE_ARG = argVal("--committee");
const FORM_ARG = (argVal("--form") || "both").toLowerCase();  // 5 | 9 | both
const SKIP_N = parseInt(argVal("--skip") || "0", 10);  // skip first N filers (resume)

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);


// ---------------------------------------------------------------------------
// Generic FEC fetch with retry and rate limiting.
// Retries on 429 (rate limit) and timeouts, up to 3 attempts.
// ---------------------------------------------------------------------------
async function fecFetch(url, attempt = 1) {
  const MAX_ATTEMPTS = 3;
  let r;
  try {
    r = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
      signal: AbortSignal.timeout(120000),  // 2 min timeout
    });
  } catch (err) {
    // Timeout or network error
    if (attempt < MAX_ATTEMPTS) {
      const waitSec = 30 * attempt;
      console.warn(`  Fetch error (attempt ${attempt}/${MAX_ATTEMPTS}): ${err.message} — retrying in ${waitSec}s...`);
      await sleep(waitSec * 1000);
      return fecFetch(url, attempt + 1);
    }
    throw err;
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    if (r.status === 429) {
      console.warn("  Rate limited — sleeping 60s...");
      await sleep(60000);
      return fecFetch(url, attempt);
    }
    throw new Error(`FEC ${r.status}: ${body.slice(0, 200)}`);
  }
  await sleep(SLEEP_MS);
  return r.json();
}


// ---------------------------------------------------------------------------
// Step 1: Discover Form 5 filers from FEC /filings/ endpoint.
// Returns an array of { committee_id, committee_name, total_independent_expenditures }.
// ---------------------------------------------------------------------------
async function discoverForm5Filers(cycle) {
  console.log(`\n=== Discovering Form 5 filers for ${cycle} cycle ===\n`);
  const filers = new Map(); // committee_id -> { name, total }
  let page = 1;
  let lastIndex = null;

  while (page <= MAX_PAGES * 2) { // Allow more pages for discovery
    const url = new URL(`${FEC_BASE}/filings/`);
    url.searchParams.set("api_key", FEC_API_KEY);
    url.searchParams.set("form_type", "F5");
    url.searchParams.set("cycle", String(cycle));
    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("sort", "-total_independent_expenditures");
    if (lastIndex) url.searchParams.set("last_index", lastIndex);

    const data = await fecFetch(url.toString());
    const results = data?.results || [];
    if (results.length === 0) break;

    for (const filing of results) {
      const cid = filing.committee_id;
      if (!cid) continue;
      const existing = filers.get(cid);
      const filingTotal = Math.abs(Number(filing.total_independent_expenditures || 0));
      if (!existing || filingTotal > existing.total) {
        filers.set(cid, {
          committee_id: cid,
          committee_name: filing.committee_name || filing.filer_name || cid,
          total: filingTotal,
        });
      }
    }

    // Pagination
    const pagination = data?.pagination || {};
    lastIndex = pagination.last_indexes?.last_index || null;
    if (!lastIndex || results.length < PER_PAGE) break;
    page++;
  }

  let filerList = Array.from(filers.values())
    .filter(f => f.total >= MIN_AMOUNT)
    .sort((a, b) => b.total - a.total);

  if (TOP) filerList = filerList.slice(0, TOP);

  console.log(`  Found ${filerList.length} Form 5 filers with spending >= ${fmt(MIN_AMOUNT)}`);
  if (filerList.length > 0) {
    console.log(`  Top filer: ${filerList[0].committee_name} — ${fmt(filerList[0].total)}`);
  }
  return filerList;
}


// ---------------------------------------------------------------------------
// Step 2: Resolve or create entity for a dark money filer.
// Tags them with tax_status and dark_money_filer metadata.
// ---------------------------------------------------------------------------
async function resolveOrCreateFiler(filer) {
  const internalKey = `fec_${filer.committee_id}`;

  // Check if entity exists by FEC committee_id in external_ids
  const { data: existingRows } = await supabase
    .from("entities")
    .select("id, metadata")
    .filter("external_ids->>fec_committee_id", "eq", filer.committee_id)
    .limit(1);

  if (existingRows && existingRows.length > 0) {
    const entity = existingRows[0];
    // Update metadata to tag as dark money filer if not already tagged
    const meta = entity.metadata || {};
    if (!meta.dark_money_filer) {
      await supabase
        .from("entities")
        .update({
          metadata: {
            ...meta,
            dark_money_filer: "true",
            fec_form5_filer: true,
            tax_status: meta.tax_status || "unknown_nonprofit",
          },
        })
        .eq("id", entity.id);
    }
    return entity.id;
  }

  // Also check by internal_key
  const { data: byKey } = await supabase
    .from("entities")
    .select("id, metadata")
    .filter("external_ids->>internal_key", "eq", internalKey)
    .limit(1);

  if (byKey && byKey.length > 0) {
    const entity = byKey[0];
    const meta = entity.metadata || {};
    if (!meta.dark_money_filer) {
      await supabase
        .from("entities")
        .update({
          metadata: {
            ...meta,
            dark_money_filer: "true",
            fec_form5_filer: true,
            tax_status: meta.tax_status || "unknown_nonprofit",
          },
        })
        .eq("id", entity.id);
    }
    return entity.id;
  }

  // Create new entity
  if (DRY_RUN) return "dry-run-placeholder";

  const entityId = await upsertEntity({
    name: filer.committee_name,
    type: "organization",
    description: null,
    internal_key: internalKey,
    metadata: {
      source: "fec_dark_money",
      dark_money_filer: "true",
      fec_form5_filer: true,
      tax_status: "unknown_nonprofit",
    },
    external_ids: {
      fec_committee_id: filer.committee_id,
    },
  });

  return entityId;
}


// ---------------------------------------------------------------------------
// Candidate resolution. Similar to fec-pac-outflows.js pattern.
// ---------------------------------------------------------------------------
const _candidateCache = new Map();
const _nameCache = new Map();

async function resolveCandidate(opts) {
  const { candidate_id, candidate_name } = opts;

  // By FEC candidate ID
  if (candidate_id) {
    if (_candidateCache.has(candidate_id)) return _candidateCache.get(candidate_id);
    const { data } = await supabase
      .from("entities").select("id")
      .filter("external_ids->>fec_candidate_id", "eq", candidate_id)
      .limit(1);
    if (data && data.length > 0) {
      _candidateCache.set(candidate_id, data[0].id);
      return data[0].id;
    }
  }

  // By name
  if (candidate_name) {
    const normKey = candidate_name.trim().toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
    if (_nameCache.has(normKey)) return _nameCache.get(normKey);
    const { data } = await supabase
      .from("entities").select("id")
      .ilike("name", candidate_name)
      .limit(1);
    if (data && data.length > 0) {
      _nameCache.set(normKey, data[0].id);
      return data[0].id;
    }
  }

  // Create stub
  if (!candidate_name) return null;
  if (DRY_RUN) return "dry-run-placeholder";

  const entityId = await upsertEntity({
    name: candidate_name,
    type: "person",
    description: null,
    internal_key: candidate_id ? `fec_cand_${candidate_id}` : `fec_target_${candidate_name.toLowerCase().replace(/\s+/g, "_").slice(0, 40)}`,
    external_ids: candidate_id ? { fec_candidate_id: candidate_id } : {},
    metadata: { source: "fec_dark_money", created_via: "dark_money_target_stub" },
  });

  if (entityId) {
    if (candidate_id) _candidateCache.set(candidate_id, entityId);
    _nameCache.set(candidate_name.trim().toLowerCase(), entityId);
  }
  return entityId;
}


// ---------------------------------------------------------------------------
// Step 3: Fetch and insert Form 5 independent expenditures for one filer.
//
// Three-tiered data source strategy:
//   Tier 1: /schedules/schedule_e/ (processed, most complete when available)
//   Tier 2: /schedules/schedule_e/efile/ (e-filing data, available sooner)
//   Tier 3: Filing-level total from /filings/ (always available, not itemized)
//
// Most C9-prefix Form 5 filers have filing totals in /filings/ but no
// itemized data in schedule_e. When only the filing total is available,
// we insert a single aggregated row labeled "filing_level_aggregate"
// so the spending is captured with proper methodology disclosure.
// ---------------------------------------------------------------------------

// Generic paginated schedule_e fetcher. Works for both /schedule_e/ and
// /schedule_e/efile/ by accepting a base URL.
async function fetchScheduleEPages(baseEndpoint, committeeId, cycle, maxPages) {
  const all = [];
  let lastIndex = null;
  let lastAmount = null;
  let pageNum = 0;

  while (pageNum < maxPages) {
    const url = new URL(baseEndpoint);
    url.searchParams.set("api_key", FEC_API_KEY);
    url.searchParams.set("committee_id", committeeId);
    url.searchParams.set("cycle", String(cycle));
    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("sort", "-expenditure_amount");
    if (lastIndex) url.searchParams.set("last_index", lastIndex);
    if (lastAmount !== null && lastAmount !== undefined) {
      url.searchParams.set("last_expenditure_amount", String(lastAmount));
    }

    let data;
    try {
      data = await fecFetch(url.toString());
    } catch (err) {
      // Some e-filing endpoints return 404 for committee IDs they don't
      // track. Treat as empty rather than fatal.
      if (/404|not found/i.test(err.message)) break;
      throw err;
    }
    const results = data?.results || [];
    if (results.length === 0) break;
    all.push(...results);

    const pagination = data?.pagination || {};
    lastIndex = pagination.last_indexes?.last_index || null;
    const lastExpAmt = pagination.last_indexes?.last_expenditure_amount;
    lastAmount = lastExpAmt !== undefined ? lastExpAmt : null;
    if (!lastIndex || results.length < PER_PAGE) break;
    pageNum++;
  }
  return all;
}


async function ingestForm5IEs(filer, filerId) {
  if (!filerId) return { inserted: 0, skipped: 0, total: 0 };

  // --- Tier 1: processed schedule_e ---
  let items = await fetchScheduleEPages(
    `${FEC_BASE}/schedules/schedule_e/`, filer.committee_id, CYCLE, MAX_PAGES,
  );

  // --- Tier 2: e-filing schedule_e (fallback) ---
  if (items.length === 0) {
    items = await fetchScheduleEPages(
      `${FEC_BASE}/schedules/schedule_e/efile/`, filer.committee_id, CYCLE, MAX_PAGES,
    );
    if (items.length > 0) {
      console.log(`    (used e-filing fallback: ${items.length} rows)`);
    }
  }

  // --- Process itemized results (Tier 1 or 2) ---
  let inserted = 0;
  let skipped = 0;
  let totalAmount = 0;

  for (const ie of items) {
    const amount = Math.abs(Number(ie.expenditure_amount || 0));
    if (amount < MIN_AMOUNT) { skipped++; continue; }

    // Magnitude guard: flag implausible single transactions for manual review.
    // No single Form 5 expenditure should plausibly exceed $50M. The Food and
    // Water Action anomaly ($114M per line item) was caused by the FEC API
    // returning cumulative/total amounts on individual line items from amended
    // filings. See QPQ-FEC-Reconciliation.md section 4c.
    if (amount > 50_000_000) {
      console.warn(`  *** MAGNITUDE WARNING: ${filer.committee_name} has a single IE of ${fmt(amount)}. Skipping — manual review required. ***`);
      skipped++;
      continue;
    }

    totalAmount += amount;

    const candidateId = await resolveCandidate({
      candidate_id: ie.candidate_id || null,
      candidate_name: ie.candidate_name || (ie.candidate_first_name
        ? `${ie.candidate_first_name || ""} ${ie.candidate_last_name || ""}`.trim()
        : null),
    });

    if (!candidateId) { skipped++; continue; }
    if (DRY_RUN) { inserted++; continue; }

    const subId = ie.sub_id || null;

    // Amendment-aware insert. Form 5 filers routinely report an expenditure on
    // a 24/48-hour notice and again in a later filing; insertDonationDeduped
    // updates the row we already have instead of adding a second one.
    const outcome = await insertDonationDeduped({
      donor_id: filerId,
      recipient_id: candidateId,
      amount,
      date: ie.expenditure_date || null,
      type: "independent_expenditure",
      source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${filer.committee_id}&candidate_id=${ie.candidate_id || ""}`,
      metadata: {
        source: "fec_dark_money_f5",
        form_type: "F5",
        filer_type: "non_committee",
        data_tier: "itemized",
        fec_sub_id: subId,
        fec_image_number: ie.image_number || null,
        fec_transaction_id: ie.transaction_id || null,
        support_oppose: ie.support_oppose_indicator || null,
        fec_candidate_id: ie.candidate_id || null,
        fec_payee_name: ie.payee_name || null,
        fec_office_sought: ie.office_sought || null,
        fec_purpose: ie.expenditure_description || null,
        fec_filing_form: ie.filing_form || "F5",
        fec_transaction_type: ie.support_oppose_indicator === "O" ? "24A" : "24E",
      },
    });

    if (outcome === "duplicate" || outcome === "superseded" || outcome === "error") {
      skipped++;
      continue;
    }
    inserted++;
  }

  // --- Tier 3: filing-level aggregate (if no itemized data found) ---
  // When the FEC API has no itemized schedule_e data for a Form 5 filer,
  // fall back to the total from the /filings/ discovery step. This ensures
  // we capture the spending with proper methodology labeling rather than
  // silently dropping orgs with millions in reported dark money spending.
  if (items.length === 0 && filer.total >= MIN_AMOUNT) {
    console.log(`    (no itemized data — using filing-level total: ${fmt(filer.total)})`);

    if (!DRY_RUN) {
      // For filing-level aggregates, we don't have a candidate target.
      // Insert as a self-referencing row (filer -> filer) with metadata
      // clearly marking it as an unitemized filing aggregate. The front-end
      // will render this with a "filing total, candidates unknown" label.
      // These aggregates carry no sub_id, so a plain insert would duplicate
      // the row on every re-run; insertDonationDeduped matches on the tuple.
      const aggOutcome = await insertDonationDeduped({
        donor_id: filerId,
        recipient_id: filerId,  // self-ref: "this org spent X total"
        amount: filer.total,
        date: null,
        type: "independent_expenditure",
        source_url: `https://www.fec.gov/data/filings/?committee_id=${filer.committee_id}&form_type=F5`,
        metadata: {
          source: "fec_dark_money_f5",
          form_type: "F5",
          filer_type: "non_committee",
          data_tier: "filing_level_aggregate",
          methodology: "Filing-level total from FEC Form 5. Individual candidate targets not available through FEC API. Reported total independent expenditures for this cycle.",
          fec_committee_id: filer.committee_id,
          fec_reported_total: filer.total,
          cycle: CYCLE,
        },
      });

      if (aggOutcome === "inserted" || aggOutcome === "updated") {
        inserted++;
        totalAmount = filer.total;
      }
    } else {
      inserted++;
      totalAmount = filer.total;
    }
  }

  return { inserted, skipped, total: totalAmount };
}


// ---------------------------------------------------------------------------
// Step 4: Fetch and insert Form 9 electioneering communications.
// Uses /electioneering/ endpoint.
// ---------------------------------------------------------------------------
async function ingestElectioneeringComms(cycle) {
  console.log(`\n=== Ingesting Form 9 Electioneering Communications for ${cycle} ===\n`);

  // The FEC /electioneering/ endpoint's "cycle" parameter is unreliable —
  // it returned data from 2007-2020 when called with cycle=2024 during the
  // initial ingestion run. Use min_date/max_date to enforce the cycle window.
  // A typical 2-year cycle runs Jan 1 of the odd year through Dec 31 of the
  // even year (e.g. 2023-01-01 through 2024-12-31 for the 2024 cycle).
  const cycleStart = `${cycle - 1}-01-01`;
  const cycleEnd = `${cycle}-12-31`;
  console.log(`  Date filter: ${cycleStart} to ${cycleEnd}`);

  let lastIndex = null;
  let pageNum = 0;
  let inserted = 0;
  let skipped = 0;
  let totalAmount = 0;
  const filersSeen = new Set();

  while (pageNum < MAX_PAGES * 2) {
    const url = new URL(`${FEC_BASE}/electioneering/`);
    url.searchParams.set("api_key", FEC_API_KEY);
    url.searchParams.set("min_date", cycleStart);
    url.searchParams.set("max_date", cycleEnd);
    url.searchParams.set("per_page", String(PER_PAGE));
    url.searchParams.set("sort", "-disbursement_amount");
    if (COMMITTEE_ARG) url.searchParams.set("committee_id", COMMITTEE_ARG);
    if (lastIndex) url.searchParams.set("last_index", lastIndex);

    const data = await fecFetch(url.toString());
    const results = data?.results || [];
    if (results.length === 0) break;

    for (const ec of results) {
      const amount = Math.abs(Number(ec.disbursement_amount || ec.calculated_candidate_share || 0));
      if (amount < MIN_AMOUNT) { skipped++; continue; }

      // Magnitude guard (same rationale as Form 5 guard)
      if (amount > 50_000_000) {
        console.warn(`  *** MAGNITUDE WARNING: ${ec.committee_name || ec.committee_id} has a single EC of ${fmt(amount)}. Skipping — manual review required. ***`);
        skipped++;
        continue;
      }

      totalAmount += amount;

      // Resolve the filer (the org making the electioneering communication)
      const filerCid = ec.committee_id;
      if (!filerCid) { skipped++; continue; }
      filersSeen.add(filerCid);

      const filerId = await resolveOrCreateFiler({
        committee_id: filerCid,
        committee_name: ec.committee_name || filerCid,
        total: amount,
      });
      if (!filerId) { skipped++; continue; }

      // Resolve the candidate targeted
      const candidateId = await resolveCandidate({
        candidate_id: ec.candidate_id || null,
        candidate_name: ec.candidate_name || null,
      });
      if (!candidateId) { skipped++; continue; }

      if (DRY_RUN) { inserted++; continue; }

      const subId = ec.sub_id || ec.idx || null;
      const { error } = await supabase.from("donations").insert({
        donor_id: filerId,
        recipient_id: candidateId,
        amount,
        date: ec.disbursement_date || ec.election_other_description || null,
        type: "electioneering_communication",
        source_url: `https://www.fec.gov/data/electioneering-communications/?committee_id=${filerCid}`,
        metadata: {
          source: "fec_dark_money_f9",
          form_type: "F9",
          filer_type: "non_committee",
          fec_sub_id: subId,
          fec_committee_id: filerCid,
          fec_candidate_id: ec.candidate_id || null,
          fec_candidate_name: ec.candidate_name || null,
          fec_election_type: ec.election_type || null,
          fec_communication_date: ec.communication_date || null,
          fec_public_distribution_date: ec.public_distribution_date || null,
          fec_purpose: ec.purpose_description || null,
          fec_number_of_candidates: ec.number_of_candidates || null,
          fec_calculated_candidate_share: ec.calculated_candidate_share || null,
        },
      });

      if (error) {
        if (/duplicate|unique/i.test(error.message)) { skipped++; continue; }
        console.warn(`  EC insert error: ${error.message.slice(0, 120)}`);
        skipped++;
        continue;
      }
      inserted++;
    }

    // Pagination
    const pagination = data?.pagination || {};
    lastIndex = pagination.last_indexes?.last_index || null;
    if (!lastIndex || results.length < PER_PAGE) break;
    pageNum++;
  }

  console.log(`  Form 9 results: ${inserted} inserted, ${skipped} skipped`);
  console.log(`  Total electioneering spend: ${fmt(totalAmount)}`);
  console.log(`  Unique filers: ${filersSeen.size}`);
  return { inserted, skipped, total: totalAmount, filers: filersSeen.size };
}


// ---------------------------------------------------------------------------
// Main orchestrator.
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== FEC Dark Money Ingestion (Phase 10 — P10-T1) ===");
  console.log(`  Cycle: ${CYCLE}`);
  console.log(`  Form: ${FORM_ARG}`);
  console.log(`  Min amount: ${fmt(MIN_AMOUNT)}`);
  console.log(`  Max pages per filer: ${MAX_PAGES}`);
  if (DRY_RUN) console.log("  *** DRY RUN — no database writes ***");
  if (COMMITTEE_ARG) console.log(`  Single committee: ${COMMITTEE_ARG}`);
  if (TOP) console.log(`  Top N filers: ${TOP}`);
  if (SKIP_N > 0) console.log(`  Skipping first ${SKIP_N} filers (resume mode)`);

  let totalF5Inserted = 0;
  let totalF5Skipped = 0;
  let totalF5Amount = 0;
  let totalF9Inserted = 0;
  let totalF9Skipped = 0;
  let totalF9Amount = 0;

  // --- Form 5 Independent Expenditures ---
  if (FORM_ARG === "5" || FORM_ARG === "both") {
    let filers;

    if (COMMITTEE_ARG) {
      // Single filer mode
      filers = [{
        committee_id: COMMITTEE_ARG,
        committee_name: COMMITTEE_ARG,
        total: 0,
      }];
    } else {
      filers = await discoverForm5Filers(CYCLE);
    }

    console.log(`\n=== Processing ${filers.length} Form 5 filers ===\n`);

    for (let i = 0; i < filers.length; i++) {
      if (i < SKIP_N) {
        console.log(`  [${i + 1}/${filers.length}] SKIPPED (resume) — ${filers[i].committee_name}`);
        continue;
      }

      const filer = filers[i];
      console.log(`  [${i + 1}/${filers.length}] ${filer.committee_name} (${filer.committee_id}) — reported ${fmt(filer.total)}`);

      let filerId, result;
      try {
        filerId = await resolveOrCreateFiler(filer);
        result = await ingestForm5IEs(filer, filerId);
      } catch (err) {
        console.error(`  ERROR processing ${filer.committee_name}: ${err.message}`);
        console.error(`  Use --skip ${i} to resume from this filer`);
        result = { inserted: 0, skipped: 0, total: 0 };
      }

      totalF5Inserted += result.inserted;
      totalF5Skipped += result.skipped;
      totalF5Amount += result.total;

      console.log(`    -> ${result.inserted} inserted, ${result.skipped} skipped, ${fmt(result.total)} total`);
    }
  }

  // --- Form 9 Electioneering Communications ---
  if (FORM_ARG === "9" || FORM_ARG === "both") {
    const result = await ingestElectioneeringComms(CYCLE);
    totalF9Inserted = result.inserted;
    totalF9Skipped = result.skipped;
    totalF9Amount = result.total;
  }

  // --- Summary ---
  console.log("\n=== DARK MONEY INGESTION COMPLETE ===");
  if (FORM_ARG === "5" || FORM_ARG === "both") {
    console.log(`  Form 5 IEs: ${totalF5Inserted} inserted, ${totalF5Skipped} skipped, ${fmt(totalF5Amount)} total`);
  }
  if (FORM_ARG === "9" || FORM_ARG === "both") {
    console.log(`  Form 9 ECs: ${totalF9Inserted} inserted, ${totalF9Skipped} skipped, ${fmt(totalF9Amount)} total`);
  }
  console.log(`  Combined: ${totalF5Inserted + totalF9Inserted} rows inserted`);
  if (DRY_RUN) console.log("  *** DRY RUN — nothing was written ***");
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
