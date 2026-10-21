// scripts/ingest/mn-cfb-contributions.js
//
// Minnesota state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the data center payer set (Xcel Energy, ALLETE /
// Minnesota Power, Great River Energy and Otter Tail through their PACs, and
// the hyperscalers' employees) to Minnesota committees, and every large
// contribution to the governor, legislative leaders and the HF 16 authors,
// from 2023 on.
//
// SOURCE. The Minnesota Campaign Finance and Public Disclosure Board's data
// downloads (https://cfb.mn.gov/reports-and-data/self-help/data-downloads/campaign-finance/;
// no login, no bot wall; checked 2026-10-21), CSV, 2015 to present:
//   contributions.csv  "All - Itemized Contributions Received Of Over $200"
//     Recipient reg num, Recipient, Recipient type (PCC candidate committee,
//     PTU party unit, PCF committee or fund), Amount, Receipt date,
//     Contributor, Contrib Reg Num, Contrib type, Receipt type, In kind?,
//     Contrib zip, Contrib Employer name.
//   expenditures.csv   "All - Itemized General Expenditures and Contributions
//     Made Of Over $200" (the payer PACs' own side, for the reconcile).
// Download both OUTSIDE the repo and pass the folder as --data-dir. The files
// carry the current version of each report (amendments replace), but no
// transaction id, so the row key is a hash of recipient, date, contributor,
// contributor registration, amount and receipt type, plus a running count for
// identical lines (two equal cheques on one day are two rows).
//
// WHAT IS KEPT (all contributions are reported by the recipient):
//   1. Payer rows: the contributor's registration number or name matches a
//      PAYERS entry, to any committee that is not itself a payer committee.
//   2. Employer rows: the employer matches a PAYERS pattern, only for
//      committees in the POLITICIANS set.
//   3. Politician-set rows: every contribution of --recipient-floor (default
//      $10,000) or more to the POLITICIANS set.
// Receipt type Contribution (cash and in-kind) dated on or after --since
// (default 2023-01-01); loans and other receipts are skipped. Only gifts over
// $200 are itemized, so small gifts are not in the file.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.mn_cfb_row_key. Entities are keyed mn_cfb_candidate:<slug>,
// mn_cfb_committee:<reg num>, mn_cfb_payer:<key>,
// mn_cfb_contributor:<type>:<NAME>|<ZIP>; a committee is mapped to a person
// only through POLITICIANS.
//
// Usage:
//   node scripts/ingest/mn-cfb-contributions.js --data-dir <dir> --dry-run
//   node scripts/ingest/mn-cfb-contributions.js --data-dir <dir>
//   node scripts/ingest/mn-cfb-contributions.js --reconcile-only --data-dir <dir>

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { supabase, upsertEntity, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const DATA_DIR = argVal("--data-dir", null);
const SINCE = argVal("--since", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "10000"));
const INGESTED_AT = new Date().toISOString();
const ENTITY_URL = "https://cfb.mn.gov/reports-and-data/viewers/campaign-finance/candidates/";
const COMMITTEE_URL = "https://cfb.mn.gov/reports-and-data/viewers/campaign-finance/committees/";
const METHOD_LABEL = "Minnesota state campaign contributions (Campaign Finance Board itemized contributions over $200, reported by recipient)";

const POLITICIANS = require("./mn-cfb-politicians.json");
const REG_TO_POLITICIAN = new Map();
for (const p of POLITICIANS) for (const c of p.committees) REG_TO_POLITICIAN.set(String(c), p);

const PAYERS = require("./mn-cfb-payers.js");
const REG_TO_PAYER = new Map();
for (const p of PAYERS) for (const r of p.regs || []) REG_TO_PAYER.set(String(r), p);
function payerFor(upper) { for (const p of PAYERS) if (p.test(upper)) return p; return null; }

// Line-based CSV reader, as in la-ethics-contributions.js: a line with an odd
// number of quotes is joined with the next (up to five) before parsing.
async function* csvRows(file, encoding = "utf8") {
  const readline = require("readline");
  const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding, highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  let header = null, pending = null, pendingLines = 0, first = true;
  const quoteCount = (s) => (s.match(/"/g) || []).length;
  const parseLine = (line) => {
    if (!line.includes('"')) return line.split(",");
    const out = []; let field = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQ) { if (c === '"') { if (line[i + 1] === '"') { field += '"'; i++; } else inQ = false; } else field += c; }
      else if (c === '"') inQ = true;
      else if (c === ",") { out.push(field); field = ""; }
      else field += c;
    }
    out.push(field);
    return out;
  };
  for await (let line of rl) {
    if (first) { line = line.replace(/^﻿/, ""); first = false; }
    if (pending !== null) { line = pending + "\n" + line; pending = null; }
    if (quoteCount(line) % 2 === 1) {
      if (pendingLines < 5) { pending = line; pendingLines++; continue; }
      line = line.replace(/"/g, "");
    }
    pendingLines = 0;
    let fields = parseLine(line);
    if (!header) { header = fields.map((h) => h.trim()); continue; }
    if (fields.length !== header.length) {
      const naive = line.replace(/"/g, "").split(",");
      if (naive.length === header.length) fields = naive; else continue;
    }
    yield Object.fromEntries(header.map((h, k) => [h, (fields[k] || "").trim()]));
  }
}

function normName(s) { return String(s).toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9& ]+/g, " ").replace(/\s+/g, " ").trim(); }
function titleCase(s) {
  return String(s).toLowerCase().replace(/(^|[\s\-'’.(])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase())
    .replace(/\b(Llc|Lp|Inc|Pac|Ii|Iii|Iv|Cpa|Dfl|Gop)\b\.?/g, (m) => m.toUpperCase());
}
// CFB writes individuals as "Last, First"; organizations as filed.
function displayName(r) {
  const raw = r.Contributor || "";
  if (r["Contrib type"] !== "Individual") return raw;
  const m = raw.match(/^([^,]+),\s*(.+)$/);
  return m ? `${m[2]} ${m[1]}` : raw;
}
function isIndividual(r) { return /^(Individual|Self)$/i.test(r["Contrib type"] || ""); }
function kindOf(r) {
  if (isIndividual(r)) return "individual";
  if (r["Contrib Reg Num"] || /Committee|Fund|Party/i.test(r["Contrib type"] || "")) return "pac";
  return "corporate";
}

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
  const key = `mn_cfb_candidate:${p.slug}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (p.entity_id) { id = p.entity_id; await patchEntity(id, { internal_key_alias_mn: key }, { mn_cfb_committees: p.committees, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(p.name, "person", "Minnesota"), type: "person",
    description: `${p.office} (${p.party}); committees ${p.committee_names.join("; ")} (CFB ${p.committees.join(", ")}).`, internal_key: key,
    external_ids: { mn_cfb_committee_ids: p.committees.join(",") }, metadata: { state: "MN", mn_cfb_committees: p.committees, mn_cfb_office: p.office, mn_cfb_party: p.party, data_center_study: true } }));
  entityCache.set(key, id);
  return id;
}
async function ensureCommittee(reg, rawName, recipType) {
  const key = `mn_cfb_committee:${reg}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  const name = /[a-z]/.test(rawName) ? rawName : titleCase(rawName);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(name || `Minnesota committee ${reg}`, "pac", "Minnesota"), type: "pac",
    description: `Minnesota political committee ${reg} (Campaign Finance Board)${recipType ? `, type ${recipType}` : ""}; name as filed: ${rawName}.`,
    internal_key: key, metadata: { state: "MN", mn_cfb_reg_num: reg, mn_cfb_committee_name: rawName, mn_cfb_recipient_type: recipType || null } }));
  entityCache.set(key, id);
  return id;
}
async function ensurePayerEntity(p, asOrg, rawName) {
  if (p.counterweight) {
    const key = `mn_cfb_payer:${p.key}:${normName(rawName)}`;
    if (entityCache.has(key)) return entityCache.get(key);
    const existing = await findByKey(key);
    const id = existing ? existing.id : DRY ? `dry:${key}` : await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(titleCase(rawName), "pac", "Minnesota"), type: "pac",
      description: `Local committee opposing a data center, as named in Minnesota filings: ${rawName}.`, internal_key: key, metadata: { state: "MN", study_role: "data_center_counterweight", data_center_study: true } }));
    entityCache.set(key, id);
    return id;
  }
  const spec = asOrg && p.org ? p.org : p;
  const key = `mn_cfb_payer:${spec.key}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (spec.entity_id) { id = spec.entity_id; await patchEntity(id, { internal_key_alias_mn: key }, { mn_cfb_payer_key: spec.key, data_center_study: true }); }
  else if (DRY) id = `dry:${key}`;
  else id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(spec.name, spec.type, "Minnesota filings"), type: spec.type, description: spec.description || null, internal_key: key, metadata: { mn_cfb_payer_key: spec.key, study_role: "data_center_payer", data_center_study: true }, sectors: spec.sectors }));
  entityCache.set(key, id);
  return id;
}
async function ensureContributor(r, kind, payer) {
  const raw = displayName(r);
  const type = kind === "pac" ? "pac" : kind === "corporate" ? "organization" : "person";
  const key = r["Contrib Reg Num"] && type === "pac" ? `mn_cfb_committee:${r["Contrib Reg Num"]}` : `mn_cfb_contributor:${type}:${normName(raw)}|${String(r["Contrib zip"] || "").slice(0, 5)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const existing = await findByKey(key);
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const display = type === "person" ? titleCase(raw) : (/[a-z]/.test(raw) ? raw : titleCase(raw));
    id = await withRetry("upsertEntity", async () => upsertEntity({ name: await uniqueName(display, type, "Minnesota filings"), type,
      description: `Minnesota campaign contributor as named in Campaign Finance Board filings${r["Contrib zip"] ? `, ZIP ${r["Contrib zip"]}` : ""}${r["Contrib Employer name"] ? `; employer "${r["Contrib Employer name"]}"` : ""}.`,
      internal_key: key, metadata: { state: "MN", mn_cfb_contributor_name: r.Contributor, mn_cfb_contrib_type: r["Contrib type"] || null, mn_cfb_zip: r["Contrib zip"] || null, mn_cfb_employer: r["Contrib Employer name"] || null,
        ...(r["Contrib Reg Num"] ? { mn_cfb_reg_num: r["Contrib Reg Num"] } : {}),
        ...(payer ? { mn_cfb_employer_payer_key: payer.key, employer_match: "employer field as filed (Minnesota Campaign Finance Board); not a statement by the employer" } : {}) },
      ...(payer && payer.sectors ? { sectors: payer.sectors } : {}) }));
  }
  entityCache.set(key, id);
  return id;
}

async function selectRows() {
  const out = [];
  const counts = { scanned: 0, before_since: 0, not_contribution: 0, payer: 0, employer: 0, recipient_set: 0, counterweight: 0, payer_committee_receipts_skipped: 0 };
  const seen = new Map();
  for await (const r of csvRows(path.join(DATA_DIR, "contributions.csv"))) {
    counts.scanned++;
    const date = (r["Receipt date"] || "").slice(0, 10);
    if (date < SINCE) { counts.before_since++; continue; }
    if (!/^Contribution$/i.test(r["Receipt type"] || "")) { counts.not_contribution++; continue; }
    const amount = Number(r.Amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const base = [r["Recipient reg num"], date, normName(r.Contributor), r["Contrib Reg Num"], amount.toFixed(2), r["Receipt type"], r["In kind?"]].join("|");
    const n = (seen.get(base) || 0) + 1; seen.set(base, n);
    const rowKey = "cfb:" + crypto.createHash("sha1").update(`${base}|${n}`).digest("hex").slice(0, 24);
    const upper = normName(r.Contributor);
    const politician = REG_TO_POLITICIAN.get(r["Recipient reg num"]) || null;
    const payerByReg = REG_TO_PAYER.get(r["Contrib Reg Num"]) || null;
    const payerByName = payerByReg || (!isIndividual(r) ? payerFor(upper) : null);
    const empUpper = normName(r["Contrib Employer name"] || "");
    const payerByEmployer = politician && !payerByName && isIndividual(r) && empUpper ? payerFor(empUpper) : null;
    if (payerByName && !payerByName.counterweight && REG_TO_PAYER.has(r["Recipient reg num"])) { counts.payer_committee_receipts_skipped++; continue; }
    let selection = null;
    if (payerByName) selection = payerByName.counterweight ? "counterweight" : "payer";
    else if (payerByEmployer && !payerByEmployer.counterweight) selection = "employer";
    else if (politician && amount >= RECIPIENT_FLOOR) selection = "recipient_set";
    if (!selection) continue;
    counts[selection]++;
    out.push({ r, date, amount, rowKey, politician, payer: payerByName || payerByEmployer, selection });
  }
  console.log(`selected ${out.length}: ${JSON.stringify(counts)}`);
  return out;
}

async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("metadata->>mn_cfb_row_key").filter("metadata->>source", "eq", "mn_cfb").order("id").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(d.mn_cfb_row_key);
    if (!data || data.length < 1000) break;
  }
  return keys;
}

async function load(rows) {
  const ingested = await loadIngestedKeys();
  if (ingested.size) console.log(`${ingested.size} mn_cfb rows already in the database`);
  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  let n = 0;
  for (const s of rows) {
    const { r, date, amount, rowKey, politician, payer, selection } = s;
    n++;
    if (ingested.has(rowKey)) { counts.duplicate++; continue; }
    const kind = kindOf(r);
    const reg = r["Recipient reg num"];
    const recipientId = politician ? await ensurePolitician(politician) : await ensureCommittee(reg, r.Recipient || "", r["Recipient type"]);
    let donorId;
    if (selection === "payer" || selection === "counterweight") donorId = await ensurePayerEntity(payer, kind !== "pac" && payer.pac_only, r.Contributor);
    else donorId = await ensureContributor(r, kind, selection === "employer" ? payer : null);
    if (!donorId || !recipientId) { counts.skipped++; continue; }
    const donation = {
      donor_id: donorId, recipient_id: recipientId, amount, date, cycle: null,
      type: kind === "pac" ? "pac" : kind === "corporate" ? "corporate" : "individual",
      source_url: `${r["Recipient type"] === "PCC" ? ENTITY_URL : COMMITTEE_URL}${reg}/`,
      metadata: {
        source: "mn_cfb", state: "MN", methodology_label: METHOD_LABEL, reported_by: "recipient", mn_cfb_row_key: rowKey, selection,
        mn_cfb_recipient_reg_num: reg, mn_cfb_recipient_name: r.Recipient || null, mn_cfb_recipient_type: r["Recipient type"] || null, mn_cfb_recipient_subtype: r["Recipient subtype"] || null,
        ...(politician ? { mn_cfb_candidate: politician.name } : {}),
        mn_cfb_contributor_name: r.Contributor, mn_cfb_contrib_reg_num: r["Contrib Reg Num"] || null, mn_cfb_contrib_type: r["Contrib type"] || null,
        mn_cfb_zip: r["Contrib zip"] || null, mn_cfb_employer: r["Contrib Employer name"] || null,
        ...(/^Yes$/i.test(r["In kind?"] || "") ? { mn_cfb_in_kind: true, mn_cfb_in_kind_descr: (r["In-kind descr"] || "").slice(0, 200) || null } : {}),
        ...(payer ? { payer_key: payer.key, payer_match: selection === "employer" ? "employer field as filed" : REG_TO_PAYER.has(r["Contrib Reg Num"]) ? "contributor CFB registration number (scripts/ingest/mn-cfb-payers.js)" : "contributor name pattern (scripts/ingest/mn-cfb-payers.js)" } : {}),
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
  const flat = rows.map((s) => ({ amount: s.amount, payer_key: s.payer ? s.payer.key : null, selection: s.selection, candidate: s.politician ? s.politician.name : null }));
  console.log(`\n=== Payer set to the politician set since ${SINCE} (payer rows; employer rows in brackets) ===`);
  for (const p of POLITICIANS) {
    const by = {}, emp = {};
    for (const r of flat) if (r.candidate === p.name && r.payer_key) { const t = r.selection === "employer" ? emp : by; t[r.payer_key] = (t[r.payer_key] || 0) + r.amount; }
    const fmtMap = (m) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${fmt(v)}`).join(", ");
    console.log(`${p.name}: ${fmtMap(by) || "$0 from the payer set"}${Object.keys(emp).length ? ` [employees: ${fmtMap(emp)}]` : ""}`);
  }
  console.log(`\n=== Payer totals to all Minnesota committees since ${SINCE} (payer rows only) ===`);
  const by = {};
  for (const r of flat) if (r.payer_key && r.selection === "payer") { by[r.payer_key] = by[r.payer_key] || { n: 0, amt: 0 }; by[r.payer_key].n++; by[r.payer_key].amt += r.amount; }
  for (const [k, v] of Object.entries(by).sort((a, b) => b[1].amt - a[1].amt)) console.log(`  ${k}: ${v.n} rows, ${fmt(v.amt)}`);

  // A payer PAC files its own gifts as expenditures of type Contribution, with
  // the recipient's registration number as "Affected committee reg num"; the
  // recipient files the same gift as a contribution. Match gift by gift: same
  // recipient, same amount, dates within 60 days.
  const regs = [...REG_TO_PAYER.keys()];
  const exp = [];
  for await (const e of csvRows(path.join(DATA_DIR, "expenditures.csv"))) {
    if (!regs.includes(e["Committee reg num"]) || !/^Contribution$/i.test(e.Type || "") || (e.Date || "") < SINCE) continue;
    exp.push(e);
  }
  for (const reg of regs) {
    const p = REG_TO_PAYER.get(reg);
    const mine = exp.filter((e) => e["Committee reg num"] === reg);
    if (!mine.length) continue;
    const total = mine.reduce((a, e) => a + Number(e.Amount), 0);
    const rec = rows.filter((s) => s.selection === "payer" && s.payer.key === p.key).map((s) => ({ reg: s.r["Recipient reg num"], amount: s.amount, t: Date.parse(s.date) }));
    const used = new Set(); const missing = [];
    for (const e of mine) {
      const t = Date.parse(e.Date), amt = Number(e.Amount), to = e["Affected committee reg num"];
      let best = -1, gap = Infinity;
      rec.forEach((r, i) => { const g = Math.abs(r.t - t) / 86400000; if (!used.has(i) && r.reg === to && r.amount === amt && g <= 60 && g < gap) { best = i; gap = g; } });
      if (best >= 0) used.add(best); else missing.push(e);
    }
    const found = total - missing.reduce((a, e) => a + Number(e.Amount), 0);
    console.log(`\n${p.key} (CFB ${reg}): its own reports list ${mine.length} contributions, ${fmt(total)}; found on the recipients' reports ${mine.length - missing.length} (${fmt(found)}, ${(100 * found / total).toFixed(1)}%); recipient-reported rows not on its reports: ${rec.length - used.size}`);
    for (const e of missing.slice(0, 12)) console.log(`  not found: ${e.Date} ${fmt(Number(e.Amount))} ${e["Vendor name"]} (${e["Affected committee reg num"] || "no reg"})`);
  }
}

async function main() {
  if (!DATA_DIR) { console.error("--data-dir is required"); process.exit(1); }
  console.log(`Minnesota CFB contributions${DRY ? " [DRY RUN]" : ""} from ${SINCE}; politician-set floor $${RECIPIENT_FLOOR}; data ${DATA_DIR}`);
  const rows = await selectRows();
  if (!RECONCILE_ONLY) await load(rows);
  await reconcile(rows);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
