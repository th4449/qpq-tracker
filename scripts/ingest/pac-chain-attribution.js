#!/usr/bin/env node

// scripts/ingest/pac-chain-attribution.js
//
// P9-T3. Builds end-to-end money flow attributions from original donors
// through intermediary PACs to terminal candidates or expenditure targets.
//
// Algorithm overview:
//   1. Load all donations for the target cycle into memory
//   2. Build a directed graph with edges classified by FEC transaction type
//   3. Identify terminal edges (PAC -> candidate or candidate committee:
//      24K to a candidate committee, 24A, 24E, IE rows)
//   4. For each terminal edge, walk backward through transfer edges
//      (18G/24G, 24K/18K between non-candidate committees) to find origin
//      donors (15, 15E, 10 ...)
//   5. At each intermediate PAC, apportion the outflow amount proportionally
//      across inflows DATED ON OR BEFORE the outflow (date-ordered
//      apportionment). If no inflows precede the outflow, or dates are
//      missing, fall back to cycle-wide proportional apportionment and flag
//      the row (date_ordered = false, confidence forced to 'low').
//   6. Track a conservative floor for each path: the minimum single-leg
//      dollar amount along the path, i.e. the amount that is provably
//      documented end-to-end in FEC filings (stored in floor_amount).
//      attributed_amount remains a modeled estimate.
//   7. Deduplicate paths in memory and store in pac_attribution table
//
// Edge classification (by fec_transaction_type in donation metadata, with
// fallback inference from donation.type and entity types; see classifyEdge and
// the FEC code list cited above it):
//
//   origin   - 10, 11, 15, 15C, 15E (+ party account receipts 30-32):
//              individual/org contributions entering the committee network
//   transfer - 18G/24G affiliated transfers; 18K/24K/24Z committee
//              contributions whose recipient is NOT a candidate committee
//   terminal - 24K/24Z/18K/15K/15Z to a candidate or candidate committee
//              24A/24E independent expenditures, 24C coordinated party
//              expenditure, 24F/24N communication costs, 24T/24I from a
//              committee to a candidate committee, and IE rows
//   excluded - refunds (17Y/20Y/21Y/22Y/22Z), JFC memo shares (15J etc.),
//              conduit pass-through rows from individuals (24T/24I), and rows
//              flagged is_conduit_memo / self_transfer / unverified_name_match
//              / quarantined / superseded_filing. Excluded rows are not graph
//              edges at all.
//
// Before 2026-10-23 this header (and the code) called 22Y/22Z transfers and
// 11A/11C origin codes; both were wrong (refund codes and Schedule A line
// numbers respectively), and every PAC-to-candidate-committee row without a
// code was classified as a transfer, so direct PAC contributions to campaigns
// never started a chain.
//
// When fec_transaction_type is not yet populated (pre-P9-T1 backfill), the
// script infers the edge class from the donation type and entity types.
//
// Usage:
//   node scripts/ingest/pac-chain-attribution.js                     # cycle 2024
//   node scripts/ingest/pac-chain-attribution.js --cycle 2022        # different cycle
//   node scripts/ingest/pac-chain-attribution.js --max-hops 3        # shorter chains (default 5)
//   node scripts/ingest/pac-chain-attribution.js --min-amount 100    # min stored (aggregated) path, default $100
//   node scripts/ingest/pac-chain-attribution.js --min-share 25      # min share traced per inflow per edge, default $25
//   node scripts/ingest/pac-chain-attribution.js --edge-budget 500   # max origin rows per terminal edge, default 500
//   node scripts/ingest/pac-chain-attribution.js --max-rows 3000000  # abort (write nothing) above this many paths
//   node scripts/ingest/pac-chain-attribution.js --dry-run           # preview without writing
//   node scripts/ingest/pac-chain-attribution.js --rebuild           # drop this cycle's rows first
//
// Attributions are derived from donation amounts, so they go stale whenever
// `donations` changes underneath them. After a dedup or a correction pass, use
// --rebuild: inserting alone leaves the old, inflated paths in place.
//
// Requires SUPABASE_SERVICE_ROLE_KEY in .env.local.

const { supabase, sleep, refreshHomepageStatsCache } = require("./_lib");

// ---------------------------------------------------------------------------
// CLI args
// ---------------------------------------------------------------------------
function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    cycle: 2024,
    maxHops: 5,
    // Bounds on the walk; see the comment above traceBackward().
    minAmount: 100,
    minShare: 25,
    edgeBudget: 500,
    maxRows: 3_000_000,
    batchSize: 500,
    dryRun: false,
    rebuild: false,
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--cycle" && args[i + 1]) opts.cycle = parseInt(args[++i], 10);
    if (args[i] === "--max-hops" && args[i + 1]) opts.maxHops = parseInt(args[++i], 10);
    if (args[i] === "--min-amount" && args[i + 1]) opts.minAmount = parseFloat(args[++i]);
    if (args[i] === "--min-share" && args[i + 1]) opts.minShare = parseFloat(args[++i]);
    if (args[i] === "--edge-budget" && args[i + 1]) opts.edgeBudget = parseInt(args[++i], 10);
    if (args[i] === "--max-rows" && args[i + 1]) opts.maxRows = parseInt(args[++i], 10);
    if (args[i] === "--batch-size" && args[i + 1]) opts.batchSize = parseInt(args[++i], 10);
    if (args[i] === "--dry-run") opts.dryRun = true;
    if (args[i] === "--rebuild") opts.rebuild = true;
  }
  return opts;
}

const fmt = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(n);


// ---------------------------------------------------------------------------
// Edge classification by FEC transaction type code
// ---------------------------------------------------------------------------
// A committee may spend this many times its ingested inflow before we treat
// the apportionment denominator as unusable and refuse to attribute through
// it. See the guard in traceBackward() and migration 122.
const INFLOW_COVERAGE_LIMIT = 10;

// Committees skipped by that guard, reported at the end of a run so the gap
// is visible rather than silent.
const underIngestedPacs = new Set();

// Code sets follow the FEC transaction type code list,
// https://www.fec.gov/campaign-finance-data/transaction-type-code-descriptions/
// (fetched 2026-10-23). Corrections made that day (migration-free; script only):
//   - 22Y/22Z were treated as committee-to-committee TRANSFERS. They are
//     contribution REFUNDS (22Y "Contribution refund to an individual,
//     partnership or limited liability company", 22Z "Contribution refund to
//     candidate or committee"). Refunds move money back out of the chain, so
//     they are now excluded, with the other refund codes.
//   - 11A/11C were listed as origin codes. Those are Form 3X Schedule A LINE
//     numbers, not transaction type codes; no donation row carries them.
//   - 24K is "Contribution made to nonaffiliated committee". A candidate's
//     authorized committee is a nonaffiliated committee, so 24K covers both a
//     PAC's direct contribution to a candidate and a PAC-to-PAC contribution.
//     It is TERMINAL when the recipient is a candidate or a candidate committee
//     (an entity carrying fec_candidate_id) and a TRANSFER otherwise.
//   - 24T rows in `donations` come from the individual-contributions ingest:
//     the donor is the earmarking individual and the recipient is the conduit
//     (WinRed, ActBlue). The intended recipient reports the same money as 15E,
//     so a person-donor 24T/24I row is a conduit pass-through record and is
//     excluded; treating it as terminal made the conduit a "terminal
//     recipient". A 24T/24I from a committee keeps the terminal/transfer rule.
//   - Memo codes ending in J (15J etc., a joint fundraising committee
//     participant's share) restate money the JFC reports as its own receipt and
//     transfers out (18G), so they are excluded to avoid counting it twice.

// Receipts from people, partnerships, LLCs, corporations, unions, tribes:
// money entering the committee network.
//   10  contribution to a super PAC / hybrid PAC non-contribution account
//   11  Native American tribe contribution
//   15  contribution from an individual, partnership or LLC
//   15C contribution from the candidate
//   15E earmarked contribution (received by the intended recipient)
//   30/31/32 (and their E variants) party convention / headquarters / recount
//   account receipts from an individual or earmarked
const ORIGIN_CODES = new Set(["10", "11", "15", "15C", "15E", "30", "30E", "31", "31E", "32", "32E"]);

// Committee-to-committee money that is always a pass-through.
//   18G transfer in from affiliated committee
//   24G transfer out to affiliated committee
const TRANSFER_CODES = new Set(["18G", "24G"]);

// Contributions between registered committees: terminal when the recipient is
// a candidate or candidate committee, a transfer otherwise.
//   24K contribution made to nonaffiliated committee (payer side)
//   24Z in-kind contribution made to registered filer (payer side)
//   24P contribution made to possible federal candidate
//   18K contribution received from registered filer (recipient side)
//   15K contribution received from registered filer on an authorized
//       committee report (recipient side)
//   15Z in-kind contribution received from registered filer (recipient side)
// Payer-side and recipient-side rows describe the same money; when both are
// ingested for one gift the graph double counts it. classifyEdge cannot see
// that; it is reported by the measurement in the 2026-10-23 report.
const COMMITTEE_CONTRIBUTION_CODES = new Set(["24K", "24Z", "24P", "18K", "15K", "15Z"]);

// Spending aimed at a candidate. Always terminal.
//   24A independent expenditure opposing
//   24E independent expenditure advocating
//   24C coordinated party expenditure
//   24F / 24N communication cost for / against candidate (Form 7)
const TERMINAL_CODES = new Set(["24A", "24E", "24C", "24F", "24N"]);

// Earmark pass-through by an intermediary (conduit).
//   24I contributor's check passed on (intermediary out)
//   24T earmarked contribution passed from intermediary's treasury
//   15I / 15T earmarked contribution received by the intermediary
const CONDUIT_CODES = new Set(["24I", "24T", "15I", "15T"]);

// Refunds and returns. Never part of a chain.
//   17Y refund/rebate/return received   20Y nonfederal refund
//   21Y tribe refund                    22Y refund to individual/partnership/LLC
//   22Z refund to candidate or committee
const REFUND_CODES = new Set(["17Y", "20Y", "21Y", "22Y", "22Z"]);

// The donation flags every public aggregate already excludes (see migrations
// 294-297: get_crypto_influence_chains, get_trump_inc_data).
const EXCLUSION_FLAGS = ["is_conduit_memo", "self_transfer", "unverified_name_match", "quarantined"];

function isCommittee(entity) {
  if (!entity) return false;
  const ext = entity.external_ids || {};
  return entity.type === "pac" || !!ext.fec_committee_id;
}

// A candidate (person row) or a candidate's committee (pac row carrying the
// candidate's FEC id, which is how fec ingest marks authorized committees).
function isCandidateRecipient(entity) {
  if (!entity) return false;
  const ext = entity.external_ids || {};
  return entity.type === "person" || !!ext.fec_candidate_id;
}

function exclusionReason(metadata) {
  const md = metadata || {};
  for (const f of EXCLUSION_FLAGS) {
    if (md[f] === true || md[f] === "true") return f;
  }
  if (md.superseded_filing != null) return "superseded_filing";
  return null;
}

/**
 * Classify one donation row as a graph edge.
 *
 * @param {object} p
 * @param {string|null} p.fecTxnType  metadata.fec_transaction_type (about 6% of rows)
 * @param {string|null} p.donationType donations.type
 * @param {{type:string, external_ids?:object}} p.donor
 * @param {{type:string, external_ids?:object}} p.recipient
 * @param {object} [p.metadata]       donations.metadata, for the exclusion flags
 * @returns {"origin"|"transfer"|"terminal"|"excluded"|"unknown"}
 *   "excluded" rows are left out of the graph entirely (they are not inflows
 *   for apportionment either). "unknown" rows stay in the graph and, when
 *   reached by a backward walk, end the path as if they were an origin.
 */
function classifyEdge({ fecTxnType, donationType, donor, recipient, metadata } = {}) {
  if (exclusionReason(metadata)) return "excluded";

  const code = fecTxnType ? String(fecTxnType).trim().toUpperCase() : null;
  if (code) {
    if (REFUND_CODES.has(code)) return "excluded";
    // Memo codes: 10J, 11J, 15J, 18J, 19J, 30J, 31J, 32J ...
    if (/^\d+J$/.test(code)) return "excluded";
    if (ORIGIN_CODES.has(code)) return "origin";
    if (TRANSFER_CODES.has(code)) return "transfer";
    if (TERMINAL_CODES.has(code)) return "terminal";
    if (COMMITTEE_CONTRIBUTION_CODES.has(code)) {
      return isCandidateRecipient(recipient) ? "terminal" : "transfer";
    }
    if (CONDUIT_CODES.has(code)) {
      if (!isCommittee(donor)) return "excluded";
      return isCandidateRecipient(recipient) ? "terminal" : "transfer";
    }
    // Any other code (loans, operating expenditures, 19 EC donations ...)
    // falls through to the inference below.
  }

  // Inference for the ~94% of rows with no fec_transaction_type, using the
  // same rules the codes express.
  if (donationType === "independent_expenditure") return "terminal";

  const donorIsCommittee = isCommittee(donor);
  const donorType = donor && donor.type;
  const recipientType = recipient && recipient.type;

  if (!donorIsCommittee && (donorType === "person" || donorType === "organization")) {
    // Individual / corporate receipts into the committee network (15 / 10).
    if (donationType === "individual") return "origin";
    if (recipientType === "pac") return "origin";
    return "unknown";
  }

  if (donorIsCommittee) {
    // Committee money: to a candidate or candidate committee it is a direct
    // contribution (24K to a candidate committee); to any other committee it
    // passes through (24K / 24G / 18K / 18G).
    if (isCandidateRecipient(recipient)) return "terminal";
    if (recipientType === "pac") return "transfer";
  }

  return "unknown";
}

// The rules before 2026-10-23, kept only so the measurement script and tests
// can show exactly what changed. Not used to build the graph.
function classifyEdgeLegacy(fecTxnType, donationType, donorType, recipientType) {
  const LEGACY_ORIGIN = new Set(["11a", "11c", "11A", "11C", "15", "15e", "15E", "15f", "15F"]);
  const LEGACY_TRANSFER = new Set(["22Y", "22Z", "22y", "22z"]);
  const LEGACY_TERMINAL = new Set(["24K", "24A", "24E", "24T", "24k", "24a", "24e", "24t"]);
  if (fecTxnType) {
    if (LEGACY_ORIGIN.has(fecTxnType)) return "origin";
    if (LEGACY_TRANSFER.has(fecTxnType)) return "transfer";
    if (LEGACY_TERMINAL.has(fecTxnType)) return "terminal";
  }
  if (donationType === "independent_expenditure") return "terminal";
  if (donationType === "individual" && donorType === "person") return "origin";
  if (donationType === "individual" && donorType === "organization") return "origin";
  if (donorType === "pac" && recipientType === "pac") return "transfer";
  if (donorType === "pac" && recipientType === "person") return "terminal";
  if ((donorType === "person" || donorType === "organization") && recipientType === "pac") {
    return "origin";
  }
  return "unknown";
}


// ---------------------------------------------------------------------------
// Data loading — paginate through all donations and entities for the cycle
// ---------------------------------------------------------------------------
async function loadDonations(cycle) {
  // FEC 2-year cycle: odd-year Jan 1 through even-year Dec 31
  const startDate = `${cycle - 1}-01-01`;
  const endDate = `${cycle}-12-31`;

  console.log(`Loading donations for cycle ${cycle} (${startDate} to ${endDate})...`);

  // Keyset pagination on id, not .range(). OFFSET makes Postgres walk every
  // preceding row, so page cost grows with depth and the query eventually
  // exceeds the statement timeout — which is how a 2026-07-27 run silently
  // stopped at 53,000 of 1,088,028 rows and attributed $556,608.
  const all = [];
  let lastId = "00000000-0000-0000-0000-000000000000";
  const pageSize = 5000;

  for (;;) {
    let page = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 4 && !page; attempt++) {
      const { data, error } = await supabase
        .from("donations")
        .select("id, donor_id, recipient_id, amount, date, type, metadata")
        .gte("date", startDate)
        .lte("date", endDate)
        .gt("amount", 0)
        .gt("id", lastId)
        .order("id", { ascending: true })
        .limit(pageSize);

      if (error) {
        lastErr = error;
        await sleep(2000 * (attempt + 1));
      } else {
        page = data;
      }
    }

    // A partial load produces plausible-looking but wrong attribution, so it
    // must stop the run rather than flow through to the writes.
    if (!page) {
      console.error(`  FATAL: donation load failed after ${all.length} rows: ${lastErr && lastErr.message}`);
      console.error(`  Refusing to attribute from a partial dataset.`);
      process.exit(1);
    }

    // Stop only on an empty page. PostgREST caps a response at its max-rows
    // setting, so a short page means "that is all the server will hand over at
    // once", not "that is all the data" — treating it as the end silently
    // truncated the load to 1,000 rows.
    if (page.length === 0) break;
    all.push(...page);
    lastId = page[page.length - 1].id;
    if (all.length % 100000 < page.length) console.log(`  ${all.length} donations loaded...`);
  }

  // Count undated donations so the user knows what is excluded
  const { count: undatedCount } = await supabase
    .from("donations")
    .select("id", { count: "exact", head: true })
    .is("date", null)
    .gt("amount", 0);

  console.log(`  Dated donations loaded: ${all.length}`);
  if (undatedCount > 0) {
    console.log(`  Undated donations excluded: ${undatedCount}`);
  }

  return all;
}

async function loadEntities() {
  console.log("Loading entities...");
  // Keyset pagination, and a hard stop on failure — same reasoning as
  // loadDonations. A short entity map silently drops edges: the same run that
  // truncated the donations also loaded 155,024 of 531,430 entities and
  // reported "Skipped (entity not found): 51,696" as if it were normal.
  const all = [];
  let lastId = "00000000-0000-0000-0000-000000000000";
  const pageSize = 5000;

  for (;;) {
    let page = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 4 && !page; attempt++) {
      const { data, error } = await supabase
        .from("entities")
        .select("id, name, type, external_ids")
        .gt("id", lastId)
        .order("id", { ascending: true })
        .limit(pageSize);

      if (error) {
        lastErr = error;
        await sleep(2000 * (attempt + 1));
      } else {
        page = data;
      }
    }

    if (!page) {
      console.error(`  FATAL: entity load failed after ${all.length} rows: ${lastErr && lastErr.message}`);
      console.error(`  Refusing to attribute against a partial entity map.`);
      process.exit(1);
    }

    if (page.length === 0) break;
    all.push(...page);
    lastId = page[page.length - 1].id;
    if (all.length % 100000 < page.length) console.log(`  ${all.length} entities loaded...`);
  }

  const entityMap = new Map();
  for (const e of all) {
    entityMap.set(e.id, e);
  }
  console.log(`  Entities loaded: ${entityMap.size}`);
  return entityMap;
}


// ---------------------------------------------------------------------------
// Graph construction — build adjacency lists from donation edges
// ---------------------------------------------------------------------------
function buildGraph(donations, entityMap) {
  console.log("\nBuilding directed graph...");

  const nodes = new Map();

  function getNode(id) {
    if (!nodes.has(id)) {
      nodes.set(id, {
        id,
        inflows: [],
        outflows: [],
        totalInflow: 0,
        totalOutflow: 0,
      });
    }
    return nodes.get(id);
  }

  const counts = { origin: 0, transfer: 0, terminal: 0, unknown: 0 };
  let skippedNoEntity = 0;
  let excludedCount = 0;

  for (const d of donations) {
    const donor = entityMap.get(d.donor_id);
    const recipient = entityMap.get(d.recipient_id);

    if (!donor || !recipient) {
      skippedNoEntity++;
      continue;
    }

    const fecTxnType = (d.metadata && d.metadata.fec_transaction_type) || null;
    const edgeClass = classifyEdge({
      fecTxnType, donationType: d.type, donor, recipient, metadata: d.metadata,
    });
    if (edgeClass === "excluded") {
      excludedCount++;
      continue;
    }

    const edge = {
      from: d.donor_id,
      to: d.recipient_id,
      amount: Number(d.amount),
      edgeClass,
      fecTxnType,
      donationType: d.type,
      donationId: d.id,
      date: d.date,
      supportOppose: (d.metadata && d.metadata.support_oppose) || null,
    };

    const fromNode = getNode(d.donor_id);
    const toNode = getNode(d.recipient_id);

    fromNode.outflows.push(edge);
    fromNode.totalOutflow += edge.amount;
    toNode.inflows.push(edge);
    toNode.totalInflow += edge.amount;

    counts[edgeClass] = (counts[edgeClass] || 0) + 1;
  }

  console.log(`  Nodes: ${nodes.size}`);
  console.log(`  Edges by class:`);
  console.log(`    origin   (donor->PAC):      ${counts.origin}`);
  console.log(`    transfer (PAC->PAC):         ${counts.transfer}`);
  console.log(`    terminal (PAC->candidate):   ${counts.terminal}`);
  console.log(`    unknown:                     ${counts.unknown}`);
  console.log(`  Excluded (refunds, memos, conduit pass-through, flagged rows): ${excludedCount}`);
  if (skippedNoEntity > 0) {
    console.log(`  Skipped (entity not found): ${skippedNoEntity}`);
  }

  return nodes;
}


// ---------------------------------------------------------------------------
// Utility: check whether an entity has an FEC ID for confidence scoring
// ---------------------------------------------------------------------------
function hasFecId(entityMap, entityId) {
  const e = entityMap.get(entityId);
  if (!e) return false;
  const ext = e.external_ids || {};
  return !!(ext.fec_committee_id || ext.fec_candidate_id);
}

function computeConfidence(originId, terminalId, hopCount, entityMap) {
  if (hopCount >= 4) return "low";
  const originHasFec = hasFecId(entityMap, originId);
  const terminalHasFec = hasFecId(entityMap, terminalId);
  if (originHasFec && terminalHasFec) return "high";
  return "medium";
}


// ---------------------------------------------------------------------------
// Backward traversal with date-ordered proportional apportionment
//
// Starting from each terminal edge (PAC -> candidate), walk backward
// through the graph. At each intermediate PAC, split the dollar amount
// proportionally across the inflows that could actually have funded the
// outflow: inflows dated on or before the outflow date (money cannot be
// spent before it arrives).
//
// Fallback: when the outflow date is missing, or no dated inflows precede
// the outflow, apportion across ALL same-cycle inflows — the emitted rows
// carry date_ordered = false and confidence 'low' so readers know date
// ordering could not be enforced for that path.
//
// Floor tracking: minLegSoFar carries the minimum single-leg dollar amount
// seen along the path so far. floor_amount is the smallest single
// documented leg, not an end-to-end documented amount; attributed_amount is
// a modeled estimate.
//
// Why the walk is bounded (2026-10-23). Splitting every outflow across every
// inflow gives (inflows x outflows) rows per committee: a super PAC with
// 50,000 itemized donors and 400 expenditures emits 20 million. The first
// rebuild after the classifier fix hit a 2,000,000-row cap at terminal edge
// 2,098 of 146,189 and stopped silently (migration 303). The walk is now
// bounded three ways, and every dollar not stored as a path is accounted
// for in pac_attribution_coverage instead of disappearing:
//   1. --min-share (default $25): an inflow whose share of THIS outflow is
//      below the minimum is not traced individually. Its dollars are pooled
//      at that committee (small_origin_amount / small_origin_lines).
//   2. --edge-budget (default 500): at most this many origin rows per
//      terminal edge; the smallest rows beyond it are tallied
//      (budget_trimmed_amount).
//   3. Rows are aggregated across terminal edges by (origin, terminal, path,
//      support/oppose), then --min-amount (default $100) drops aggregated
//      paths below the minimum (below_min_amount).
// A conservation check then requires: stored + every remainder = the sum of
// terminal edges, within rounding, or the run aborts before writing.
// --max-rows (default 3,000,000) aborts loudly instead of truncating.
//
// Cycle detection: the visitedInPath set tracks entity IDs already in the
// current path to prevent infinite loops from circular transfers.
// ---------------------------------------------------------------------------

// Index each node's inflows once: by amount (descending) for the share
// cutoff, and dated inflows by date with prefix sums for the eligible total.
// The previous code re-filtered every inflow on every call.
function indexNodes(nodes) {
  for (const [, node] of nodes) {
    node.inflowsByAmount = node.inflows.slice().sort((a, b) => b.amount - a.amount);
    const dated = node.inflows
      .filter((e) => e.date)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    node.datedDates = dated.map((e) => e.date);
    node.datedPrefix = new Float64Array(dated.length + 1);
    for (let i = 0; i < dated.length; i++) {
      node.datedPrefix[i + 1] = node.datedPrefix[i] + dated[i].amount;
    }
  }
}

// Total and count of a node's inflows dated on or before `date` (ISO
// YYYY-MM-DD strings compare correctly as strings).
function datedInflowsThrough(node, date) {
  let lo = 0;
  let hi = node.datedDates.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (node.datedDates[mid] <= date) lo = mid + 1;
    else hi = mid;
  }
  return { total: node.datedPrefix[lo], count: lo };
}

const CONFIDENCE_RANK = { low: 0, medium: 1, high: 2 };
function lowerConfidence(a, b) {
  return CONFIDENCE_RANK[a] <= CONFIDENCE_RANK[b] ? a : b;
}

function emptyTally() {
  return { small_origin_amount: 0, small_origin_lines: 0, budget_trimmed_amount: 0,
    below_min_amount: 0, under_ingested_amount: 0, no_inflow_amount: 0 };
}

// Per-terminal-edge remainder, keyed by the committee where it arose.
function addRemainder(edgeTally, atEntityId, field, amount, lines = 0) {
  if (!(amount > 0)) return;
  let t = edgeTally.get(atEntityId);
  if (!t) { t = emptyTally(); edgeTally.set(atEntityId, t); }
  t[field] += amount;
  if (lines) t.small_origin_lines += lines;
}

function traceBackward(
  entityId, amountToDistribute, outflowDate, minLegSoFar, dateOrderedSoFar,
  pathSoFar, hopCount, visitedInPath, termEdge, ctx
) {
  const node = ctx.nodes.get(entityId);
  if (!node || node.totalInflow <= 0) {
    addRemainder(ctx.edgeTally, entityId, "no_inflow_amount", amountToDistribute);
    return;
  }

  // Inflow-coverage guard (migration 122). Apportionment divides by this
  // node's total inflow, so an origin's attribution across all terminal
  // edges works out to their_gift x (totalOutflow / totalInflow). When the
  // committee's inflows are largely absent from `donations` that multiple
  // is enormous and the result is fiction: union PACs and party committees
  // are funded by payroll deduction and unitemized small-dollar giving,
  // which the FEC individual-contributions endpoint never itemizes, so the
  // Letter Carrier Political Fund shows $300 in against $2.87M out. A $208
  // donor to such a committee came out as having steered $999,332.
  // Beyond this ratio the denominator is unusable, so refuse to attribute
  // through the node rather than guess; the dollars are recorded as
  // under_ingested_amount.
  if (node.totalOutflow > node.totalInflow * INFLOW_COVERAGE_LIMIT) {
    underIngestedPacs.add(entityId);
    addRemainder(ctx.edgeTally, entityId, "under_ingested_amount", amountToDistribute);
    return;
  }

  if (!hasFecId(ctx.entityMap, entityId)) {
    ctx.unresolvedPacs.add(entityId);
  }

  // Cross-cycle: outflows exceed inflows by more than 10%, so some money
  // likely came from a previous cycle's cash on hand.
  const isCrossCycle = node.totalOutflow > node.totalInflow * 1.1;

  let eligibleTotal = 0;
  let eligibleCount = 0;
  let dateOrderedHere = false;
  if (outflowDate) {
    const through = datedInflowsThrough(node, outflowDate);
    if (through.count > 0 && through.total > 0) {
      eligibleTotal = through.total;
      eligibleCount = through.count;
      dateOrderedHere = true;
    }
  }
  if (!dateOrderedHere) {
    eligibleTotal = node.totalInflow;
    eligibleCount = node.inflows.length;
  }

  // Date ordering holds for the whole path only if it held at every hop
  const dateOrdered = dateOrderedSoFar && dateOrderedHere;

  // An inflow's share is amountToDistribute * inflow.amount / eligibleTotal,
  // so a share >= minShare needs inflow.amount >= cutoff. inflowsByAmount is
  // descending, so the loop stops at the first inflow below the cutoff.
  const cutoff = (ctx.minShare * eligibleTotal) / amountToDistribute;
  let tracedInflowTotal = 0;
  let tracedCount = 0;

  for (const inflow of node.inflowsByAmount) {
    if (inflow.amount < cutoff) break;
    if (dateOrderedHere && (!inflow.date || inflow.date > outflowDate)) continue;

    tracedInflowTotal += inflow.amount;
    tracedCount++;
    const attributedAmount = (amountToDistribute * inflow.amount) / eligibleTotal;
    const minLeg = Math.min(minLegSoFar, inflow.amount);

    if (
      inflow.edgeClass === "transfer" &&
      hopCount + 1 < ctx.maxHops &&
      !visitedInPath.has(inflow.from)
    ) {
      const newVisited = new Set(visitedInPath);
      newVisited.add(inflow.from);
      traceBackward(
        inflow.from, attributedAmount, inflow.date, minLeg, dateOrdered,
        [entityId, ...pathSoFar], hopCount + 1, newVisited, termEdge, ctx
      );
    } else {
      // Origin edge, unknown edge, revisit, or hop cap: emit a row. The donor
      // on this inflow is the attributed origin.
      const terminalId = pathSoFar[pathSoFar.length - 1];
      let confidence = inflow.edgeClass === "transfer"
        ? "low"
        : computeConfidence(inflow.from, terminalId, hopCount, ctx.entityMap);
      if (!dateOrdered) confidence = "low";
      const so = termEdge.supportOppose;
      ctx.collector.push({
        origin_entity_id: inflow.from,
        terminal_entity_id: terminalId,
        attributed_amount: attributedAmount,
        floor_amount: minLeg,
        date_ordered: dateOrdered,
        path: [inflow.from, entityId, ...pathSoFar],
        hop_count: hopCount + 1,
        cycle: ctx.cycle,
        cross_cycle: isCrossCycle,
        confidence,
        terminal_transaction_type: termEdge.fecTxnType || termEdge.donationType || null,
        support_oppose: so === "S" || so === "O" ? so : null,
      });
    }
  }

  // Everything below the cutoff is pooled here rather than traced.
  const pooled = (amountToDistribute * (eligibleTotal - tracedInflowTotal)) / eligibleTotal;
  addRemainder(ctx.edgeTally, entityId, "small_origin_amount", pooled, eligibleCount - tracedCount);
}

function attributionKey(row) {
  return `${row.origin_entity_id}|${row.terminal_entity_id}|${row.path.join(">")}|${row.support_oppose || ""}`;
}

// Sum a row into the aggregate for its (origin, terminal, path, support/
// oppose). floor_amount stays the smallest single leg seen; date ordering
// and confidence take the weakest value; cross-cycle the strongest.
function mergeAttribution(aggregate, row) {
  const key = attributionKey(row);
  const cur = aggregate.get(key);
  if (!cur) {
    aggregate.set(key, { ...row });
    return;
  }
  cur.attributed_amount += row.attributed_amount;
  cur.floor_amount = Math.min(cur.floor_amount, row.floor_amount);
  cur.date_ordered = cur.date_ordered && row.date_ordered;
  cur.cross_cycle = cur.cross_cycle || row.cross_cycle;
  cur.confidence = lowerConfidence(cur.confidence, row.confidence);
  if (cur.terminal_transaction_type !== row.terminal_transaction_type) {
    cur.terminal_transaction_type = "multiple";
  }
}

// ---------------------------------------------------------------------------
// Chain tracing entry point — find all terminal edges, trace each backward
// ---------------------------------------------------------------------------
function traceAllChains(nodes, entityMap, opts) {
  const { maxHops, minAmount, minShare, edgeBudget, maxRows, cycle } = opts;
  const unresolvedPacs = new Set();
  const aggregate = new Map();
  // coverage key: terminal|atEntity
  const coverage = new Map();
  let terminalTotal = 0;

  const terminalEdges = [];
  for (const [, node] of nodes) {
    for (const edge of node.outflows) {
      if (edge.edgeClass === "terminal") terminalEdges.push(edge);
    }
  }

  console.log(`\nTracing ${terminalEdges.length} terminal edges backward...`);
  console.log(`  min share per inflow ${fmt(minShare)}, edge budget ${edgeBudget} rows, min stored path ${fmt(minAmount)}`);

  let selfFundedCount = 0;
  const started = Date.now();

  for (let i = 0; i < terminalEdges.length; i++) {
    if ((i + 1) % 10000 === 0) {
      const secs = Math.round((Date.now() - started) / 1000);
      console.log(`  Progress: ${i + 1}/${terminalEdges.length} terminal edges, ${aggregate.size} aggregated paths, ${secs}s`);
    }

    const termEdge = terminalEdges[i];
    const pacEntityId = termEdge.from;
    const terminalEntityId = termEdge.to;
    const pacNode = nodes.get(pacEntityId);
    if (!pacNode) continue;
    terminalTotal += termEdge.amount;

    const ctx = {
      nodes, entityMap, unresolvedPacs, cycle, maxHops, minShare,
      collector: [], edgeTally: new Map(),
    };

    if (pacNode.totalInflow <= 0) {
      // No inflows this cycle: the committee itself is the origin
      // (self-funded or inflows not yet ingested).
      const so = termEdge.supportOppose;
      ctx.collector.push({
        origin_entity_id: pacEntityId,
        terminal_entity_id: terminalEntityId,
        attributed_amount: termEdge.amount,
        floor_amount: termEdge.amount,
        date_ordered: true,
        path: [pacEntityId, terminalEntityId],
        hop_count: 0,
        cycle,
        cross_cycle: false,
        confidence: hasFecId(entityMap, pacEntityId) && hasFecId(entityMap, terminalEntityId)
          ? "high" : "medium",
        terminal_transaction_type: termEdge.fecTxnType || termEdge.donationType || null,
        support_oppose: so === "S" || so === "O" ? so : null,
      });
      selfFundedCount++;
    } else {
      traceBackward(
        pacEntityId, termEdge.amount, termEdge.date, termEdge.amount, true,
        [terminalEntityId], 0, new Set([pacEntityId, terminalEntityId]), termEdge, ctx
      );
    }

    // Per-edge budget: keep the largest rows, tally the rest at the spender.
    let rows = ctx.collector;
    if (rows.length > edgeBudget) {
      rows.sort((a, b) => b.attributed_amount - a.attributed_amount);
      const trimmed = rows.slice(edgeBudget).reduce((s, r) => s + r.attributed_amount, 0);
      addRemainder(ctx.edgeTally, pacEntityId, "budget_trimmed_amount", trimmed);
      rows = rows.slice(0, edgeBudget);
    }
    for (const r of rows) mergeAttribution(aggregate, r);

    for (const [atId, t] of ctx.edgeTally) {
      const key = `${terminalEntityId}|${atId}`;
      let c = coverage.get(key);
      if (!c) {
        c = { cycle, terminal_entity_id: terminalEntityId, at_entity_id: atId, ...emptyTally() };
        coverage.set(key, c);
      }
      for (const f of Object.keys(t)) c[f] += t[f];
    }

    if (aggregate.size > maxRows) {
      throw new Error(
        `aggregated paths exceeded --max-rows ${maxRows} at terminal edge ${i + 1} of ` +
        `${terminalEdges.length}; nothing was written. Raise --min-share or lower --edge-budget.`
      );
    }
  }

  // Minimum stored path, after aggregation. Dropped paths are tallied at the
  // committee their money entered (path[1]).
  const attributions = [];
  for (const row of aggregate.values()) {
    if (row.attributed_amount < minAmount) {
      const atId = row.hop_count === 0 ? row.origin_entity_id : row.path[1];
      const key = `${row.terminal_entity_id}|${atId}`;
      let c = coverage.get(key);
      if (!c) {
        c = { cycle, terminal_entity_id: row.terminal_entity_id, at_entity_id: atId, ...emptyTally() };
        coverage.set(key, c);
      }
      c.below_min_amount += row.attributed_amount;
      continue;
    }
    row.attributed_amount = Math.round(row.attributed_amount * 100) / 100;
    row.floor_amount = Math.round(row.floor_amount * 100) / 100;
    attributions.push(row);
  }

  const coverageRows = [];
  const remainderTotals = emptyTally();
  for (const c of coverage.values()) {
    for (const f of Object.keys(remainderTotals)) {
      remainderTotals[f] += c[f];
      c[f] = f === "small_origin_lines" ? c[f] : Math.round(c[f] * 100) / 100;
    }
    coverageRows.push(c);
  }

  const storedTotal = attributions.reduce((s, a) => s + a.attributed_amount, 0);
  const accounted = storedTotal + remainderTotals.small_origin_amount +
    remainderTotals.budget_trimmed_amount + remainderTotals.below_min_amount +
    remainderTotals.under_ingested_amount + remainderTotals.no_inflow_amount;

  console.log(`\n  Terminal edges processed: ${terminalEdges.length} in ${Math.round((Date.now() - started) / 1000)}s`);
  console.log(`  Self-funded (no inflows): ${selfFundedCount}`);
  console.log(`  Aggregated paths: ${aggregate.size}; stored after min-amount: ${attributions.length}`);
  console.log(`\n  Conservation (every terminal dollar accounted for):`);
  console.log(`    Terminal edges total:              ${fmt(terminalTotal)}`);
  console.log(`    Stored as paths:                   ${fmt(storedTotal)}`);
  console.log(`    Pooled small origins (< min share): ${fmt(remainderTotals.small_origin_amount)} over ${remainderTotals.small_origin_lines} inflow lines`);
  console.log(`    Trimmed by edge budget:            ${fmt(remainderTotals.budget_trimmed_amount)}`);
  console.log(`    Paths below min amount:            ${fmt(remainderTotals.below_min_amount)}`);
  console.log(`    Through under-ingested committees: ${fmt(remainderTotals.under_ingested_amount)}`);
  console.log(`    Reaching committees with no inflow: ${fmt(remainderTotals.no_inflow_amount)}`);
  console.log(`    Accounted:                         ${fmt(accounted)}`);

  const gap = Math.abs(accounted - terminalTotal);
  if (terminalTotal > 0 && gap / terminalTotal > 0.001) {
    throw new Error(
      `conservation check failed: accounted ${fmt(accounted)} vs terminal ${fmt(terminalTotal)} ` +
      `(gap ${fmt(gap)}); nothing was written.`
    );
  }
  console.log(`    PASS (gap ${fmt(gap)})`);

  if (unresolvedPacs.size > 0) {
    console.log(`\n  PACs without FEC ID in chains: ${unresolvedPacs.size}`);
    for (const id of [...unresolvedPacs].slice(0, 15)) {
      const e = entityMap.get(id);
      console.log(`    ${e ? e.name : id}`);
    }
    if (unresolvedPacs.size > 15) console.log(`    ... and ${unresolvedPacs.size - 15} more`);
  }

  // Report the coverage guard's effect. Silence here would look identical to
  // "every committee was traceable", which is what made this bug survive its
  // first rebuild.
  if (underIngestedPacs.size > 0) {
    console.log(
      `\n  Committees skipped — spent >${INFLOW_COVERAGE_LIMIT}x their ingested` +
      ` inflow, so their money cannot be traced to origins: ${underIngestedPacs.size}`
    );
    for (const id of [...underIngestedPacs].slice(0, 15)) {
      const e = entityMap.get(id);
      const node = nodes.get(id);
      const ratio = node && node.totalInflow > 0
        ? (node.totalOutflow / node.totalInflow).toFixed(0)
        : "inf";
      console.log(`    ${e ? e.name : id} (${ratio}x)`);
    }
    if (underIngestedPacs.size > 15) console.log(`    ... and ${underIngestedPacs.size - 15} more`);
    console.log(
      `  Fix by ingesting committee-level receipts for these PACs, not by` +
      ` raising INFLOW_COVERAGE_LIMIT.`
    );
  }

  return { attributions, coverageRows, terminalTotal, remainderTotals };
}


// ---------------------------------------------------------------------------
// In-memory dedup — remove rows with identical dedup keys before inserting
// ---------------------------------------------------------------------------
function dedup(attributions) {
  console.log("\nDeduplicating attribution rows...");
  const seen = new Set();
  const unique = [];

  for (const a of attributions) {
    // Same dedup key as the database unique index
    const key = `${a.origin_entity_id}|${a.terminal_entity_id}|${a.attributed_amount}|${a.cycle}|${a.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(a);
  }

  const removed = attributions.length - unique.length;
  if (removed > 0) {
    console.log(`  Removed ${removed} duplicate paths`);
  } else {
    console.log(`  No duplicates found`);
  }
  console.log(`  Unique attribution rows: ${unique.length}`);
  return unique;
}


// ---------------------------------------------------------------------------
// Double-counting validation — check that no origin-terminal pair has
// duplicate paths (same path JSON with same attributed amount)
// ---------------------------------------------------------------------------
function validateNoDoubleCounting(attributions) {
  console.log("\nValidating no double-counting...");

  const pathSet = new Set();
  let duplicates = 0;

  for (const a of attributions) {
    const key = `${a.origin_entity_id}|${a.terminal_entity_id}|${a.path}|${a.attributed_amount}`;
    if (pathSet.has(key)) {
      duplicates++;
    }
    pathSet.add(key);
  }

  if (duplicates > 0) {
    console.log(`  WARNING: ${duplicates} duplicate paths detected after dedup`);
  } else {
    console.log(`  PASS: No duplicate paths`);
  }

  return duplicates;
}


// ---------------------------------------------------------------------------
// Batch insert attribution rows into pac_attribution table
// ---------------------------------------------------------------------------
async function storeAttributions(attributions, opts) {
  const { batchSize, dryRun, rebuild, cycle } = opts;

  if (rebuild && !dryRun) {
    // pac_attribution rows are a modelled walk over donation amounts. If the
    // donations changed (migration 117's dedup, an entity merge, a correction)
    // the old rows still carry the old dollars, and inserting on top of them
    // only adds. Clear this cycle before rebuilding it.
    const { error: delErr, count } = await supabase
      .from("pac_attribution")
      .delete({ count: "exact" })
      .eq("cycle", cycle);
    if (delErr) {
      console.error(`  ERROR clearing pac_attribution for cycle ${cycle}: ${delErr.message}`);
      process.exit(1);
    }
    console.log(`  --rebuild: cleared ${count ?? 0} existing attribution rows for cycle ${cycle}`);
  }

  if (dryRun) {
    console.log(`\n[DRY RUN] Would insert ${attributions.length} attribution rows`);
    const sample = attributions.slice(0, 10);
    for (const a of sample) {
      console.log(`  ${fmt(a.attributed_amount)} (floor ${fmt(a.floor_amount)}) | ${a.hop_count} hops | ${a.confidence} | date-ordered=${a.date_ordered} | ${a.terminal_transaction_type || "?"}`);
    }
    if (attributions.length > 10) {
      console.log(`  ... and ${attributions.length - 10} more`);
    }
    return { inserted: 0, duplicates: 0, errors: 0 };
  }

  console.log(`\nInserting ${attributions.length} attribution rows (batch size ${batchSize})...`);

  let inserted = 0;
  let duplicates = 0;
  let errors = 0;

  for (let i = 0; i < attributions.length; i += batchSize) {
    const batch = attributions.slice(i, i + batchSize);

    const { error } = await supabase
      .from("pac_attribution")
      .insert(batch);

    if (error) {
      if (/duplicate|unique/i.test(error.message)) {
        // Batch contained duplicates — fall back to row-by-row
        for (const row of batch) {
          const { error: rowErr } = await supabase
            .from("pac_attribution")
            .insert(row);

          if (rowErr) {
            if (/duplicate|unique/i.test(rowErr.message)) {
              duplicates++;
            } else {
              errors++;
              if (errors <= 5) {
                console.error(`  Row insert error: ${rowErr.message.slice(0, 120)}`);
              }
            }
          } else {
            inserted++;
          }
        }
      } else {
        errors += batch.length;
        console.error(`  Batch insert error: ${error.message.slice(0, 200)}`);
      }
    } else {
      inserted += batch.length;
    }

    // Progress updates every ~5000 rows
    const processed = Math.min(i + batchSize, attributions.length);
    if (processed % 5000 < batchSize || processed === attributions.length) {
      console.log(`  ${processed}/${attributions.length} processed (inserted=${inserted}, dupes=${duplicates}, errors=${errors})`);
    }

    // Small delay between batches to avoid overwhelming the database
    if (i + batchSize < attributions.length) {
      await sleep(50);
    }
  }

  return { inserted, duplicates, errors };
}


// ---------------------------------------------------------------------------
// Coverage rows: the dollars that reached each terminal through each
// committee but were not stored as individual paths (migration 304).
// ---------------------------------------------------------------------------
async function storeCoverage(coverageRows, opts) {
  const { batchSize, dryRun, rebuild, cycle } = opts;
  if (dryRun) {
    console.log(`\n[DRY RUN] Would insert ${coverageRows.length} coverage rows`);
    return;
  }
  if (rebuild) {
    const { error } = await supabase.from("pac_attribution_coverage").delete().eq("cycle", cycle);
    if (error) {
      console.error(`  ERROR clearing pac_attribution_coverage for cycle ${cycle}: ${error.message}`);
      process.exit(1);
    }
  }
  let errors = 0;
  for (let i = 0; i < coverageRows.length; i += batchSize) {
    const { error } = await supabase.from("pac_attribution_coverage").insert(coverageRows.slice(i, i + batchSize));
    if (error) {
      errors++;
      console.error(`  Coverage insert error: ${error.message.slice(0, 200)}`);
    }
  }
  console.log(`  Coverage rows inserted: ${coverageRows.length} (batch errors: ${errors})`);
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const opts = parseArgs();

  console.log("=== PAC Chain Attribution (P9-T3) ===");
  console.log(`  Cycle: ${opts.cycle}`);
  console.log(`  Max hops: ${opts.maxHops}`);
  console.log(`  Min stored path: ${fmt(opts.minAmount)}; min share per inflow: ${fmt(opts.minShare)}; edge budget: ${opts.edgeBudget}; max rows: ${opts.maxRows}`);
  console.log(`  Batch size: ${opts.batchSize}`);
  console.log(`  Dry run: ${opts.dryRun}`);
  console.log();

  // Step 1 — load data
  const donations = await loadDonations(opts.cycle);
  const entityMap = await loadEntities();

  if (donations.length === 0) {
    console.log("\nNo donations found for this cycle. Check that:");
    console.log("  - The ingestion pipeline has run for this cycle");
    console.log("  - Donations have date values within the cycle range");
    return;
  }

  // Step 2 — build directed graph
  const nodes = buildGraph(donations, entityMap);
  indexNodes(nodes);

  // Step 3 — trace chains backward from terminal edges. Throws (and writes
  // nothing) if the row ceiling or the conservation check fails.
  const { attributions: rawAttributions, coverageRows } = traceAllChains(nodes, entityMap, opts);

  if (rawAttributions.length === 0) {
    console.log("\nNo attributions generated. Possible causes:");
    console.log("  - No terminal edges found (24K to candidate committees, 24A/24E, IE rows)");
    console.log("  - Terminal edges exist but source PACs have no inflows");
    console.log("  - fec_transaction_type not yet populated (run backfill first)");
    console.log("  - Inference could not classify any edges as terminal");
    console.log("\nTip: re-run ingestion scripts to populate fec_transaction_type,");
    console.log("then re-run this script.");
    return;
  }

  // Step 4 — dedup in memory
  const attributions = dedup(rawAttributions);

  // Step 5 — validate no double-counting
  validateNoDoubleCounting(attributions);

  // Step 6 — summary statistics
  const totalAttributed = attributions.reduce((s, a) => s + a.attributed_amount, 0);
  const uniqueOrigins = new Set(attributions.map(a => a.origin_entity_id)).size;
  const uniqueTerminals = new Set(attributions.map(a => a.terminal_entity_id)).size;

  const hopDist = {};
  const confDist = {};
  let crossCycleCount = 0;
  let notDateOrderedCount = 0;
  for (const a of attributions) {
    hopDist[a.hop_count] = (hopDist[a.hop_count] || 0) + 1;
    confDist[a.confidence] = (confDist[a.confidence] || 0) + 1;
    if (a.cross_cycle) crossCycleCount++;
    if (a.date_ordered === false) notDateOrderedCount++;
  }

  console.log("\n=== Attribution Summary ===");
  console.log(`  Total attributed: ${fmt(totalAttributed)}`);
  console.log(`  Unique origins (donors): ${uniqueOrigins}`);
  console.log(`  Unique terminals (candidates/targets): ${uniqueTerminals}`);
  console.log(`  Attribution rows: ${attributions.length}`);
  console.log(`  Cross-cycle paths: ${crossCycleCount}`);
  console.log(`  Paths where date ordering could not be enforced: ${notDateOrderedCount}`);
  console.log(`  Hop distribution:`);
  for (const h of Object.keys(hopDist).sort((a, b) => Number(a) - Number(b))) {
    console.log(`    ${h} hops: ${hopDist[h]} paths`);
  }
  console.log(`  Confidence distribution:`);
  for (const c of ["high", "medium", "low"]) {
    if (confDist[c]) console.log(`    ${c}: ${confDist[c]}`);
  }

  // Step 7 — store in database
  const { inserted, duplicates, errors } = await storeAttributions(attributions, opts);
  await storeCoverage(coverageRows, opts);

  console.log("\n=== Storage Results ===");
  console.log(`  Inserted: ${inserted}`);
  console.log(`  Duplicates skipped: ${duplicates}`);
  console.log(`  Errors: ${errors}`);

  // Refresh homepage stats cache
  if (!opts.dryRun && inserted > 0) {
    console.log("\nRefreshing homepage stats cache...");
    try {
      await refreshHomepageStatsCache();
    } catch (e) {
      console.warn(`  Cache refresh failed: ${e.message}`);
    }
  }

  console.log("\nDone.");
}

module.exports = {
  buildGraph,
  indexNodes,
  datedInflowsThrough,
  mergeAttribution,
  traceAllChains,
  INFLOW_COVERAGE_LIMIT,
  classifyEdge,
  classifyEdgeLegacy,
  isCommittee,
  isCandidateRecipient,
  exclusionReason,
  ORIGIN_CODES,
  TRANSFER_CODES,
  COMMITTEE_CONTRIBUTION_CODES,
  TERMINAL_CODES,
  CONDUIT_CODES,
  REFUND_CODES,
};

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}
