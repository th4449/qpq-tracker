#!/usr/bin/env node

// scripts/cleanup/verify-legacy-contract-recipients.js
//
// Checks every legacy award row in government_contracts against USASpending
// and removes the ones that do not belong to the entity they sit on.
//
// The old ingest (scripts/ingest/usa-spending.js, and the cron twin) found
// awards by name search and kept any result whose recipient contained one
// "distinctive" word of the entity name. "Brave Group" therefore collected
// awards to anything called BRAVE; "AUTHENTIC", "Williams Group" and
// "Caspian Group" likewise. Migration 149 moved the PAC-held rows to their
// companies; this script settles the rest.
//
// For each row with an award id:
//   1. Find every USASpending award with that exact id whose obligation is
//      within 10% of the amount the old ingest stored (PIIDs like "0001"
//      are shared by thousands of awards; USASpending ignores recipient_id
//      when award_ids is set, so the amount is the disambiguator).
//   2. The award belongs to the entity if its recipient name is the resolved
//      parent recipient's own name or one of the alternate names USASpending
//      lists under that parent, or matches the entity name token-for-token.
//   3. For rows that belong, record the award's generated_unique_award_id
//      so the site can open the full record on demand.
//
// Usage:
//   node scripts/cleanup/verify-legacy-contract-recipients.js          # report only
//   node scripts/cleanup/verify-legacy-contract-recipients.js --apply  # also delete mismatches, write gids

const { supabase, sleep } = require("../ingest/_lib");

const API_BASE = "https://api.usaspending.gov/api/v2";
const APPLY = process.argv.includes("--apply");
const GROUPS = [["A", "B", "C", "D"], ["02", "03", "04", "05"], ["IDV_A", "IDV_B", "IDV_B_A", "IDV_B_B", "IDV_B_C", "IDV_C", "IDV_D", "IDV_E"], ["06", "10"], ["07", "08"]];
const SUFFIXES = new Set(["INC", "INCORPORATED", "CORP", "CORPORATION", "CO", "COMPANY", "LLC", "LTD", "LIMITED", "PLC", "HOLDINGS", "HOLDING", "THE", "GROUP", "LP", "LLP", "&", "AND", "INTERNATIONAL", "TECHNOLOGIES", "SA", "AG", "NV"]);

const tokens = (n) => String(n || "").toUpperCase().replace(/\(.*?\)/g, " ").replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter((t) => t && !SUFFIXES.has(t));
function namesMatch(a, b) {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length || ta[0] !== tb[0]) return false;
  const [s, l] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return s.every((t) => l.includes(t));
}

async function post(path, body, attempt = 0) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (err) {
    // Network-level failure: retry like a 5xx.
    if (attempt >= 3) throw err;
    await sleep(5000 * (attempt + 1));
    return post(path, body, attempt + 1);
  }
  if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(5000 * (attempt + 1)); return post(path, body, attempt + 1); }
  if (!res.ok) throw new Error(`USASpending ${res.status}`);
  await sleep(250);
  return res.json();
}

// USASpending ignores recipient_id once award_ids is present, and PIIDs like
// "0001" are shared by thousands of awards, so: find every award with this
// exact id (largest first), keep those whose amount is near the amount the
// old ingest stored, and let the caller decide ownership by name.
async function findAwardCandidates(awardId, amount) {
  const out = [];
  for (const codes of GROUPS) {
    for (let page = 1; page <= 3; page++) {
      const data = await post("/search/spending_by_award/", {
        filters: { award_ids: [awardId], award_type_codes: codes },
        fields: ["Award ID", "Recipient Name", "generated_internal_id", "Award Amount"],
        limit: 100, page, sort: "Award Amount", order: "desc",
      });
      const results = data.results || [];
      for (const r of results) {
        if (String(r["Award ID"]).toUpperCase() !== awardId.toUpperCase()) continue;
        const a = Number(r["Award Amount"] || 0);
        if (Math.abs(a - amount) <= Math.max(0.1 * Math.abs(amount), 1000)) out.push(r);
      }
      // Sorted descending: once amounts fall well below ours, stop paging.
      const last = results[results.length - 1];
      if (!data.page_metadata?.hasNext || !last || Number(last["Award Amount"] || 0) < amount * 0.9) break;
    }
    if (out.length) break;
  }
  return out;
}

// The parent recipient's own name plus every alternate name USASpending
// lists under it (subsidiaries, DBA variants). Authoritative for "is this
// award's recipient part of the company".
// Subsidiaries, predecessors and joint ventures that USASpending does not
// list under the parent recipient but that are the same company for our
// purposes. Reviewed by hand on the 2026-09-23 run (migration 150).
const KNOWN_ALIASES = {
  "Moderna": ["MODERNATX INC"],
  "Alphabet/Google": ["GOOGLE LLC", "GOOGLE PUBLIC SECTOR LLC", "GOOGLE INC"],
  "Boeing": ["BELL BOEING JOINT PROJECT OFFICE"],
  "Lockheed Martin": ["LOCKHEED MISSILES SPACE COMP", "LOCKHEED MISSILES AND SPACE COMPANY"],
  "COMMUNITY MEDIATION SERVICE": ["COMMUNITY MEDIATION SERVICES INC", "COMMUNITY MEDIATION SERVICES"],
};
const aliasCache = new Map();
const norm = (n) => String(n || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
async function recipientAliases(rid) {
  if (!rid) return new Set();
  if (aliasCache.has(rid)) return aliasCache.get(rid);
  const set = new Set();
  try {
    const res = await fetch(`${API_BASE}/recipient/${encodeURIComponent(rid)}/`);
    if (res.ok) {
      const j = await res.json();
      if (j.name) set.add(norm(j.name));
      for (const a of j.alternate_names || []) set.add(norm(a));
    }
    await sleep(250);
  } catch { /* fall back to name matching */ }
  aliasCache.set(rid, set);
  return set;
}

async function main() {
  const { data: rows, error } = await supabase.from("government_contracts").select("id, recipient_id, award_id, amount, generated_internal_id, metadata").not("award_id", "is", null);
  if (error) throw error;
  const entIds = Array.from(new Set(rows.map((r) => r.recipient_id)));
  const ents = new Map();
  for (let i = 0; i < entIds.length; i += 40) {
    const { data } = await supabase.from("entities").select("id, name, external_ids").in("id", entIds.slice(i, i + 40));
    for (const e of data || []) ents.set(e.id, e);
  }

  const verdicts = { belongs: [], mismatch: [], not_found: [] };
  let n = 0;
  for (const row of rows) {
    n++;
    const ent = ents.get(row.recipient_id);
    const rid = ent?.external_ids?.usaspending_recipient_id || null;
    let candidates = [];
    try {
      candidates = await findAwardCandidates(row.award_id, Number(row.amount));
    } catch (e) {
      console.error(`  [${n}/${rows.length}] ${row.award_id}: ${e.message}`);
      continue;
    }
    if (!candidates.length) { verdicts.not_found.push({ row, ent }); console.log(`  [${n}/${rows.length}] not found   ${ent?.name} ${row.award_id} $${Math.round(row.amount).toLocaleString()}`); continue; }

    const aliases = new Set([...(await recipientAliases(rid)), ...(KNOWN_ALIASES[ent?.name] || []).map(norm)]);
    const owns = (r) => aliases.has(norm(r["Recipient Name"]))
      || namesMatch(ent?.name, r["Recipient Name"])
      || namesMatch(ent?.external_ids?.usaspending_recipient_name, r["Recipient Name"]);
    const hit = candidates.find(owns) || candidates[0];
    const belongs = owns(hit);
    (belongs ? verdicts.belongs : verdicts.mismatch).push({ row, ent, hit });
    console.log(`  [${n}/${rows.length}] ${belongs ? "belongs    " : "MISMATCH   "} ${String(ent?.name).padEnd(40)} ${row.award_id.padEnd(20)} -> ${hit["Recipient Name"]}  (${candidates.length} candidate${candidates.length === 1 ? "" : "s"})`);

    if (APPLY && belongs && !row.generated_internal_id && hit.generated_internal_id) {
      await supabase.from("government_contracts").update({ generated_internal_id: hit.generated_internal_id }).eq("id", row.id);
    }
  }

  console.log(`\nbelongs: ${verdicts.belongs.length}  mismatch: ${verdicts.mismatch.length}  not found: ${verdicts.not_found.length}`);
  const mismatchTotal = verdicts.mismatch.reduce((s, m) => s + Number(m.row.amount), 0);
  console.log(`mismatched dollars: $${Math.round(mismatchTotal).toLocaleString()}`);
  const byEntity = {};
  for (const m of verdicts.mismatch) byEntity[m.ent?.name] = (byEntity[m.ent?.name] || 0) + 1;
  console.log("mismatches by entity:", byEntity);
  if (APPLY && verdicts.mismatch.length) {
    const ids = verdicts.mismatch.map((m) => m.row.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error: delErr } = await supabase.from("government_contracts").delete().in("id", ids.slice(i, i + 100));
      if (delErr) throw delErr;
    }
    console.log(`Deleted ${ids.length} mismatched award rows.`);
  } else if (verdicts.mismatch.length) {
    console.log("Dry run. Re-run with --apply to delete mismatches and record generated award ids.");
  }
}

main().catch((e) => { console.error("Fatal:", e); process.exit(1); });
