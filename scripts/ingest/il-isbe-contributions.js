// scripts/ingest/il-isbe-contributions.js
//
// Illinois state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the data center payer set (Commonwealth Edison
// and Exelon, Ameren, Constellation, Vistra, NRG, MidAmerican, the data center
// operators with Illinois campuses, the hyperscalers and the Data Center
// Coalition) to Illinois committees, and every large contribution to the
// governor, legislative leaders and the energy-bill sponsors, from 2023 on.
//
// SOURCE. The Illinois State Board of Elections bulk files (no login, no bot
// wall; checked 2026-10-20), tab-delimited, Latin-1:
//   https://www.elections.il.gov/CampaignDisclosureDataFiles/Receipts.txt (1.06 GB)
//   .../Committees.txt, .../FiledDocs.txt
// Download them OUTSIDE the repo and pass the folder as --data-dir.
//   Receipts: ID (unique line), CommitteeID (recipient), FiledDocID (report),
//   LastOnlyName, FirstName, RcvDate, Amount, Occupation, Employer, address,
//   D2Part (1A individual contributions, 2A transfers in, 3A loans received,
//   4A other receipts, 5A in-kind), Description, Archived.
//   FiledDocs: ID, DocName (Quarterly, A-1, Final ...), Archived.
// ISBE archives a report when it is amended and archives an A-1 (the
// within-days report of a $1,000+ gift) once the quarterly that repeats it is
// filed, so only lines with Archived = False are read: that removes both
// amendment copies and A-1/quarterly double counts.
//
// WHAT IS KEPT (all contributions are reported by the recipient):
//   1. Payer rows: the contributor (organization name, no first name) matches
//      a PAYERS pattern, to any committee that is not itself a payer committee.
//   2. Employer rows: the employer matches a PAYERS pattern, only for
//      committees in the POLITICIANS set.
//   3. Politician-set rows: every contribution of --recipient-floor (default
//      $10,000) or more to the POLITICIANS set.
// Parts 1A, 2A and 5A (and A-1 lines, which carry no part) dated on or after
// --since (default 2023-01-01). Loans (3A) and other receipts (4A: refunds,
// interest) are skipped, as migration 255 does for federal receipts.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.il_isbe_row_key (the ISBE receipt ID; idempotent re-runs).
// Entities are keyed il_isbe_candidate:<slug>, il_isbe_committee:<ID>,
// il_isbe_payer:<key>, il_isbe_contributor:<type>:<NAME>|<ZIP>; a committee is
// mapped to a person only through POLITICIANS.
//
// Usage:
//   node scripts/ingest/il-isbe-contributions.js --data-dir <dir> --dry-run
//   node scripts/ingest/il-isbe-contributions.js --data-dir <dir>
//   node scripts/ingest/il-isbe-contributions.js --reconcile-only

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { supabase, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const DATA_DIR = argVal("--data-dir", null);
const SINCE = argVal("--since", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "10000"));
const INGESTED_AT = new Date().toISOString();
const COMMITTEE_URL = "https://www.elections.il.gov/CampaignDisclosure/CommitteeDetail.aspx?ID=";
const METHOD_LABEL = "Illinois state campaign contributions (State Board of Elections bulk receipts, reported by recipient)";
const KEEP_PARTS = new Set(["1A", "2A", "5A", ""]);

const POLITICIANS = require("./il-isbe-politicians.json");
const COM_TO_POLITICIAN = new Map();
for (const p of POLITICIANS) for (const c of p.committees) COM_TO_POLITICIAN.set(String(c), p);

const PAYERS = require("./il-isbe-payers.js");
function payerFor(upper) { for (const p of PAYERS) if (p.test(upper)) return p; return null; }

async function* tsvRows(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "latin1", highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  let header = null;
  for await (const line of rl) {
    if (!header) { header = line.replace(/^﻿/, "").split("\t").map((h) => h.trim()); continue; }
    const f = line.split("\t");
    if (f.length !== header.length) continue;
    yield Object.fromEntries(header.map((h, k) => [h, (f[k] || "").trim()]));
  }
}
function normName(s) { return String(s).toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9& ]+/g, " ").replace(/\s+/g, " ").trim(); }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Inc|Pac|Ii|Iii|Iv|Cpa)\b\.?/g, (m) => m.toUpperCase());
}
function contributorName(r) { return r.FirstName ? `${r.FirstName} ${r.LastOnlyName}`.trim() : r.LastOnlyName; }

async function withRetry(label, fn, attempts = 5) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      const msg = String(e && (e.message || e.details || e));
      const transient = /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|terminat|timeout|503|502|521/i.test(msg);
      if (!transient || i >= attempts - 1) throw e;
      console.warn(`  ${label}: ${msg.slice(0, 100)}; retry ${i + 1}/${attempts}`);
      await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
    }
  }
}
const entityCache = new Map();
async function findByKey(key) {
  return withRetry("findByKey", async () => {
    const { data, error } = await supabase.from("entities").select("id, name").filter("external_ids->>internal_key", "eq", key).limit(1);
    if (error) throw error; if (data && data.length) return data[0];
    const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name").contains("external_ids", { internal_key_aliases: [key] }).limit(1);
    if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
  });
}
async function patchEntity(id, extraIds, extraMeta) {
  if (DRY) return;
  return withRetry("patchEntity", async () => {
    const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single();
    if (error) throw error;
    const ids = { ...(data.external_ids || {}) };
    for (const [k, v] of Object.entries(extraIds || {})) if (ids[k] == null) ids[k] = v;
    const { error: upErr } = await supabase.from("entities").update({ external_ids: ids, metadata: { ...(data.metadata || {}), ...(extraMeta || {}) } }).eq("id", id);
    if (upErr) throw upErr;
  });
}
async function uniqueName(name, type, suffix) {
  return withRetry("uniqueName", async () => {
    const { data, error } = await supabase.from("entities").select("id").eq("type", type).ilike("name", name).limit(1);
    if (error) throw error;
    return data && data.length ? `${name} (${suffix})` : name;
  });
}
async function ensurePolitician(p) {
  const key = `il_isbe_candidate:${p.slug}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (p.entity_id) { id = p.entity_id; await patchEntity(id, { internal_key_alias_il: key }, { il_isbe_committees: p.committees, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(p.name, "person", "Illinois"), type: "person",
    description: `${p.office} (${p.party}); committees ${p.committee_names.join("; ")} (ISBE ${p.committees.join(", ")}).`, internal_key: key,
    external_ids: { il_isbe_committee_ids: p.committees.join(",") }, metadata: { state: "IL", il_isbe_committees: p.committees, il_isbe_office: p.office, il_isbe_party: p.party, data_center_study: true } }));
  entityCache.set(key, id);
  return id;
}
async function ensureCommittee(comId, committees) {
  const key = `il_isbe_committee:${comId}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  const info = committees.get(comId) || {};
  const rawName = info.Name || `Illinois committee ${comId}`;
  const name = /[a-z]/.test(rawName) ? rawName : titleCase(rawName);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(name, "pac", "Illinois"), type: "pac",
    description: `Illinois political committee ${comId} (State Board of Elections)${info.TypeOfCommittee ? `, ${info.TypeOfCommittee}` : ""}${info.PartyAffiliation ? `, ${info.PartyAffiliation}` : ""}; name as filed: ${rawName}.`,
    internal_key: key, metadata: { state: "IL", il_isbe_committee_id: comId, il_isbe_committee_name: rawName, il_isbe_committee_type: info.TypeOfCommittee || null, il_isbe_party: info.PartyAffiliation || null } }));
  entityCache.set(key, id);
  return id;
}
async function ensurePayerEntity(p, asOrg, rawName) {
  if (p.counterweight) {
    const key = `il_isbe_payer:${p.key}:${normName(rawName)}`;
    if (entityCache.has(key)) return entityCache.get(key);
    const existing = await findByKey(key);
    const id = existing ? existing.id : DRY ? `dry:${key}` : await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(titleCase(rawName), "pac", "Illinois"), type: "pac",
      description: `Local committee opposing a data center, as named in Illinois filings: ${rawName}.`, internal_key: key, metadata: { state: "IL", study_role: "data_center_counterweight", data_center_study: true } }));
    entityCache.set(key, id);
    return id;
  }
  const spec = asOrg && p.org ? p.org : p;
  const key = `il_isbe_payer:${spec.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (spec.entity_id) { id = spec.entity_id; await patchEntity(id, { internal_key_alias_il: key }, { il_isbe_payer_key: spec.key, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(spec.name, spec.type, "Illinois filings"), type: spec.type, description: spec.description || null, internal_key: key, metadata: { il_isbe_payer_key: spec.key, study_role: "data_center_payer", data_center_study: true }, sectors: spec.sectors }));
  entityCache.set(key, id);
  return id;
}
async function ensureContributor(r, kind, payer) {
  const raw = contributorName(r);
  const type = kind === "pac" ? "pac" : kind === "corporate" ? "organization" : "person";
  const key = `il_isbe_contributor:${type}:${normName(raw)}|${(r.Zip || "").slice(0, 5)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const place = [titleCase(r.City || ""), r.State || ""].filter(Boolean).join(", ");
    const display = type === "person" ? titleCase(raw) : (/[a-z]/.test(raw) ? raw : titleCase(raw));
    id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(display, type, place || "Illinois filings"), type,
      description: `Illinois campaign contributor as named in State Board of Elections filings${place ? `, ${place}` : ""}${r.Occupation ? `; occupation reported as "${r.Occupation}"` : ""}${r.Employer ? `, employer "${r.Employer}"` : ""}.`,
      internal_key: key, metadata: { state: "IL", il_isbe_contributor_name: raw, il_isbe_city: r.City || null, il_isbe_state: r.State || null, il_isbe_zip: r.Zip || null, il_isbe_occupation: r.Occupation || null, il_isbe_employer: r.Employer || null,
        ...(payer ? { il_isbe_employer_payer_key: payer.key, employer_match: "employer field as filed (Illinois State Board of Elections); not a statement by the employer" } : {}) },
      ...(payer && payer.sectors ? { sectors: payer.sectors } : {}) }));
  }
  entityCache.set(key, id);
  return id;
}

function kindOf(r, upper) {
  if (r.FirstName) return "individual";
  if (r.D2Part === "2A" || /\bPAC\b|POLITICAL ACTION|COMMITTEE|\bFUND\b|CAUCUS|\bPARTY\b|CITIZENS FOR|FRIENDS OF/.test(upper)) return "pac";
  return "corporate";
}

async function loadCommittees() {
  const committees = new Map();
  for await (const r of tsvRows(path.join(DATA_DIR, "Committees.txt"))) committees.set(r.ID, r);
  const docs = new Map();
  for await (const r of tsvRows(path.join(DATA_DIR, "FiledDocs.txt"))) docs.set(r.ID, { name: r.DocName, archived: r.Archived === "True", begin: r.RptPdBegDate, end: r.RptPdEndDate });
  return { committees, docs };
}

async function selectRows(committees, docs) {
  const out = [];
  const counts = { scanned: 0, archived: 0, part_skipped: 0, before_since: 0, payer: 0, employer: 0, recipient_set: 0, counterweight: 0, payer_pac_receipts_skipped: 0, refunds_skipped: 0 };
  for await (const r of tsvRows(path.join(DATA_DIR, "Receipts.txt"))) {
    counts.scanned++;
    const date = (r.RcvDate || "").slice(0, 10);
    if (date < SINCE) { counts.before_since++; continue; }
    if (r.Archived === "True" || (docs.get(r.FiledDocID) || {}).archived) { counts.archived++; continue; }
    if (!KEEP_PARTS.has(r.D2Part)) { counts.part_skipped++; continue; }
    const amount = Number(r.Amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (/\b(REFUND|RETURN(ED)?|REBATE|REIMBURS)/i.test(r.Description || "")) { counts.refunds_skipped++; continue; }
    const name = contributorName(r); if (!name) continue;
    const upper = normName(name);
    const empUpper = normName(r.Employer || "");
    const politician = COM_TO_POLITICIAN.get(r.CommitteeID) || null;
    const payerByName = !r.FirstName ? payerFor(upper) : null;
    const payerByEmployer = politician && !payerByName && empUpper ? payerFor(empUpper) : null;
    const recipientName = normName((committees.get(r.CommitteeID) || {}).Name || "");
    if (payerByName && !payerByName.counterweight && payerFor(recipientName)) { counts.payer_pac_receipts_skipped++; continue; }
    let selection = null;
    if (payerByName) selection = payerByName.counterweight ? "counterweight" : "payer";
    else if (payerByEmployer && !payerByEmployer.counterweight) selection = "employer";
    else if (politician && amount >= RECIPIENT_FLOOR) selection = "recipient_set";
    if (!selection) continue;
    counts[selection]++;
    out.push({ r, date, amount, upper, politician, payer: payerByName || payerByEmployer, selection, doc: docs.get(r.FiledDocID) || null });
    if (counts.scanned % 1000000 === 0) console.log(`  ${counts.scanned.toLocaleString()} scanned`);
  }
  console.log(`selected ${out.length}: ${JSON.stringify(counts)}`);
  return out;
}

async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>il_isbe_row_key").filter("metadata->>source", "eq", "il_isbe").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.il_isbe_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function load(rows, committees) {
  const ingested = await loadIngestedKeys();
  if (ingested.size) console.log(`${ingested.size} il_isbe rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of rows) {
    const { r, date, amount, upper, politician, payer, selection, doc } = s;
    const rowKey = `isbe:${r.ID}`;
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const kind = kindOf(r, upper);
    const recipientId = politician ? await ensurePolitician(politician) : await ensureCommittee(r.CommitteeID, committees);
    let donorId;
    if (selection === "payer" || selection === "counterweight") donorId = await ensurePayerEntity(payer, kind !== "pac" && payer.pac_only, contributorName(r));
    else donorId = await ensureContributor(r, kind, selection === "employer" ? payer : null);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const info = committees.get(r.CommitteeID) || {};
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: kind === "pac" ? "pac" : kind === "corporate" ? "corporate" : "individual",
      source_url: `${COMMITTEE_URL}${r.CommitteeID}`,
      metadata: {
        source: "il_isbe", state: "IL", methodology_label: METHOD_LABEL, reported_by: "recipient", il_isbe_row_key: rowKey, selection,
        il_isbe_receipt_id: Number(r.ID), il_isbe_filed_doc_id: Number(r.FiledDocID), il_isbe_report: doc ? doc.name : null,
        il_isbe_committee_id: r.CommitteeID, il_isbe_committee_name: info.Name || null, il_isbe_d2_part: r.D2Part || null,
        ...(politician ? { il_isbe_candidate: politician.name } : {}),
        il_isbe_contributor_name: contributorName(r), il_isbe_city: r.City || null, il_isbe_state: r.State || null, il_isbe_zip: r.Zip || null,
        il_isbe_occupation: r.Occupation || null, il_isbe_employer: r.Employer || null,
        ...(r.Description ? { il_isbe_description: r.Description.slice(0, 200) } : {}),
        ...(r.D2Part === "5A" ? { il_isbe_in_kind: true } : {}),
        ...(payer ? { payer_key: payer.key, payer_match: selection === "employer" ? "employer field as filed" : "contributor name pattern (scripts/ingest/il-isbe-payers.js)" } : {}),
        year: Number(date.slice(0, 4)), ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    const outcome = await withRetry("insertDonation", () => insertDonationDeduped(donation));
    counts[outcome] = (counts[outcome] || 0) + 1;
    if (n % 500 === 0) console.log(`  ${n.toLocaleString()} rows: ${JSON.stringify(counts)}`);
  }
  console.log(`load: ${JSON.stringify(counts)}`);
  return counts;
}

function fmt(n) { return "$" + Math.round(n).toLocaleString(); }
async function reconcile(rows) {
  let flat;
  if (RECONCILE_ONLY) {
    flat = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("donations").select("amount, metadata").filter("metadata->>source", "eq", "il_isbe").order("id").range(from, from + 999);
      if (error) throw error;
      for (const d of data || []) flat.push({ amount: Number(d.amount), payer_key: d.metadata.payer_key || null, selection: d.metadata.selection, candidate: d.metadata.il_isbe_candidate || null });
      if (!data || data.length < 1000) break;
    }
  } else flat = rows.map((s) => ({ amount: s.amount, payer_key: s.payer ? s.payer.key : null, selection: s.selection, candidate: s.politician ? s.politician.name : null }));
  console.log(`\n=== Payer set to the politician set since ${SINCE} ===`);
  for (const p of POLITICIANS) {
    const by = {};
    for (const r of flat) if (r.candidate === p.name && r.payer_key) by[r.payer_key] = (by[r.payer_key] || 0) + r.amount;
    console.log(`${p.name}: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(", ") || "$0 from the payer set"}`);
  }
  console.log(`\n=== Payer totals to all Illinois committees since ${SINCE} (name matches; employer matches for the politician set only) ===`);
  const by = {};
  for (const r of flat) if (r.payer_key) { by[r.payer_key] = by[r.payer_key] || { n: 0, amt: 0 }; by[r.payer_key].n++; by[r.payer_key].amt += r.amount; }
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);
}

async function main() {
  if (!RECONCILE_ONLY && !DATA_DIR) { console.error("--data-dir is required"); process.exit(1); }
  console.log(`Illinois ISBE contributions${DRY ? " [DRY RUN]" : ""} from ${SINCE}; politician-set floor $${RECIPIENT_FLOOR}; data ${DATA_DIR}`);
  let rows = [];
  if (!RECONCILE_ONLY) {
    const { committees, docs } = await loadCommittees();
    console.log(`${committees.size} committees, ${docs.size} filed documents`);
    rows = await selectRows(committees, docs);
    await load(rows, committees);
  }
  await reconcile(rows);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
