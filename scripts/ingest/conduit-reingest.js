// scripts/ingest/conduit-reingest.js
//
// Punchlist item 13: recover the individual attributions behind the conduit
// earmark memo rows that migration 134 flagged out of every total.
//
// WHAT THIS DOES. For each (recipient committee, conduit, cycle) in the
// database-backed work list `conduit_reingest_targets` (built from the flagged
// memo rows themselves), fetch the recipient's Schedule A receipts where
// contributor_id is the conduit. On earmarked gifts the FEC tags each
// INDIVIDUAL's line with the conduit's committee id, so this query returns the
// real people — verified 2026-07-29: committee C00370122 x conduit C00401224
// returns 59 rows with real names and occupations ('PARTNER', 'LOBBYIST'),
// not the memo marker. Each receipt becomes its own donor entity (the
// corrected contributorKey attributes conduit lines to the person) and a
// donation row carrying conduit_committee_id in metadata. The conduit memo
// lines themselves are rejected by nonContributionReason(), and the
// fec-bulk-classify lessons apply: nothing here deletes the flagged rows —
// retirement happens in a later migration, per committee, only where the
// recovered total reconciles.
//
// SCOPE. ActBlue (C00401224) and Democracy Engine (C00468314) only. WinRed
// has zero memo-flagged rows (its ingest path differed) and deliberately stays
// an aggregate until separately decided.
//
// RESUMABILITY. The work list lives in Postgres, one row per target with a
// `processed` flag and recovered totals for reconciliation. Kill this script
// at any point and rerun; it continues where it stopped. Donation-level
// idempotency comes from donations_fec_sub_id_uniq — every inserted row
// carries its fec_sub_id, so a re-run cannot double-insert.
//
// RATE. FEC allows 1,000 requests/hour. The script paces at one request per
// 3.8 seconds with backoff on 429, so a full first run (roughly 1,600 calls
// for ~111k underlying receipts) takes about two hours of API time. Database
// writes are batched per page (one existing-key lookup, one bulk insert for
// entities; same for donations), or the run would take ten times longer.
//
// USAGE
//   node scripts/ingest/conduit-reingest.js --limit 3     # smoke run
//   node scripts/ingest/conduit-reingest.js --all         # full run
//   node scripts/ingest/conduit-reingest.js --reconcile   # report only
//
// After a full run: select refresh_homepage_stats_cache(); and re-run
// docs/reports/QPQ-ActBlue-Reconciliation.md — coverage should move from 8.9%.

const {
  supabase, sleep, requireEnv,
  upsertEntity,
  classifyContributor, contributorKey, contributorDisplayName,
  conduitCommitteeId, conduitFallsBackToCommittee,
  nonContributionReason,
} = require("./_lib");

const FEC_BASE = "https://api.open.fec.gov/v1";
const FEC_KEY = requireEnv("FEC_API_KEY");

function argVal(flag, dflt) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const LIMIT = process.argv.includes("--all") ? Infinity : Number(argVal("--limit", "3"));
const RECONCILE_ONLY = process.argv.includes("--reconcile");

// One request per 3.8s keeps a long run safely under 1,000/hour.
const PACE_MS = 3800;

async function fecGet(path, params, maxAttempts = 14) {
  const url = new URL(FEC_BASE + path);
  url.searchParams.set("api_key", FEC_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  // The API has shown sustained outage windows (a ~20-minute stretch of 504s
  // on 2026-07-29 killed run two even with 8 retries, and the same query
  // returned 200 in 1.6s once the window passed). Waits grow to a 10-minute
  // cap, 14 attempts, so the run rides out an outage of well over an hour.
  // Callers probing for a poisoned query pass a smaller maxAttempts.
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const wait = Math.min(30000 * (attempt + 1), 600000);
    let res;
    try {
      res = await fetch(url);
    } catch (e) {
      console.log(`    fetch error (${e.message}), retrying in ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    if (res.status === 429) {
      console.log("    429 rate-limited, sleeping 90s");
      await sleep(90000);
      continue;
    }
    if (res.status >= 500) {
      console.log(`    FEC ${res.status}, retrying in ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      const body = (await res.text()).slice(0, 200);
      throw new Error(`FEC ${res.status}: ${body}`);
    }
    return res.json();
  }
  throw new Error(`FEC: still failing after ${maxAttempts} attempts`);
}

/** Keyset-paged Schedule A fetch for one query shape. */
async function fetchPages(baseParams, maxAttempts) {
  const all = [];
  let last_index = null;
  let last_date = null;
  let pages = 0;
  for (;;) {
    await sleep(PACE_MS);
    const params = { ...baseParams, per_page: 100, sort: "-contribution_receipt_date" };
    if (last_index) {
      params.last_index = last_index;
      params.last_contribution_receipt_date = last_date;
    }
    const data = await fecGet("/schedules/schedule_a/", params, maxAttempts);
    const results = data.results || [];
    all.push(...results);
    pages++;
    if (pages % 25 === 0) console.log(`    ...page ${pages}, ${all.length} receipts so far`);
    const li = data.pagination && data.pagination.last_indexes;
    if (!li || !li.last_index || results.length === 0) break;
    last_index = li.last_index;
    last_date = li.last_contribution_receipt_date;
  }
  return all;
}

/**
 * Fetch receipts for one (recipient, conduit, cycle). Some committee/conduit
 * pairs deterministically 504 on the unwindowed query — C00633156 x ActBlue
 * timed out even at per_page=1 while half-year date slices of the SAME data
 * (14 receipts total) answered in under 2s. So probe the full-period query
 * with 3 attempts, and on failure fall back to four half-year windows, which
 * reset both the planner's cost and the pagination depth.
 */
async function fetchReceipts(recipientCmte, conduit, cycle) {
  const base = {
    committee_id: recipientCmte,
    contributor_id: conduit,
    two_year_transaction_period: cycle,
  };
  try {
    return await fetchPages(base, 3);
  } catch (e) {
    console.log(`    full-period query failing (${e.message}); splitting into half-year windows`);
  }
  const y0 = cycle - 1;
  const windows = [
    [`${y0}-01-01`, `${y0}-06-30`],
    [`${y0}-07-01`, `${y0}-12-31`],
    [`${cycle}-01-01`, `${cycle}-06-30`],
    [`${cycle}-07-01`, `${cycle}-12-31`],
  ];
  const all = [];
  for (const [min_date, max_date] of windows) {
    all.push(...await fetchPages({ ...base, min_date, max_date }, 14));
  }
  return all;
}

// PostgREST `in` filter value: quoted, comma-separated.
function inList(values) {
  return `(${values.map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(",")})`;
}

const _recipientCache = new Map();
async function recipientEntityId(cmte) {
  if (_recipientCache.has(cmte)) return _recipientCache.get(cmte);
  const { data, error } = await supabase
    .from("entities")
    .select("id")
    .filter("external_ids->>fec_committee_id", "eq", cmte)
    .limit(1);
  if (error) throw error;
  const id = data && data[0] ? data[0].id : null;
  _recipientCache.set(cmte, id);
  return id;
}

/**
 * Resolve donor entity ids for a page of receipts, batched. Existing entities
 * are matched by internal_key and NOT modified (a re-ingest has no business
 * rewriting rows it did not create, quarantined or otherwise). Missing ones
 * are bulk-inserted; if the bulk insert trips entities_name_type_unique the
 * page falls back to the per-row upsertEntity, which handles collisions.
 */
async function resolveDonors(receipts) {
  const wanted = new Map(); // key -> receipt (first occurrence wins)
  for (const c of receipts) {
    const k = contributorKey(c);
    if (!wanted.has(k)) wanted.set(k, c);
  }
  const keys = [...wanted.keys()];
  const keyToId = new Map();

  for (let i = 0; i < keys.length; i += 80) {
    const chunk = keys.slice(i, i + 80);
    const { data, error } = await supabase
      .from("entities")
      .select("id, external_ids")
      .filter("external_ids->>internal_key", "in", inList(chunk));
    if (error) throw error;
    for (const row of data || []) {
      keyToId.set(row.external_ids.internal_key, row.id);
    }
  }

  const missing = keys.filter((k) => !keyToId.has(k));
  if (missing.length > 0) {
    const rows = missing.map((k) => {
      const c = wanted.get(k);
      const conduitLine = Boolean(conduitCommitteeId(c));
      return {
        name: contributorDisplayName(c),
        type: classifyContributor(c),
        description: c.contributor_employer
          ? `Employer at time of contribution, ${c.contributor_employer}`
          : null,
        external_ids: { internal_key: k },
        metadata: {
          source: "conduit_reingest",
          city: c.contributor_city,
          state: c.contributor_state,
          zip: c.contributor_zip,
          employer: c.contributor_employer,
          occupation: conduitLine ? null : c.contributor_occupation,
        },
      };
    }).filter((r) => r.name);

    const { data: inserted, error: insErr } = await supabase
      .from("entities")
      .insert(rows)
      .select("id, external_ids");
    if (insErr) {
      // Name collision with an existing same-named row under a different key.
      // Slow path: per-row upsert, which resolves collisions correctly.
      console.log(`    bulk entity insert fell back (${String(insErr.message).slice(0, 80)})`);
      for (const k of missing) {
        const c = wanted.get(k);
        const name = contributorDisplayName(c);
        if (!name) continue;
        const id = await upsertEntity({
          name,
          preserveName: conduitFallsBackToCommittee(c),
          type: classifyContributor(c),
          description: c.contributor_employer
            ? `Employer at time of contribution, ${c.contributor_employer}`
            : null,
          internal_key: k,
          metadata: {
            source: "conduit_reingest",
            city: c.contributor_city,
            state: c.contributor_state,
            zip: c.contributor_zip,
            employer: c.contributor_employer,
            occupation: conduitCommitteeId(c) ? null : c.contributor_occupation,
          },
        });
        keyToId.set(k, id);
      }
    } else {
      for (const row of inserted || []) {
        keyToId.set(row.external_ids.internal_key, row.id);
      }
    }
  }
  return keyToId;
}

/** Insert a page of donation rows, batched, deduped by fec_sub_id. */
async function insertDonations(receipts, keyToId, recipientId, conduit, cycle) {
  const bySubId = new Map();
  for (const c of receipts) {
    if (c.sub_id != null) bySubId.set(String(c.sub_id), c);
  }
  const subIds = [...bySubId.keys()];
  const existing = new Set();
  for (let i = 0; i < subIds.length; i += 80) {
    const chunk = subIds.slice(i, i + 80);
    const { data, error } = await supabase
      .from("donations")
      .select("metadata")
      .filter("metadata->>fec_sub_id", "in", inList(chunk));
    if (error) throw error;
    for (const row of data || []) existing.add(row.metadata.fec_sub_id);
  }

  const rows = [];
  for (const [subId, c] of bySubId) {
    if (existing.has(subId)) continue;
    const donorId = keyToId.get(contributorKey(c));
    if (!donorId) continue;
    rows.push({
      donor_id: donorId,
      recipient_id: recipientId,
      amount: c.contribution_receipt_amount,
      date: c.contribution_receipt_date ? c.contribution_receipt_date.slice(0, 10) : null,
      cycle,
      type: c.entity_type === "IND" ? "individual" : "pac",
      source_url:
        c.pdf_url ||
        `https://www.fec.gov/data/receipts/?committee_id=${c.committee_id}&two_year_transaction_period=${cycle}`,
      metadata: {
        source: "conduit_reingest",
        conduit_committee_id: conduit,
        fec_sub_id: subId,
        fec_transaction_id: c.transaction_id,
        fec_image_number: c.image_number,
        fec_entity_type: c.entity_type,
        fec_committee_id: c.committee_id,
      },
    });
  }
  let inserted = 0;
  let total = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const { error } = await supabase.from("donations").insert(chunk);
    if (error) throw error;
    inserted += chunk.length;
    total += chunk.reduce((s, r) => s + (r.amount || 0), 0);
  }
  return { inserted, total, skippedExisting: existing.size };
}

async function reconcileReport() {
  const { data, error } = await supabase
    .from("conduit_reingest_targets")
    .select("conduit, memo_rows, memo_total, recovered_rows, recovered_total, processed")
    .eq("processed", true);
  if (error) throw error;
  const agg = {};
  for (const r of data || []) {
    const a = (agg[r.conduit] ||= { targets: 0, memo: 0, recovered: 0 });
    a.targets += 1;
    a.memo += Number(r.memo_total || 0);
    a.recovered += Number(r.recovered_total || 0);
  }
  for (const [conduit, a] of Object.entries(agg)) {
    const pct = a.memo > 0 ? ((a.recovered / a.memo) * 100).toFixed(1) : "n/a";
    console.log(
      `${conduit}: ${a.targets} targets processed, memo $${(a.memo / 1e6).toFixed(2)}M, ` +
        `recovered $${(a.recovered / 1e6).toFixed(2)}M (${pct}%)`,
    );
  }
}

(async () => {
  if (RECONCILE_ONLY) {
    await reconcileReport();
    return;
  }

  console.log(`conduit re-ingest starting (limit=${LIMIT === Infinity ? "all" : LIMIT})`);
  const { data: targets, error } = await supabase
    .from("conduit_reingest_targets")
    .select("recipient_cmte, conduit, cycle, memo_rows, memo_total")
    .eq("processed", false)
    .order("memo_rows", { ascending: true });
  if (error) throw error;

  let done = 0;
  let consecutiveFailures = 0;
  for (const t of targets || []) {
    if (done >= LIMIT) break;
    const label = `${t.recipient_cmte} x ${t.conduit} cycle ${t.cycle}`;
    const recipientId = await recipientEntityId(t.recipient_cmte);
    if (!recipientId) {
      console.log(`SKIP ${label}: no entity carries this committee id`);
      await supabase.from("conduit_reingest_targets")
        .update({ processed: true, recovered_rows: 0, recovered_total: 0, processed_at: new Date().toISOString() })
        .eq("recipient_cmte", t.recipient_cmte).eq("conduit", t.conduit).eq("cycle", t.cycle);
      done++;
      continue;
    }

    // A target that fails even after fecGet's long backoff is logged and left
    // unprocessed for a later rerun, rather than killing the whole run. Five
    // consecutive failures means the API is down hard — stop burning budget.
    try {
      const receipts = (await fetchReceipts(t.recipient_cmte, t.conduit, t.cycle))
        .filter((c) => !nonContributionReason(c));

      let inserted = 0;
      let total = 0;
      for (let i = 0; i < receipts.length; i += 500) {
        const page = receipts.slice(i, i + 500);
        const keyToId = await resolveDonors(page);
        const r = await insertDonations(page, keyToId, recipientId, t.conduit, t.cycle);
        inserted += r.inserted;
        total += r.total;
      }

      await supabase.from("conduit_reingest_targets")
        .update({ processed: true, recovered_rows: inserted, recovered_total: total, processed_at: new Date().toISOString() })
        .eq("recipient_cmte", t.recipient_cmte).eq("conduit", t.conduit).eq("cycle", t.cycle);

      console.log(
        `OK ${label}: ${receipts.length} receipts, ${inserted} inserted ` +
          `($${(total / 1000).toFixed(1)}K) vs memo $${(Number(t.memo_total) / 1000).toFixed(1)}K`,
      );
      consecutiveFailures = 0;
    } catch (e) {
      consecutiveFailures++;
      console.log(`FAIL ${label}: ${e.message} (left unprocessed for rerun)`);
      if (consecutiveFailures >= 5) {
        throw new Error(`${consecutiveFailures} consecutive target failures — aborting run`);
      }
    }
    done++;
  }

  console.log(`run complete: ${done} targets processed this run`);
  await reconcileReport();
  console.log("NOTE: run `select refresh_homepage_stats_cache();` after the final batch.");
})().catch((e) => {
  console.error("FATAL:", e.message);
  process.exit(1);
});
