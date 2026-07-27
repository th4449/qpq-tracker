#!/usr/bin/env node
//
// Find donation rows that are not actually contributions.
//
// Two classes, both created by the ingest bug fixed in migration 115 and
// guarded against by nonContributionReason() in scripts/ingest/_lib.js:
//
//   * MEMO ENTRIES  — FEC rows flagged memo_code='X', restating money
//     itemised elsewhere in the same filing.
//   * ASSET LIQUIDATIONS — when a committee is given crypto or stock it
//     files the gift AND a second row for converting the asset to cash,
//     naming the EXCHANGE OR BROKER as the contributor
//     ("15,500,000 USDC SOLD VIA COINBASE - PURCHASER UNKNOWN").
//     That row is the same money again, credited to a company that gave
//     nothing. It is what made "Coinbase Commerce (Exchange)" look like a
//     $40.5M donor and made Trump 47 Committee — which cannot legally take
//     corporate money at all (52 U.S.C. 30118) — show corporate gifts.
//
// Existing rows predate the audit metadata, so their FEC line number and
// memo code are not in the database; this script re-fetches each candidate
// receipt from OpenFEC by sub_id to classify it. To stay inside the FEC rate
// limit it only checks rows whose donor is plausibly an exchange, broker or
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
const SLEEP_MS = 600;

// Donor names that denote a venue rather than a giver. Deliberately broad:
// every hit is then confirmed against the actual FEC receipt text, so a false
// positive here costs one API call, not a wrong deletion.
const VENUE_RE =
  /\b(EXCHANGE|COINBASE|GEMINI|KRAKEN|BINANCE|BITSTAMP|PAYWARD|CIRCLE|WINRED|ACTBLUE|ANEDOT|STRIPE|PAYPAL|SQUARE|FIDELITY|SCHWAB|VANGUARD|MERRILL|MORGAN STANLEY|CHAIN BRIDGE|USSS)\b/i;

const LIQUIDATION_RE =
  /\bSOLD VIA\b|\bPROCEEDS FROM (?:THE )?SALE\b|\bPURCHASER UNKNOWN\b/i;

const usd = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

async function fecReceipt(subId) {
  const url =
    `https://api.open.fec.gov/v1/schedules/schedule_a/?api_key=${FEC_API_KEY}` +
    `&sub_id=${encodeURIComponent(subId)}&per_page=1`;
  const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`FEC HTTP ${r.status}`);
  const j = await r.json();
  return (j.results || [])[0] || null;
}

function classify(receipt) {
  if (String(receipt.memo_code || "").toUpperCase() === "X") return "memo";
  const text = `${receipt.receipt_type_full || ""} ${receipt.memo_text || ""}`;
  if (LIQUIDATION_RE.test(text)) return "liquidation";
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const limit = Number(args[args.indexOf("--limit") + 1]) || 500;
  const sqlOut = args.includes("--sql") ? args[args.indexOf("--sql") + 1] : null;

  // Candidate donor entities.
  const { data: orgs, error: orgErr } = await supabase
    .from("entities")
    .select("id, name, type")
    .in("type", ["organization", "pac"]);
  if (orgErr) throw new Error(orgErr.message);

  const venues = (orgs || []).filter((e) => VENUE_RE.test(e.name || ""));
  console.log(`venue-like donor entities: ${venues.length}`);
  if (venues.length === 0) return;

  const confirmed = [];
  let checked = 0, unknown = 0, real = 0;

  for (const v of venues) {
    const { data: rows } = await supabase
      .from("donations")
      .select("id, amount, date, recipient_id, metadata")
      .eq("donor_id", v.id)
      .limit(limit);
    if (!rows || rows.length === 0) continue;

    let vMemo = 0, vLiq = 0, vReal = 0, vUnknown = 0, vAmount = 0;

    for (const row of rows) {
      const subId = row.metadata && row.metadata.fec_sub_id;
      // Rows the newer ingest already annotated need no API call.
      const known = row.metadata && (row.metadata.fec_memo_code || row.metadata.fec_receipt_type);
      let verdict = null;
      if (known) {
        verdict = classify({
          memo_code: row.metadata.fec_memo_code,
          receipt_type_full: row.metadata.fec_receipt_type,
        });
      } else if (subId) {
        try {
          const receipt = await fecReceipt(subId);
          checked++;
          await sleep(SLEEP_MS);
          if (!receipt) { vUnknown++; unknown++; continue; }
          verdict = classify(receipt);
        } catch (e) {
          console.warn(`  ${v.name}: FEC lookup failed (${e.message})`);
          vUnknown++; unknown++; continue;
        }
      } else {
        vUnknown++; unknown++; continue;  // hand-seeded row, no FEC record
      }

      if (verdict === "memo") vMemo++;
      else if (verdict === "liquidation") vLiq++;
      else { vReal++; real++; continue; }

      vAmount += Number(row.amount || 0);
      confirmed.push({ ...row, donor: v.name, verdict });
    }

    if (vMemo || vLiq || vUnknown) {
      console.log(
        `\n${v.name}\n  ${vLiq} liquidation, ${vMemo} memo, ${vReal} real, ` +
        `${vUnknown} unverifiable  |  not-a-contribution total ${usd(vAmount)}`,
      );
    }
  }

  console.log(
    `\n─────\nFEC receipts checked: ${checked}` +
    `\nconfirmed NOT contributions: ${confirmed.length} rows, ` +
    `${usd(confirmed.reduce((a, r) => a + Number(r.amount || 0), 0))}` +
    `\nconfirmed real: ${real}\nunverifiable (no FEC record): ${unknown}`,
  );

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
  if (unknown) {
    console.log(
      `\nNote: unverifiable rows are hand-seeded ones with no fec_sub_id.\n` +
      `They need manual review against the docquery URL in source_url.`,
    );
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
