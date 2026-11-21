#!/usr/bin/env node

// scripts/cleanup/quarantine-non-contribution-receipts.js
//
// Finds stored "corporate donations" that are not gifts and sets them aside.
//
// Why. A committee's Schedule A lists every receipt, not only gifts: bank
// loans (line 13), refunds and rebates from vendors (14 and 15), interest and
// dividends (15 or 17). The recipient-side loader stored many of these as
// donations before it kept the line number. On 2026-11-21 Amalgamated Bank
// read as a $62M donor: $25M of that is a loan to Senate Majority PAC, most
// of the rest interest paid to campaign accounts. Fidelity "gave" Schiff for
// Senate $350K, which is dividend income.
//
// The list to check. A tab-separated file: donation id, amount, date, cycle,
// recipient committee id, donor name, recipient name, fec_sub_id. It was
// built from rows typed corporate whose sub id is absent from the FEC's bulk
// contribution files (indiv and oth) for 2024 and 2026. Absence alone proves
// nothing: a gift filed on line 17 is absent too (One Nation's $28M to
// Senate Leadership Fund). So each row is read back from the FEC API by its
// sub id and judged by _lib.nonContributionReason, the rule the loaders use
// now: the line it sits on and, for "other receipts", what its text says.
//
// --apply marks a row quarantined when it is a loan, an offset or refund
// line, or an other-receipt line whose text names interest, a dividend, a
// refund or a sale. The FEC line, form and text are stamped on the row
// either way so the next check needs no API. Reversible: clear the keys.
// Conduit totals and partnership parents are reported and left alone.
//
// Usage:
//   node scripts/cleanup/quarantine-non-contribution-receipts.js --list rows.tsv --min-amount 25000 --out report.tsv [--apply]

const fs = require("fs");
const { supabase, sleep, requireEnv, nonContributionReason, receiptAuditMetadata } = require("../ingest/_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const APPLY = args.includes("--apply");
const LIST = argVal("--list");
const OUT = argVal("--out");
const MIN = parseFloat(argVal("--min-amount") || "25000");
const SKIP_DONOR = /^(WINRED|ACTBLUE)\b/i; // conduit totals: left to the conduit rules (migration 322)
const SET_ASIDE = new Set(["non_contribution_line", "other_receipt_not_gift", "liquidation", "restatement"]);

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

async function receipt(committee, amount, date, cycle, sub) {
  const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  u.searchParams.set("api_key", FEC_API_KEY);
  u.searchParams.set("committee_id", committee);
  u.searchParams.set("min_amount", amount);
  u.searchParams.set("max_amount", amount);
  u.searchParams.set("min_date", date);
  u.searchParams.set("max_date", date);
  u.searchParams.set("two_year_transaction_period", cycle);
  u.searchParams.set("per_page", "100");
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch(u);
      if (res.status === 429) { await sleep(120000); continue; }
      if (res.ok) {
        const j = await res.json();
        return (j.results || []).find((r) => String(r.sub_id) === String(sub)) || null;
      }
    } catch (e) { /* retry */ }
    await sleep(3000 * (attempt + 1));
  }
  return undefined;
}

async function main() {
  if (!LIST) { console.error("ERROR, --list is required"); process.exit(1); }
  const rows = fs.readFileSync(LIST, "utf-8").split("\n").filter(Boolean).map((l) => {
    const [id, amount, date, cycle, committee, donor, recipient, sub] = l.split("\t");
    return { id, amount: Number(amount), amountText: amount, date, cycle, committee, donor, recipient, sub };
  }).filter((r) => r.amount >= MIN && !SKIP_DONOR.test(r.donor) && r.committee && r.sub);
  console.log(`Rows to read back: ${rows.length} (${fmt(rows.reduce((a, r) => a + r.amount, 0))}). Apply: ${APPLY}`);

  const report = ["id\tamount\tdate\tdonor\trecipient\tline\tform\tverdict\ttext"];
  const tally = {};
  let aside = 0; let asideAmt = 0;
  for (const r of rows) {
    const rec = await receipt(r.committee, r.amountText, r.date, r.cycle, r.sub);
    await sleep(1300);
    let verdict;
    let text = "";
    if (rec === undefined) verdict = "fetch_failed";
    else if (rec === null) verdict = "not_found";
    else {
      verdict = nonContributionReason(rec) || "gift_or_transfer";
      text = `${rec.receipt_type_full || ""} ${rec.memo_text || ""}`.trim().replace(/\s+/g, " ").slice(0, 80);
    }
    tally[verdict] = tally[verdict] || { n: 0, amt: 0 };
    tally[verdict].n++; tally[verdict].amt += r.amount;
    report.push([r.id, r.amount, r.date, r.donor, r.recipient, rec ? rec.line_number || "" : "", rec ? rec.filing_form || "" : "", verdict, text].join("\t"));
    if (APPLY && rec) {
      const { data, error } = await supabase.from("donations").select("metadata").eq("id", r.id).maybeSingle();
      if (error || !data) continue;
      const metadata = { ...data.metadata, ...receiptAuditMetadata(rec) };
      if (SET_ASIDE.has(verdict) && data.metadata.quarantined !== "true") {
        metadata.quarantined = "true";
        metadata.quarantined_reason = `Not a gift: FEC Schedule A line ${rec.line_number || "?"} (${verdict})${text ? `: ${text}` : ""}`;
        metadata.quarantined_in = "scripts/cleanup/quarantine-non-contribution-receipts.js";
        metadata.quarantined_on = new Date().toISOString().slice(0, 10);
        aside++; asideAmt += r.amount;
      }
      await supabase.from("donations").update({ metadata }).eq("id", r.id);
    }
  }
  if (OUT) fs.writeFileSync(OUT, report.join("\n") + "\n");
  console.log("Verdicts:");
  for (const [k, v] of Object.entries(tally).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k.padEnd(24)} ${String(v.n).padStart(5)}  ${fmt(v.amt)}`);
  if (APPLY) console.log(`Set aside ${aside} rows, ${fmt(asideAmt)}.`);
}

main().catch((err) => { console.error("Fatal:", err); process.exit(1); });
