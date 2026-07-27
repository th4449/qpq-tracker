#!/usr/bin/env node
//
// Find donation rows that are not actually contributions.
//
// Two classes, both created by the ingest bug fixed in migration 115 and
// guarded against by nonContributionReason() in scripts/ingest/_lib.js:
//
//   * RESTATEMENT MEMOS — rows whose own text says they re-report money
//     itemised elsewhere ("CONTRIBUTION PREVIOUSLY DISCLOSED"). Note this
//     is NOT every memo_code='X' row: that flag also marks attribution
//     memos, the only line naming the person behind partnership money, and
//     dropping those destroys real donor attribution. See _lib.js.
//   * ASSET LIQUIDATIONS — when a committee is given crypto or stock it
//     files the gift AND a second row for converting the asset to cash,
//     naming the EXCHANGE OR BROKER as the contributor
//     ("15,500,000 USDC SOLD VIA COINBASE - PURCHASER UNKNOWN").
//     That row is the same money again, credited to a company that gave
//     nothing. It is what made "Coinbase Commerce (Exchange)" look like a
//     $40.5M donor and made Trump 47 Committee — which cannot legally take
//     corporate money at all (52 U.S.C. 30118) — show corporate gifts.
//
// Existing rows predate the audit metadata, so their FEC line number and memo
// code are not in the database. This script re-fetches the receipts from
// OpenFEC and matches them back on an exact sub_id, falling back to
// (image_number, transaction_id) for hand-seeded rows that have no sub_id.
// It only examines donors whose name is plausibly an exchange, broker or
// payment processor, which is where the whole class lives.
//
// Usage:
//   node scripts/audit/non-contribution-receipts-audit.js [--limit N] [--sql out.sql]
//
// Requires FEC_API_KEY and SUPABASE_SERVICE_ROLE_KEY in .env.local.
// Read-only against the database. With --sql it writes a DELETE migration
// body for the rows FEC confirms are not contributions; review before use.

const fs = require("fs");
const { supabase, sleep, requireEnv } = require("../ingest/_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const SLEEP_MS = 900;

// Donor names that denote a venue rather than a giver. Deliberately broad:
// every hit is then confirmed against the actual FEC receipt text, so a false
// positive here costs one API call, not a wrong deletion.
//
// Matched SERVER-SIDE. Pulling entities and filtering in JS silently misses
// almost everything: PostgREST caps a select at 1000 rows and the table holds
// far more than that.
const VENUE_TERMS = [
  "EXCHANGE", "COINBASE", "GEMINI", "KRAKEN", "BINANCE", "BITSTAMP", "PAYWARD",
  "CIRCLE", "WINRED", "ACTBLUE", "ANEDOT", "STRIPE", "PAYPAL", "SQUARE",
  "FIDELITY", "SCHWAB", "VANGUARD", "MERRILL", "MORGAN STANLEY",
  "CHAIN BRIDGE", "USSS", "BROKERAGE", "CRYPTO",
];

// Most rows a donor has should resolve from its bulk contributor fetch. The
// per-image fallback is a long stop for hand-seeded rows, so it is capped per
// donor; see the call site for why an uncapped version cannot finish.
const IMAGE_FALLBACK_MAX = 50;

const LIQUIDATION_RE =
  /\bSOLD VIA\b|\bPROCEEDS FROM (?:THE )?SALE\b|\bPURCHASER UNKNOWN\b/i;

const RESTATEMENT_RE =
  /\bPREVIOUSLY DISCLOSED\b|\bDISCLOSED\w*\s+ON\s+LINE\b|\bALREADY (?:REPORTED|DISCLOSED)\b/i;

const usd = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

// OpenFEC will not filter on sub_id alone — it 400s asking for one of
// committee_id / contributor_name / contributor_zip / image_number / etc. So
// we pull a contributor's whole Schedule A history once and index it by
// sub_id locally, which is also far fewer calls than one lookup per row.
//
// contributor_name search is fuzzy, but every row is then matched on an EXACT
// sub_id or (image_number, transaction_id). A fuzzy miss therefore leaves a
// row unclassified rather than misclassified — the safe direction.
async function fecGet(params, tries = 6) {
  const url = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  url.searchParams.set("api_key", FEC_API_KEY);
  url.searchParams.set("per_page", "100");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(90000) });
    if (r.ok) return r.json();
    if (r.status === 429) { await sleep(20000); continue; }
    throw new Error(`FEC HTTP ${r.status}`);
  }
  throw new Error("FEC rate limited");
}

// All receipts FEC has for a contributor name, indexed by sub_id.
async function receiptsByContributor(name, periods) {
  const bySub = new Map();
  for (const period of periods) {
    let lastIndex = null, lastDate = null;
    for (let page = 0; page < 25; page++) {
      const params = {
        contributor_name: name,
        two_year_transaction_period: period,
        sort: "contribution_receipt_date",
      };
      if (lastIndex) {
        params.last_index = lastIndex;
        params.last_contribution_receipt_date = lastDate;
      }
      const j = await fecGet(params);
      await sleep(SLEEP_MS);
      const results = j.results || [];
      for (const x of results) if (x.sub_id) bySub.set(String(x.sub_id), x);
      if (results.length < 100) break;
      lastIndex = j.pagination?.last_indexes?.last_index;
      lastDate = j.pagination?.last_indexes?.last_contribution_receipt_date;
      if (!lastIndex) break;
    }
  }
  return bySub;
}

// Fallback for hand-seeded rows that carry an image number but no sub_id.
const _imageCache = new Map();
async function receiptsByImage(imageNumber) {
  if (_imageCache.has(imageNumber)) return _imageCache.get(imageNumber);
  let list = [];
  try {
    const j = await fecGet({ image_number: imageNumber });
    await sleep(SLEEP_MS);
    list = j.results || [];
  } catch (e) {
    console.warn(`  image ${imageNumber} lookup failed (${e.message})`);
  }
  _imageCache.set(imageNumber, list);
  return list;
}

// The image number is on metadata, or trailing the docquery source_url.
function imageNumberOf(row) {
  if (row.metadata && row.metadata.fec_image_number) return String(row.metadata.fec_image_number);
  const m = /fecimg\/\?(\d+)/.exec(row.source_url || "");
  return m ? m[1] : null;
}

// Kept identical to nonContributionReason() in scripts/ingest/_lib.js so the
// audit and the ingest filter can never disagree about what is a gift.
function classify(receipt) {
  const text = `${receipt.receipt_type_full || ""} ${receipt.memo_text || ""}`;
  if (LIQUIDATION_RE.test(text)) return "liquidation";
  if (String(receipt.memo_code || "").toUpperCase() === "X" && RESTATEMENT_RE.test(text)) {
    return "restatement";
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  // No cap by default. A cap here is not a safety valve, it is a silent
  // truncation: the emitted SQL would look like a complete list of what is
  // wrong while omitting everything past the limit. Use --limit only to
  // sample deliberately, and the run then says so in its output.
  const limit = args.includes("--limit")
    ? Number(args[args.indexOf("--limit") + 1]) || Infinity
    : Infinity;
  const sqlOut = args.includes("--sql") ? args[args.indexOf("--sql") + 1] : null;
  if (limit !== Infinity) {
    console.log(`SAMPLING: at most ${limit} rows per donor — output is NOT complete\n`);
  }

  // Candidate donor entities, matched server-side one term at a time and
  // paged, so nothing is lost to the 1000-row response cap.
  const byId = new Map();
  for (const term of VENUE_TERMS) {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("entities")
        .select("id, name, type")
        .in("type", ["organization", "pac"])
        .ilike("name", `%${term}%`)
        .range(from, from + 999);
      if (error) throw new Error(`${term}: ${error.message}`);
      for (const e of data || []) byId.set(e.id, e);
      if (!data || data.length < 1000) break;
    }
  }
  const venues = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  console.log(`venue-like donor entities: ${venues.length}`);
  if (venues.length === 0) return;

  const confirmed = [];
  const incomplete = [];
  let checked = 0, unknown = 0, real = 0, overBudget = 0;

  for (const v of venues) {
    // Paged: a plain select stops at PostgREST's 1000-row ceiling and the big
    // conduits carry far more (ActBlue: 50,559 rows on one entity).
    //
    // Deliberately NO order by. donations has no index supporting an ordered
    // scan within one donor, so any ORDER BY — id, date, keyset — is
    // cancelled by the statement timeout on the large donors. Unordered
    // range() is served fine and, being the same plan each time, is stable in
    // practice; we still dedupe by id in case it is not, and reconcile the
    // result against an exact count so a short read is reported rather than
    // mistaken for a complete one.
    const { count: rowTotal } = await supabase
      .from("donations")
      .select("*", { count: "exact", head: true })
      .eq("donor_id", v.id);
    const total = rowTotal || 0;
    if (total === 0) continue;

    const byRowId = new Map();
    for (let from = 0; from < total && byRowId.size < limit; from += 1000) {
      const { data, error } = await supabase
        .from("donations")
        .select("id, amount, date, recipient_id, metadata, source_url")
        .eq("donor_id", v.id)
        .range(from, from + 999);
      if (error) { console.warn(`  ${v.name}: page ${from} failed — ${error.message}`); break; }
      for (const r of data || []) byRowId.set(r.id, r);
      if (!data || data.length === 0) break;
    }
    const rows = [...byRowId.values()].slice(0, limit === Infinity ? undefined : limit);
    if (rows.length === 0) continue;
    if (limit === Infinity && rows.length < total) {
      console.warn(`  ${v.name}: read ${rows.length} of ${total} rows — INCOMPLETE`);
      incomplete.push(`${v.name} (${rows.length}/${total})`);
    }

    let vMemo = 0, vLiq = 0, vReal = 0, vUnknown = 0, vAmount = 0;
    // Per-donor allowance for the image-number fallback (see below).
    let imageFallbackBudget = IMAGE_FALLBACK_MAX;

    // Cycles these rows touch, so we only pull the periods we need.
    const periods = [...new Set(rows.map((r) => {
      const y = Number(String(r.date || "").slice(0, 4));
      return y ? (y % 2 === 0 ? y : y + 1) : 2024;
    }))].filter(Boolean);

    let bySub;
    try {
      bySub = await receiptsByContributor(v.name, periods);
      checked++;
    } catch (e) {
      console.warn(`  ${v.name}: FEC lookup failed (${e.message})`);
      continue;
    }

    for (const row of rows) {
      let receipt = null;

      // Rows the newer ingest already annotated need no API call at all.
      const meta = row.metadata || {};
      if (meta.fec_memo_code || meta.fec_receipt_type) {
        receipt = { memo_code: meta.fec_memo_code, receipt_type_full: meta.fec_receipt_type };
      } else if (meta.fec_sub_id && bySub.has(String(meta.fec_sub_id))) {
        receipt = bySub.get(String(meta.fec_sub_id));
      } else if (imageFallbackBudget > 0) {
        // Hand-seeded row: pin it by image number, then transaction id.
        //
        // Strictly budgeted. This costs one API call per DISTINCT image
        // number, which is fine for the handful of seeded rows it exists for
        // and ruinous at conduit scale: 6,000 sampled ActBlue rows span 5,082
        // distinct images, so one donor alone would be tens of thousands of
        // calls and many hours. Past the budget the rows are left unmatched
        // and reported, which is what the bulk-data path is for.
        const img = imageNumberOf(row);
        if (img) {
          if (!_imageCache.has(img)) imageFallbackBudget--;
          const candidates = await receiptsByImage(img);
          receipt = candidates.find((x) => x.transaction_id && meta.fec_transaction_id &&
                                           x.transaction_id === meta.fec_transaction_id)
                 || (candidates.length === 1 ? candidates[0] : null);
        }
      } else {
        overBudget++;
      }

      if (!receipt) { vUnknown++; unknown++; continue; }

      const verdict = classify(receipt);
      if (verdict === "restatement") vMemo++;
      else if (verdict === "liquidation") vLiq++;
      else { vReal++; real++; continue; }

      vAmount += Number(row.amount || 0);
      confirmed.push({
        ...row, donor: v.name, verdict,
        evidence: (receipt.receipt_type_full || receipt.memo_text || "").slice(0, 90),
      });
    }

    if (vMemo || vLiq || vUnknown) {
      console.log(
        `\n${v.name}\n  ${vLiq} liquidation, ${vMemo} restatement, ${vReal} real, ` +
        `${vUnknown} unverifiable  |  not-a-contribution total ${usd(vAmount)}`,
      );
    }
  }

  console.log(
    `\n─────\ncontributors fetched from FEC: ${checked}` +
    `\nconfirmed NOT contributions: ${confirmed.length} rows, ` +
    `${usd(confirmed.reduce((a, r) => a + Number(r.amount || 0), 0))}` +
    `\nconfirmed real: ${real}\nunverifiable (no matching FEC record): ${unknown}`,
  );

  // Anything the run could not fully cover is stated outright. A truncated
  // audit that reads as complete is worse than no audit.
  if (incomplete.length) {
    console.log(
      `\nINCOMPLETE — these donors were not fully read, so their share of the\n` +
      `findings above is a floor, not a total:\n  ` + incomplete.join("\n  "),
    );
  }
  if (overBudget) {
    console.log(
      `\n${overBudget} rows skipped the per-image fallback (cap ${IMAGE_FALLBACK_MAX}/donor).\n` +
      `They are counted as unmatched, not as contributions. Use\n` +
      `scripts/audit/fec-bulk-classify.js for these — bulk data resolves them\n` +
      `by a local join with no per-row API cost.`,
    );
  }
  if (unknown) {
    console.log(
      `\n${unknown} rows could not be matched to a FEC receipt. Large conduits\n` +
      `are the usual reason: receiptsByContributor() pages at most 2,500\n` +
      `receipts per cycle, and a donor like ActBlue has far more. Those rows\n` +
      `are NOT included in the deletions below — they need a bulk-data pass.`,
    );
  }

  if (sqlOut && confirmed.length) {
    const body =
      `-- Generated by scripts/audit/non-contribution-receipts-audit.js\n` +
      `-- Rows OpenFEC confirms are memo entries or asset liquidations,\n` +
      `-- not contributions. Review before applying.\n\n` +
      `delete from donations where id in (\n` +
      confirmed.map((r) => `  '${r.id}'  -- ${r.verdict}: ${r.donor}, ${r.date}, ${usd(r.amount)}`).join(",\n") +
      `\n);\n`;
    fs.writeFileSync(sqlOut, body);
    console.log(`\nwrote ${sqlOut}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
