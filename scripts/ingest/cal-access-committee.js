#!/usr/bin/env node

// scripts/ingest/cal-access-committee.js
//
// One California recipient committee from the Cal-Access bulk export
// (https://campaignfinance.cdn.sos.ca.gov/dbwebexport.zip, tab-separated).
// Built 2026-10-15 for Meta's California committee, "Mobilizing Economic
// Transformation Across (Meta) California" (Cal-Access filer 1483390,
// registered 2025-09-02). The cal-access.sos.ca.gov search pages sit behind
// bot protection; the bulk export on the state CDN is the primary record and
// is open.
//
// Input: a directory holding the filer's rows already cut out of the export
// (FILER_FILINGS_CD, CVR_CAMPAIGN_DISCLOSURE_CD, RCPT_CD, EXPN_CD, SMRY_CD,
// S496_CD as <TABLE>.tsv with a <TABLE>.header line), e.g.
//   unzip -p dbwebexport.zip CalAccess/DATA/RCPT_CD.TSV | awk -F'\t' 'NR==FNR{ids[$1]=1;next} ($1 in ids)' filing_ids.txt - > RCPT_CD.tsv
//
// Stored, labelled "California state committee money (Cal-Access Form 460)":
//   * the committee entity (type pac, committee_kind california_state);
//   * Form 460 Schedule A receipts as donations (contributor -> committee);
//     a negative receipt (contribution returned) is recorded on the original
//     receipt's metadata, not as a donation from the committee;
//   * Form 460 Schedule D independent expenditures as donations of type
//     independent_expenditure (committee -> candidate, metadata.support_oppose).
//     Form 496 late reports are not stored separately: the same spending is
//     itemized on the next Form 460 Schedule D.
//   * Schedule E (vendor payments) and G (sub-vendors) are totals on the
//     entity, not donations.
// For each filing only the highest AMEND_ID is used.
//
// Usage: node scripts/ingest/cal-access-committee.js --dir <extract dir> --filer 1483390 [--dry-run]

const fs = require("fs");
const path = require("path");
const { supabase, upsertEntity, insertDonationDeduped, personDisplayName } = require("./_lib");

const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const DIR = argVal("--dir", null);
const FILER = argVal("--filer", "1483390");
const DRY = args.includes("--dry-run");
const LABEL = "California state committee money (Cal-Access Form 460)";
const fmt = (n) => "$" + Math.round(n || 0).toLocaleString("en-US");
const SOURCE_URL = `https://cal-access.sos.ca.gov/Campaign/Committees/Detail.aspx?id=${FILER}`;
const NAME = "Mobilizing Economic Transformation Across (Meta) California";

function table(t) {
  const hp = path.join(DIR, `${t}.header`); const dp = path.join(DIR, `${t}.tsv`);
  if (!fs.existsSync(hp) || !fs.existsSync(dp)) return [];
  const cols = fs.readFileSync(hp, "utf8").trim().split("\t");
  return fs.readFileSync(dp, "utf8").split("\n").filter(Boolean).map((l) => { const v = l.split("\t"); return Object.fromEntries(cols.map((c, i) => [c, (v[i] || "").trim()])); });
}
const latestAmend = (rows) => { const m = new Map(); for (const r of rows) m.set(r.FILING_ID, Math.max(m.get(r.FILING_ID) ?? -1, Number(r.AMEND_ID || 0))); return rows.filter((r) => Number(r.AMEND_ID || 0) === m.get(r.FILING_ID)); };
const isoDate = (s) => { const m = String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };
const cycleOf = (d) => { const y = parseInt(String(d).slice(0, 4), 10); return y + (y % 2); };

(async () => {
  if (!DIR) { console.error("--dir required"); process.exit(1); }
  const rcpt = latestAmend(table("RCPT_CD")).filter((r) => r.FORM_TYPE === "A");
  const expn = latestAmend(table("EXPN_CD"));
  const smry = latestAmend(table("SMRY_CD")).filter((r) => r.FORM_TYPE === "F460");
  const sum = (line) => smry.filter((r) => r.LINE_ITEM === String(line)).reduce((s, r) => s + Number(r.AMOUNT_A || 0), 0);
  const filings = [...new Set(smry.map((r) => r.FILING_ID))];
  const totals = {
    contributions_received_net: sum(1), expenditures_made: sum(11),
    cash_on_hand: Number((smry.filter((r) => r.LINE_ITEM === "16").sort((a, b) => Number(b.FILING_ID) - Number(a.FILING_ID))[0] || {}).AMOUNT_A || 0),
    independent_expenditures_schedule_d: expn.filter((r) => r.FORM_TYPE === "D").reduce((s, r) => s + Number(r.AMOUNT || 0), 0),
    vendor_payments_schedule_e: expn.filter((r) => r.FORM_TYPE === "E").reduce((s, r) => s + Number(r.AMOUNT || 0), 0),
    form_460_filings: filings, through_filing: [...filings].sort().pop(), export_date: "2026-10-15",
  };
  const vendors = {};
  for (const r of expn.filter((x) => x.FORM_TYPE === "E")) { const n = [r.PAYEE_NAMF, r.PAYEE_NAML].filter(Boolean).join(" ").trim(); vendors[n] = (vendors[n] || 0) + Number(r.AMOUNT || 0); }
  console.log(`${NAME}: receipts ${rcpt.length}, Schedule D ${expn.filter((r) => r.FORM_TYPE === "D").length}, totals ${JSON.stringify({ ...totals, form_460_filings: totals.form_460_filings.length })}`);

  const committeeId = DRY ? "dry" : await upsertEntity({
    name: NAME, type: "pac",
    description: `California state recipient committee sponsored by Meta Platforms (Cal-Access filer ${FILER}, registered 2025-09-02; principal officers Brian Rice and Greg Maurer, Meta public policy vice presidents). Supports state candidates who favour AI development over stringent rules. Figures on this profile are ${LABEL}, not federal money.`,
    internal_key: `cal_access_filer:${FILER}`, external_ids: { cal_access_filer_id: FILER }, sectors: ["tech_ai"],
    metadata: { source: "cal_access", committee_kind: "california_state", cal_access_filer_id: FILER, study: "data-center-money-2026",
      cal_access_totals: totals, cal_access_top_vendors: Object.entries(vendors).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, amount]) => ({ name, amount })),
      methodology: { received_label: `contributions received, ${LABEL}`, given_label: `independent expenditures for state candidates, ${LABEL} Schedule D` },
      description_source: SOURCE_URL, description_source_label: "Cal-Access committee record (California Secretary of State)" },
  });

  // Receipts. Meta resolves to the study's payer row; nothing else is expected.
  const { data: metaRows } = await supabase.from("entities").select("id").eq("type", "organization").filter("external_ids->>internal_key", "eq", "lda_client:META_PLATFORMS,_INC.").limit(1);
  const metaId = metaRows?.[0]?.id;
  const positives = rcpt.filter((r) => Number(r.AMOUNT) > 0);
  const negatives = rcpt.filter((r) => Number(r.AMOUNT) < 0);
  let stored = 0;
  for (const r of positives) {
    const name = [r.CTRIB_NAMF, r.CTRIB_NAML].filter(Boolean).join(" ").trim();
    if (!/^meta platforms/i.test(name) || !metaId) { console.warn(`  contributor not resolved: ${name} ${fmt(Number(r.AMOUNT))}`); continue; }
    const returned = negatives.filter((n) => [n.CTRIB_NAMF, n.CTRIB_NAML].join(" ").trim().toLowerCase() === name.toLowerCase());
    const returnedAmt = returned.reduce((s, n) => s - Number(n.AMOUNT), 0);
    const date = isoDate(r.RCPT_DATE);
    const row = { donor_id: metaId, recipient_id: committeeId, amount: Number(r.AMOUNT), date, cycle: cycleOf(date), type: "corporate", source_url: SOURCE_URL,
      metadata: { source: "cal_access", schedule: "460-A", cal_access_filing_id: r.FILING_ID, cal_access_amend_id: r.AMEND_ID, cal_access_tran_id: r.TRAN_ID, cal_access_line: `${r.FILING_ID}:${r.AMEND_ID}:${r.LINE_ITEM}`,
        returned_to_contributor: returnedAmt || null, returned_on: returned.map((n) => isoDate(n.RCPT_DATE)).join(", ") || null,
        methodology_label: returnedAmt ? `contribution received, ${LABEL}; ${fmt(returnedAmt)} returned to the contributor ${returned.map((n) => isoDate(n.RCPT_DATE)).join(", ")} (negative Schedule A line), net ${fmt(Number(r.AMOUNT) - returnedAmt)}` : `contribution received, ${LABEL}` } };
    if (DRY) { console.log(`  would store receipt ${date} ${fmt(row.amount)} from ${name}${returnedAmt ? ` (returned ${fmt(returnedAmt)})` : ""}`); continue; }
    const res = await insertDonationDeduped(row); console.log(`  receipt ${date} ${fmt(row.amount)} from ${name}: ${res}`); if (res === "inserted") stored++;
  }

  // Schedule D independent expenditures.
  const cand = new Map();
  for (const r of expn.filter((x) => x.FORM_TYPE === "D" && !x.MEMO_CODE)) {
    const raw = [r.CAND_NAMF, r.CAND_NAML].filter(Boolean).join(" ").trim();
    const office = r.OFFICE_CD === "SEN" ? "State Senate" : r.OFFICE_CD === "ASM" ? "State Assembly" : r.OFFICE_CD;
    const tag = `${r.OFFICE_CD === "SEN" ? "SD" : "AD"}-${r.DIST_NO}`;
    const key = `cal_access_candidate:${raw.toUpperCase().replace(/\s+/g, "_")}:${tag}`;
    if (!cand.has(key)) {
      let id = null;
      if (!DRY) {
        const display = personDisplayName(raw);
        const { data: taken } = await supabase.from("entities").select("id").eq("type", "person").ilike("name", display).limit(1);
        id = await upsertEntity({ name: taken && taken.length ? `${display} (California ${office}, ${tag})` : display, type: "person",
          description: `California ${office} candidate, district ${r.DIST_NO} (2026)`, internal_key: key,
          metadata: { source: "cal_access", state: "CA", office, district: r.DIST_NO, identity_note: "Identified by Cal-Access candidate name and district only; not linked to any other person row (migration 150 rule)." } });
      }
      cand.set(key, { id, raw, tag });
    }
    const c = cand.get(key); const date = isoDate(r.EXPN_DATE);
    const row = { donor_id: committeeId, recipient_id: c.id, amount: Number(r.AMOUNT), date, cycle: cycleOf(date), type: "independent_expenditure", source_url: SOURCE_URL,
      metadata: { source: "cal_access", schedule: "460-D", support_oppose: r.SUP_OPP_CD || null, cal_access_filing_id: r.FILING_ID, cal_access_amend_id: r.AMEND_ID, cal_access_tran_id: r.TRAN_ID,
        cal_access_line: `${r.FILING_ID}:${r.AMEND_ID}:${r.LINE_ITEM}`, expenditure_description: r.EXPN_DSCR || null, candidate_name: c.raw, district: c.tag,
        methodology_label: `independent expenditure ${r.SUP_OPP_CD === "O" ? "opposing" : "supporting"} a state candidate, ${LABEL} Schedule D` } };
    if (DRY) continue;
    const { data: have } = await supabase.from("donations").select("id").filter("metadata->>cal_access_line", "eq", row.metadata.cal_access_line).limit(1);
    if (have && have.length) continue;
    const res = await insertDonationDeduped(row); if (res === "inserted") stored++;
  }
  console.log(`  ${cand.size} candidates; stored ${stored} rows${DRY ? " (dry run)" : ""}`);
})().catch((e) => { console.error("Fatal:", e); process.exit(1); });
