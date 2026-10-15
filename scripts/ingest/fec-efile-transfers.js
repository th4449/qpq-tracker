#!/usr/bin/env node

// scripts/ingest/fec-efile-transfers.js
//
// Contributions to other committees (Form 3X line 23) from a filing that the
// FEC has received but not yet processed into /schedules/schedule_b/. Used on
// 2026-10-15 for Leading the Future's October quarterly (filed that morning):
// the processed API still ended at June 30. Reads the raw e-filing
// (/schedules/schedule_b/efile/), keeps line-23 lines inside the filing's
// coverage, and stores them as payer-side rows through insertDonationDeduped,
// so a transfer the recipient already reported (its own Schedule A) is not
// stored twice. Rows carry metadata.fec_efile_unprocessed = true and the
// filer's transaction id; when the FEC processes the filing, the processed
// row collides with this one on donations_txn_id_uniq and is not added again.
// Line-17 receipts (interest, dividends) are not contributions and are not
// stored.
//
// Usage: node scripts/ingest/fec-efile-transfers.js --committee C00916114 [--dry-run]

const { supabase, sleep, requireEnv, insertDonationDeduped } = require("./_lib");
const outflows = require("./fec-pac-outflows");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const CID = argVal("--committee", null);
const DRY = args.includes("--dry-run");
const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
const get = async (u) => { const r = await fetch(`https://api.open.fec.gov/v1${u}${u.includes("?") ? "&" : "?"}api_key=${FEC_API_KEY}`, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(`FEC ${r.status} ${u}`); await sleep(1200); return r.json(); };

(async () => {
  if (!CID) { console.error("--committee required"); process.exit(1); }
  const { data: pac } = await supabase.from("entities").select("id, name").eq("type", "pac").filter("external_ids->>fec_committee_id", "eq", CID).maybeSingle();
  if (!pac) { console.error(`no pac entity for ${CID}`); process.exit(1); }
  const filing = (await get(`/efile/filings/?committee_id=${CID}&per_page=10&sort=-receipt_date`)).results.find((f) => /^F3X/.test(f.form_type));
  const start = filing.coverage_start_date.slice(0, 10), end = filing.coverage_end_date.slice(0, 10);
  console.log(`${pac.name}: ${filing.form_type} file ${filing.file_number}, received ${filing.receipt_date.slice(0, 10)}, covers ${start}..${end}`);
  const rows = [];
  let page = 1;
  for (;;) {
    const d = await get(`/schedules/schedule_b/efile/?committee_id=${CID}&per_page=100&page=${page}&sort=-disbursement_date`);
    rows.push(...(d.results || []));
    if (!d.results || d.results.length < 100 || page >= (d.pagination?.pages || 1)) break;
    page++;
  }
  const lines = rows.filter((r) => String(r.file_number) === String(filing.file_number) && r.line_number === "23"
    && r.disbursement_date >= start && r.disbursement_date <= end && String(r.memo_code || "").toUpperCase() !== "X");
  console.log(`  ${lines.length} line-23 lines in the filing (${fmt(lines.reduce((s, r) => s + Number(r.disbursement_amount || 0), 0))})`);
  let stored = 0, dup = 0;
  for (const r of lines) {
    const recipientId = await outflows.findOrCreateRecipient({ fec_committee_id: r.beneficiary_committee_id || r.recipient_committee_id || null, fec_candidate_id: null, recipient_name: r.recipient_name, type_hint: "organization" });
    if (!recipientId) { console.warn(`  no recipient for ${r.recipient_name}`); continue; }
    const row = {
      donor_id: pac.id, recipient_id: recipientId, amount: Number(r.disbursement_amount), date: r.disbursement_date.slice(0, 10), cycle: 2026, type: "pac",
      source_url: `https://docquery.fec.gov/cgi-bin/forms/${CID}/${filing.file_number}/sb/23`,
      metadata: { source: "fec_pac_outflows", schedule: "B", fec_efile_unprocessed: true, fec_file_number: String(filing.file_number), fec_transaction_id: r.transaction_id || null, fec_image_number: r.image_number || null, fec_line_number: r.line_number, fec_disbursement_description: r.disbursement_description || null, fec_recipient_committee_id: r.beneficiary_committee_id || r.recipient_committee_id || null },
    };
    if (DRY) { console.log(`  would store ${row.date} ${fmt(row.amount)} -> ${r.recipient_name}`); continue; }
    const res = await insertDonationDeduped(row);
    console.log(`  ${row.date} ${fmt(row.amount)} -> ${r.recipient_name}: ${res}`);
    if (res === "inserted") stored++; else dup++;
  }
  console.log(`  stored ${stored}, already present ${dup}`);
})().catch((e) => { console.error("Fatal:", e); process.exit(1); });
