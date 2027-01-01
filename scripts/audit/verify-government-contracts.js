#!/usr/bin/env node

// scripts/audit/verify-government-contracts.js
//
// Checks every government_contracts row against USAspending's own record of
// the award: who received it.
//
// Why. On 2026-11-21 an audit found awards under the wrong company:
// California's and New York's Medicaid block grants under Anduril and
// Halliburton ($1.1 trillion), the national laboratory operating contracts
// and a submarine contract under Palantir. The loader had stored the largest
// awards a search returned, with no recipient name, so the rows could not be
// checked in place. USAspending's award search returns the recipient for an
// award id; each award type group has to be asked separately.
//
// Read-only. Writes a tab-separated report: row id, entity, award id,
// amount, USAspending recipient, parent, verdict (match / mismatch /
// not_found). A row matches when the entity's name and the recipient or
// parent share a distinctive word. Review the mismatches before acting.
//
// Usage: node scripts/audit/verify-government-contracts.js --out report.tsv

const fs = require("fs");
const { supabase, sleep } = require("../ingest/_lib");

const args = process.argv.slice(2);
const OUT = args[args.indexOf("--out") + 1] || "government-contracts-check.tsv";
const STOP = new Set(["THE", "INC", "INCORPORATED", "CORP", "CORPORATION", "COMPANY", "CO", "LLC", "LP", "LTD", "GROUP", "HOLDINGS",
  "TECHNOLOGIES", "TECHNOLOGY", "INDUSTRIES", "SYSTEMS", "SERVICES", "INTERNATIONAL", "USA", "US", "AMERICA", "AMERICAN", "OF", "AND",
  "GLOBAL", "SOLUTIONS", "ENTERPRISES", "NORTH", "UNITED", "STATES", "NATIONAL", "GENERAL"]);
const words = (s) => new Set(String(s || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));
// Names a company's awards are filed under that share no word with it.
const ALIASES = { "RTX": ["RAYTHEON", "PRATT", "COLLINS", "ROCKWELL"], "GENERAL DYNAMICS": ["ELECTRIC", "BATH", "GULFSTREAM", "NASSCO", "DYNAMICS"],
  "HUNTINGTON INGALLS": ["NEWPORT", "INGALLS"], "L3HARRIS": ["L3", "HARRIS", "AEROJET"], "LOCKHEED": ["SANDIA", "SIKORSKY"],
  "BAE": ["BAE"], "LEIDOS": ["LEIDOS", "DYNETICS"], "GENERAL ATOMICS": ["ATOMICS"], "BOEING": ["MCDONNELL", "INSITU"],
  "NORTHROP": ["ORBITAL", "ALLIANT"], "BOOZ": ["BOOZ"] };

const GROUPS = [["A", "B", "C", "D"], ["IDV_A", "IDV_B", "IDV_B_A", "IDV_B_B", "IDV_B_C", "IDV_C", "IDV_D", "IDV_E"], ["02", "03", "04", "05"], ["06", "10"], ["07", "08"], ["09", "11"]];
async function search(awardId, codes) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch("https://api.usaspending.gov/api/v2/search/spending_by_award/", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "contract-row-check" },
        body: JSON.stringify({ filters: { award_ids: [awardId], award_type_codes: codes, time_period: [{ start_date: "2007-10-01", end_date: "2027-09-30" }] },
          fields: ["Award ID", "Recipient Name", "Award Amount"], limit: 10, page: 1 }),
      });
      if (res.ok) return (await res.json()).results || [];
    } catch (e) { /* retry */ }
    await sleep(1500 * (attempt + 1));
  }
  return undefined;
}
// The recipient names USAspending holds for an award id, across type groups.
async function award(awardId) {
  const names = new Set();
  let failed = false;
  for (const codes of GROUPS) {
    const results = await search(awardId, codes);
    if (results === undefined) { failed = true; continue; }
    for (const r of results) if (String(r["Award ID"] || "").replace(/[^A-Z0-9]/gi, "") === awardId.replace(/[^A-Z0-9]/gi, "")) names.add(r["Recipient Name"] || "");
    if (names.size) break;
  }
  if (!names.size) return failed ? undefined : null;
  return { recipient: { recipient_name: [...names].join(" / "), parent_recipient_name: "" } };
}

async function main() {
  const { data: rows, error } = await supabase.from("government_contracts")
    .select("id, recipient_id, amount, award_id, award_type, generated_internal_id").limit(2000);
  if (error) throw error;
  const ids = [...new Set(rows.map((r) => r.recipient_id))];
  const names = new Map();
  for (let i = 0; i < ids.length; i += 80) {
    const { data } = await supabase.from("entities").select("id, name").in("id", ids.slice(i, i + 80));
    for (const e of data || []) names.set(e.id, e.name);
  }
  const out = ["id\tentity\taward_id\tamount\trecipient\tparent\tverdict"];
  const tally = {};
  for (const r of rows) {
    const entity = names.get(r.recipient_id) || "";
    let verdict = "not_found"; let recipient = ""; let parent = "";
    if (r.award_id) {
      const a = await award(r.award_id);
      if (a && a.recipient) {
        recipient = a.recipient.recipient_name || "";
        parent = a.recipient.parent_recipient_name || "";
        const mine = words(entity);
        const alias = Object.entries(ALIASES).filter(([k]) => entity.toUpperCase().includes(k)).flatMap(([, v]) => v);
        for (const w of alias) mine.add(w);
        const theirs = new Set([...words(recipient), ...words(parent)]);
        verdict = [...mine].some((w) => theirs.has(w)) ? "match" : "mismatch";
      } else if (a === undefined) verdict = "fetch_failed";
      await sleep(120);
    } else verdict = "no_award_id";
    tally[verdict] = (tally[verdict] || 0) + 1;
    out.push([r.id, entity, r.award_id || "", r.amount, recipient, parent, verdict].join("\t"));
  }
  fs.writeFileSync(OUT, out.join("\n") + "\n");
  console.log(`${rows.length} rows:`, JSON.stringify(tally), "->", OUT);
}

main().catch((err) => { console.error("Fatal:", err); process.exit(1); });
