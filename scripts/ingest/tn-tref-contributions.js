// scripts/ingest/tn-tref-contributions.js
//
// Tennessee state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): xAI, Tesla and SpaceX committees and
// executives, TVA-related committees and employees (TVA itself may not
// give), Memphis Light, Gas and Water employees, the Data Center Coalition,
// the hyperscalers and Oracle, giving to Tennessee candidates and
// committees from 2023 on, plus every contribution of --recipient-floor or
// more to the HB 1847 / SB 2128 (2026) politicians.
//
// SOURCE. The Tennessee Registry of Election Finance's Online Campaign
// Finance system (https://apps.tn.gov/tncamp/). The public search is a
// Spring/displaytag form (probed 2026-10-14; no challenge, no login):
//
//   GET  https://apps.tn.gov/tncamp/public/cesearch.htm        (sets JSESSIONID)
//   POST https://apps.tn.gov/tncamp/public/cesearch.htm
//        searchType=contributions&toType=both&fromCandidate=true&fromPAC=true
//        &fromIndividual=true&fromOrganization=true&yearSelection=<report year>
//        &contributorName=<substring>|employer=<substring>|recipientName=<substring>
//        &typeOf=all&amountSelection=greater&amountDollars=<n>&amountCents=
//        &typeField=true&adjustmentField=true&amountField=true&dateField=true
//        &electionYearField=true&reportNameField=true&recipientNameField=true
//        &contributorNameField=true&contributorAddressField=true
//        &contributorOccupationField=true&contributorEmployerField=true
//        &descriptionField=true&candidatePACNameField=true&_continue=Continue
//        -> 302 to /tncamp/public/ceresults.htm (results live in the session)
//   GET  https://apps.tn.gov/tncamp/public/ceresults.htm?d-1341904-p=<page>
//        50 rows a page; each row's "Report Name" cell links to the filed
//        report, /tncamp/search/pub/report_full.htm?reportId=<id>, which is
//        the per-row citation. (…?d-1341904-e=1&6578706f7274=1 exports the
//        same rows as CSV without the report ids, so the HTML is parsed.)
//
// Every text filter is a case-insensitive substring ("XAI" matches
// "NEXAIR"), so results are re-checked against a regex here. yearSelection
// is the REPORT year, so each query runs once per year 2023-2026.
//
// WHAT IS PULLED.
//   1. Payer committees and corporations, every recipient (Tennessee lets
//      corporations give to candidates; Amazon, Google and Oracle give from
//      the treasury through registered "organization" filers).
//   2. Employees by employer field, every recipient (xAI, Tesla, SpaceX,
//      TVA, MLGW, the hyperscalers; rows are small).
//   3. Every contribution of --recipient-floor ($2,500) or more to a study
//      recipient (recipientName queried by surname, since a value with a
//      comma returns the form again; the exact "LAST, FIRST" is matched here).
// A corporate filer's own report lists its gifts as receipts to itself
// (recipient = contributor = "AMAZON.COM SERVICES LLC"); those payer-side
// summary rows are skipped and the recipient-side rows are kept, so the
// money is counted once.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.tn_tref_row_key:
//   donor_id      an existing FEC row for a federal PAC (SpaceX PAC
//                 C00411116, Google NetPAC, Microsoft, Meta, Oracle), a new
//                 organisation row for a corporate giver
//                 (tn_tref_contributor:<slug>), a person row for an employee
//                 (tn_tref_contributor:<slug name>|<slug employer>), or a
//                 person / organisation row for a recipient-set donor.
//   recipient_id  a person row for a candidate (tn_tref_candidate:<slug>;
//                 the Registry names candidate recipients "LAST, FIRST"),
//                 else a pac row for the committee (tn_tref_committee:<slug>).
//   type          'pac' / 'corporate' / 'individual'
//   metadata      source = 'tn_tref', methodology_label, the row fields, the
//                 report id and year, the query.
//
// Usage:
//   node scripts/ingest/tn-tref-contributions.js --dry-run
//   node scripts/ingest/tn-tref-contributions.js
//   node scripts/ingest/tn-tref-contributions.js --cache-dir /tmp/tn-tref --years 2023,2024,2025,2026 --recipient-floor 2500

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { supabase, sleep, upsertEntity, upsertRelationship, insertDonationDeduped, refreshHomepageStatsCache } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "tn-tref-cache"));
// Default: 2023 through the current year, so a scheduled run picks up a new
// report year without an edit here.
const DEFAULT_YEARS = Array.from({ length: new Date().getUTCFullYear() - 2022 }, (_, i) => String(2023 + i)).join(",");
const YEARS = argVal("--years", DEFAULT_YEARS).split(",").map((s) => s.trim()).filter(Boolean);
const DELAY_MS = Number(argVal("--delay-ms", "700"));
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "2500"));
const DATE_FROM = argVal("--date-from", "2023-01-01");
const INGESTED_AT = new Date().toISOString();
const BASE = "https://apps.tn.gov";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const METHOD_LABEL = "Tennessee state campaign contributions (Registry of Election Finance, reported by recipient)";
const REPORT_URL = (id) => `${BASE}/tncamp/search/pub/report_full.htm?reportId=${id}`;

// Committee and corporate contributors: query substring -> regex on the
// contributor name as filed -> entity.
const PAYERS = [
  { query: "XAI", re: /^x\.?ai\b|^xai\b/i, key: "xai", internal_key: "tn_tref_contributor:xai", name: "xAI Corp. (Tennessee filer)", type: "organization", sectors: ["tech_ai"], sponsor: "xAI", description: "xAI as it would file with the Tennessee Registry of Election Finance." },
  { query: "X.AI", re: /^x\.?ai\b/i, key: "xai", alias_of: "xai" },
  { query: "TESLA", re: /^tesla\b/i, key: "tesla", internal_key: "tn_tref_contributor:tesla", name: "Tesla, Inc. (Tennessee filer)", type: "organization", sectors: ["tech_ai"], sponsor: "Tesla", description: "Tesla as it would file with the Tennessee Registry of Election Finance." },
  { query: "SPACE EXPLORATION", re: /^space exploration technologies/i, key: "spacex_pac", internal_key: "fec_committee:C00411116", fec_id: "C00411116", name: "SPACE EXPLORATION TECHNOLOGIES CORP PAC", type: "pac", sectors: ["tech_ai"], sponsor: "SpaceX", description: "SpaceX's federal PAC (FEC C00411116), which also gives to Tennessee committees." },
  { query: "SPACEX", re: /^spacex\b/i, key: "spacex_pac", alias_of: "spacex_pac" },
  { query: "DATA CENTER", re: /data center coalition/i, key: "data_center_coalition", internal_key: "tn_tref_contributor:data-center-coalition", name: "Data Center Coalition (Tennessee filer)", type: "pac", sectors: ["tech_ai"], sponsor: "Data Center Coalition", description: "The Data Center Coalition as it files with the Tennessee Registry of Election Finance." },
  { query: "MICROSOFT", re: /^microsoft/i, key: "microsoft", internal_key: "fec_committee:C00227546", fec_id: "C00227546", name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"], sponsor: "Microsoft", description: "Microsoft's federal PAC (FEC C00227546)." },
  { query: "GOOGLE", re: /^google\b|^alphabet\b/i, key: "google", internal_key: "tn_tref_contributor:google-client-services-llc", name: "Google Client Services LLC (Tennessee corporate filer)", type: "organization", sectors: ["tech_ai"], sponsor: "Google", description: "Google's Tennessee corporate political filer (Google Client Services LLC, 1600 Amphitheatre Parkway), giving treasury money to Tennessee candidates and leadership PACs as Tennessee law allows." },
  { query: "AMAZON", re: /^amazon(\.com)?( services| com services)?( llc)?$|^amazon\.com services llc/i, key: "amazon", internal_key: "tn_tref_contributor:amazon-com-services-llc", name: "Amazon.com Services LLC (Tennessee corporate filer)", type: "organization", sectors: ["tech_ai"], sponsor: "Amazon", description: "Amazon's Tennessee corporate political filer (Amazon.com Services LLC, 601 New Jersey Avenue NW), giving treasury money to Tennessee candidates, caucuses and PACs as Tennessee law allows." },
  { query: "META PLATFORMS", re: /^meta platforms|^facebook/i, key: "meta", internal_key: "pac_meta", fec_id: "C00502906", name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], sponsor: "Meta", description: "Meta's federal PAC (FEC C00502906)." },
  { query: "ORACLE", re: /^oracle\b/i, key: "oracle", internal_key: "fec_committee:C00323048", fec_id: "C00323048", name: "ORACLE AMERICA, INC. POLITICAL ACTION COMMITTEE (ORACLE PAC)", type: "pac", sectors: ["tech_ai"], sponsor: "Oracle", description: "Oracle's federal PAC (FEC C00323048)." },
  { query: "TENNESSEE VALLEY", re: /^tennessee valley authority|^tva\b.*(pac|employee)/i, key: "tva", internal_key: "tn_tref_contributor:tva-related", name: "TVA-related committee (Tennessee filer)", type: "pac", sectors: ["utilities"], sponsor: "Tennessee Valley Authority", description: "A committee filing under the Tennessee Valley Authority's name with the Tennessee Registry of Election Finance (TVA itself, a federal corporation, may not contribute)." },
];
// Employees by employer field (every recipient).
const EMPLOYERS = [
  { query: "XAI", re: /^x\.?ai\b|^xai\b|\bxai corp/i, sponsor: "xAI", sectors: ["tech_ai"] },
  { query: "X.AI", re: /^x\.ai\b/i, sponsor: "xAI", sectors: ["tech_ai"] },
  { query: "TESLA", re: /^tesla\b/i, sponsor: "Tesla", sectors: ["tech_ai"] },
  { query: "SPACEX", re: /^spacex\b|space exploration tech/i, sponsor: "SpaceX", sectors: ["tech_ai"] },
  { query: "SPACE EXPLORATION", re: /space exploration tech/i, sponsor: "SpaceX", sectors: ["tech_ai"] },
  { query: "TENNESSEE VALLEY AUTHORITY", re: /tennessee valley authority/i, sponsor: "Tennessee Valley Authority", sectors: ["utilities"] },
  { query: "TVA", re: /^tva$|^tva\b[ -]|\(tva\)/i, sponsor: "Tennessee Valley Authority", sectors: ["utilities"] },
  { query: "MEMPHIS LIGHT", re: /memphis light/i, sponsor: "Memphis Light, Gas and Water", sectors: ["utilities"] },
  { query: "MLGW", re: /^mlgw\b|\bmlgw\b/i, sponsor: "Memphis Light, Gas and Water", sectors: ["utilities"] },
  { query: "MICROSOFT", re: /microsoft/i, sponsor: "Microsoft", sectors: ["tech_ai"] },
  { query: "GOOGLE", re: /google|alphabet/i, sponsor: "Google", sectors: ["tech_ai"] },
  { query: "AMAZON", re: /amazon|\baws\b/i, sponsor: "Amazon", sectors: ["tech_ai"] },
  { query: "META PLATFORMS", re: /meta platforms|^meta$|facebook/i, sponsor: "Meta", sectors: ["tech_ai"] },
  { query: "ORACLE", re: /^oracle\b/i, sponsor: "Oracle", sectors: ["tech_ai"] },
  { query: "DATA CENTER", re: /data center/i, sponsor: "data center industry (employer field)", sectors: ["tech_ai"] },
];
// Study recipients: recipientName as the Registry spells candidates
// ("LAST, FIRST"; a suffix sits in the middle, "HICKS, JR., GARY") -> the person. Roles from capitol.tn.gov, read 2026-10-14.
const STUDY_RECIPIENTS = [
  { recipient: "TAYLOR, BRENT", candidate: "Brent Taylor", role: "Tennessee Senate District 31 (R-Memphis); prime sponsor of SB 2128, the Senate companion of HB 1847 (Pub. Ch. 961, 2026)" },
  { recipient: "BUTLER, ED", candidate: "Ed Butler", role: "Tennessee House District 41 (R-Rickman); prime sponsor of HB 1847 (Pub. Ch. 961, 2026)" },
  { recipient: "LEE, BILL", candidate: "Bill Lee", role: "Governor of Tennessee (R); signed HB 1847 on May 7, 2026" },
  { recipient: "BAILEY, PAUL", candidate: "Paul Bailey", role: "Tennessee Senate District 15 (R); chair, Senate Commerce and Labor Committee, which advanced SB 2128 9-0 on April 7, 2026" },
  { recipient: "VAUGHAN, KEVIN", candidate: "Kevin Vaughan", role: "Tennessee House District 95 (R); chair, House Commerce Committee, which advanced HB 1847" },
  { recipient: "WATSON, BO", candidate: "Bo Watson", role: "Tennessee Senate District 11 (R); chair, Senate Finance, Ways and Means, which advanced SB 2128 10-1 on April 21, 2026" },
  { recipient: "HICKS, JR., GARY", candidate: "Gary Hicks", role: "Tennessee House District 9 (R); chair, House Finance, Ways and Means" },
  { recipient: "MCNALLY, RANDY", candidate: "Randy McNally", role: "Lieutenant Governor and Speaker of the Tennessee Senate (R)" },
  { recipient: "SEXTON, CAMERON", candidate: "Cameron Sexton", role: "Speaker of the Tennessee House (R)" },
  { recipient: "LAMBERTH, II, WILLIAM G.", candidate: "William Lamberth", role: "Tennessee House Majority Leader (R)" },
];

// ---------------------------------------------------------------------------
// HTTP: one session per query
// ---------------------------------------------------------------------------
function cookieFrom(res) {
  const sc = res.headers.get("set-cookie") || "";
  const m = sc.match(/JSESSIONID=[^;]+/);
  return m ? m[0] : "";
}
async function search(year, filter) {
  const file = path.join(CACHE_DIR, crypto.createHash("sha1").update(JSON.stringify([year, filter])).digest("hex").slice(0, 24) + ".json");
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const r0 = await fetch(`${BASE}/tncamp/public/cesearch.htm`, { headers: { "User-Agent": UA }, redirect: "manual" });
  let cookie = cookieFrom(r0);
  const params = new URLSearchParams({
    searchType: "contributions", toType: "both", fromCandidate: "true", fromPAC: "true", fromIndividual: "true", fromOrganization: "true",
    yearSelection: String(year), recipientName: filter.recipient || "", contributorName: filter.contributor || "", employer: filter.employer || "",
    occupation: "", zipCode: "", typeOf: "all", amountSelection: filter.minAmount ? "greater" : "equal", amountDollars: filter.minAmount ? String(filter.minAmount - 1) : "", amountCents: filter.minAmount ? "99" : "",
    typeField: "true", adjustmentField: "true", amountField: "true", dateField: "true", electionYearField: "true", reportNameField: "true",
    recipientNameField: "true", contributorNameField: "true", contributorAddressField: "true", contributorOccupationField: "true",
    contributorEmployerField: "true", descriptionField: "true", candidatePACNameField: "true", _continue: "Continue",
  });
  const r1 = await fetch(`${BASE}/tncamp/public/cesearch.htm`, { method: "POST", redirect: "manual", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", Referer: `${BASE}/tncamp/public/cesearch.htm`, ...(cookie ? { Cookie: cookie } : {}) }, body: params.toString() });
  cookie = cookieFrom(r1) || cookie;
  const rows = [];
  let resultText = "", errors = [];
  for (let page = 1; page <= 400; page++) {
    const r = await fetch(`${BASE}/tncamp/public/ceresults.htm?d-1341904-p=${page}`, { headers: { "User-Agent": UA, ...(cookie ? { Cookie: cookie } : {}) } });
    const html = await r.text();
    if (page === 1) {
      errors = Array.from(html.matchAll(/alert-error">([\s\S]*?)<\/div>/g)).map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
      const t = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      const m = t.match(/(\d[\d,]*|One) results? found[^.]*\./i);
      resultText = m ? m[0] : "";
    }
    const pageRows = parseRows(html);
    rows.push(...pageRows);
    const hasNext = /d-1341904-p=\d+"[^>]*>\s*Next/i.test(html) || new RegExp(`d-1341904-p=${page + 1}"`).test(html);
    if (!pageRows.length || !hasNext) break;
    await sleep(DELAY_MS);
  }
  await sleep(DELAY_MS);
  const out = { year, filter, resultText, errors, rows };
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}
function decode(s) {
  return String(s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}
function parseRows(html) {
  const out = [];
  for (const m of html.matchAll(/<tr class="(?:odd|even)">([\s\S]*?)<\/tr>/g)) {
    const cells = Array.from(m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)).map((c) => c[1]);
    if (cells.length < 13) continue;
    const rep = cells[5].match(/reportId=(\d+)/);
    out.push({
      type: decode(cells[0]), adj: decode(cells[1]), amount: Number(decode(cells[2]).replace(/[^0-9.-]/g, "")), date: decode(cells[3]),
      election_year: decode(cells[4]), report_name: decode(cells[5]), report_id: rep ? rep[1] : null,
      recipient: decode(cells[6]), contributor: decode(cells[7]), address: decode(cells[8]), occupation: decode(cells[9]), employer: decode(cells[10]),
      description: decode(cells[11]), candidate_pac_name: decode(cells[12]),
    });
  }
  return out;
}

// A company-named receipt with cents or a refund note is a vendor refund
// (campaigns book Amazon returns as receipts), not a contribution; the
// corporate cheques are round dollars.
function looksLikeRefund(r) {
  if (/refund|reimburs|return|credit/i.test(`${r.contributor} ${r.description}`)) return true;
  return Math.round(r.amount * 100) % 100 !== 0 || r.amount < 100;
}
// "PEARSON (CLOSED), JUSTIN J." -> "PEARSON, JUSTIN J." (the Registry
// appends a status or election note to a candidate's name).
function bareRecipient(name) { return String(name).replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim(); }
function isoDate(mdy) { const m = String(mdy).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; }
function slugify(s) { return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
// "TAYLOR, BRENT" -> "Brent Taylor"; "HICKS, JR., GARY" -> "Gary Hicks Jr.";
// "PARKINSON, ANTONIO '2 SHAY'" -> "Antonio Parkinson" (nickname dropped).
const SUFFIX_RE = /^(JR|SR|II|III|IV)\.?$/i;
function personDisplay(n) {
  const tc = (s) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\bMc([a-z])/g, (x, c) => `Mc${c.toUpperCase()}`);
  const parts = String(n).replace(/'[^']*'/g, " ").replace(/\s+/g, " ").trim().split(",").map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return tc(parts[0] || "");
  const last = parts[0];
  const suffix = parts.length > 2 && SUFFIX_RE.test(parts[1]) ? parts[1].replace(/\.$/, "") : null;
  const first = suffix ? parts.slice(2).join(" ") : parts.slice(1).join(" ");
  return `${tc(first)} ${tc(last)}${suffix ? ` ${/^(II|III|IV)$/i.test(suffix) ? suffix.toUpperCase() : tc(suffix) + "."}` : ""}`.replace(/\s+/g, " ").trim();
}
function rowKey(r) { return crypto.createHash("sha1").update([r.report_id, r.recipient, r.contributor, r.date, r.amount, r.type, r.adj, r.employer].join("|")).digest("hex").slice(0, 20); }
// A recipient printed "LAST, FIRST" with an election year is a candidate;
// committees are printed as their registered name.
function isCandidate(r) {
  const n = bareRecipient(r.recipient).replace(/'[^']*'/g, " ").replace(/\s+/g, " ").trim();
  return /^[A-Z' .-]+,(\s*(JR|SR|II|III|IV)\.?,)?\s*[A-Z' .-]+$/i.test(n) && !/\bpac\b|committee|caucus|party|\bllc\b|\binc\b/i.test(n);
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------
const entityCache = new Map();
async function findByKey(key) { const { data, error } = await supabase.from("entities").select("id, name, external_ids").filter("external_ids->>internal_key", "eq", key).limit(1); if (error) throw error; if (data && data.length) return data[0]; /* a merged twin's key lives on in the survivor's internal_key_aliases (migrations 202, 214, 248) */ const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name, external_ids").contains("external_ids", { internal_key_aliases: [key] }).limit(1); if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null; }
async function findByFecId(fecId) { const { data, error } = await supabase.from("entities").select("id, name, external_ids").filter("external_ids->>fec_committee_id", "eq", fecId).eq("type", "pac").limit(1); if (error) throw error; return data && data.length ? data[0] : null; }
async function uniqueName(name, type) { const { data, error } = await supabase.from("entities").select("id").eq("type", type).ilike("name", name).limit(1); if (error) throw error; return data && data.length ? `${name} (Tennessee)` : name; }
async function patchEntity(id, extraIds, extraMeta) {
  if (DRY) return;
  const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single(); if (error) throw error;
  const ids = { ...(data.external_ids || {}) }; for (const [k, v] of Object.entries(extraIds || {})) if (ids[k] == null) ids[k] = v;
  const { error: upErr } = await supabase.from("entities").update({ external_ids: ids, metadata: { ...(data.metadata || {}), ...(extraMeta || {}) } }).eq("id", id); if (upErr) throw upErr;
}
async function ensurePayerEntity(p) {
  if (entityCache.has(p.internal_key)) return entityCache.get(p.internal_key);
  let existing = await findByKey(p.internal_key);
  if (!existing && p.fec_id) existing = await findByFecId(p.fec_id);
  let id;
  if (existing) { id = existing.id; await patchEntity(id, existing.external_ids && existing.external_ids.internal_key ? {} : { internal_key: p.internal_key }, { tn_tref_filer: true, study_role: "data_center_payer" }); }
  else if (DRY) id = `dry:${p.internal_key}`;
  else id = await upsertEntity({ name: p.name, type: p.type, description: p.description, internal_key: p.internal_key, external_ids: p.fec_id ? { fec_committee_id: p.fec_id } : {}, metadata: { state: "TN", tn_tref_filer: true, sponsor: p.sponsor, study_role: "data_center_payer", source: "tn_tref" }, sectors: p.sectors });
  entityCache.set(p.internal_key, id);
  return id;
}
async function ensureEmployeeEntity(r, rule) {
  const key = `tn_tref_contributor:${slugify(r.contributor)}|${slugify(r.employer).slice(0, 40)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id; else if (DRY) id = `dry:${key}`;
  else id = await upsertEntity({ name: await uniqueName(personDisplay(r.contributor), "person"), type: "person", description: `Tennessee campaign contributor; employer reported as "${r.employer}"${r.occupation ? `, occupation "${r.occupation}"` : ""} (Tennessee Registry of Election Finance).`, internal_key: key, metadata: { state: "TN", tn_tref_employer: r.employer, tn_tref_occupation: r.occupation || null, tn_tref_address: r.address || null, employer_sponsor: rule.sponsor, source: "tn_tref" }, sectors: rule.sectors });
  entityCache.set(key, id); return id;
}
function donorKind(r) {
  if (/^[A-Z' .-]+,\s*[A-Z' .-]+$/i.test(r.contributor) && !/\b(pac|llc|inc|corp|committee|association|company)\b/i.test(r.contributor)) return "individual";
  if (/\bpac\b|committee|caucus|party|political/i.test(r.contributor)) return "pac";
  return "corporate";
}
async function ensureOtherDonor(r) {
  const kind = donorKind(r);
  const key = `tn_tref_contributor:${slugify(r.contributor)}|${slugify((r.address.match(/\d{5}(?:-\d{4})?\s*$/) || [""])[0])}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id; else if (DRY) id = `dry:${key}`;
  else { const type = kind === "individual" ? "person" : kind === "pac" ? "pac" : "organization"; id = await upsertEntity({ name: await uniqueName(kind === "individual" ? personDisplay(r.contributor) : r.contributor, type), type, description: `Tennessee campaign contributor${r.employer ? ` (employer "${r.employer}")` : ""}${r.address ? `; ${r.address}` : ""}; Tennessee Registry of Election Finance.`, internal_key: key, metadata: { state: "TN", tn_tref_employer: r.employer || null, tn_tref_occupation: r.occupation || null, tn_tref_address: r.address || null, source: "tn_tref" } }); }
  entityCache.set(key, id); return id;
}
const recipientCache = new Map();
async function resolveRecipient(r) {
  const name = bareRecipient(r.recipient).toUpperCase();
  if (recipientCache.has(name)) return recipientCache.get(name);
  const study = STUDY_RECIPIENTS.find((s) => name.startsWith(s.recipient));
  let result;
  if (study || isCandidate(r)) {
    const display = study ? study.candidate : personDisplay(name);
    const key = `tn_tref_candidate:${slugify(display)}`;
    let id = entityCache.get(key);
    if (!id) {
      const existing = await findByKey(key);
      if (existing) id = existing.id; else if (DRY) id = `dry:${key}`;
      else id = await upsertEntity({ name: await uniqueName(display, "person"), type: "person", description: `Tennessee candidate${study ? `; ${study.role}` : ""}; files with the Tennessee Registry of Election Finance as "${r.recipient}".`, internal_key: key, metadata: { state: "TN", tn_tref_recipient_name: r.recipient, ...(study ? { role: study.role } : {}), source: "tn_tref" } });
      entityCache.set(key, id);
    }
    result = { kind: "candidate", entity_id: id, candidate: display, study };
  } else {
    const key = `tn_tref_committee:${slugify(r.recipient)}`;
    let id = entityCache.get(key);
    if (!id) {
      const existing = await findByKey(key);
      if (existing) id = existing.id; else if (DRY) id = `dry:${key}`;
      else id = await upsertEntity({ name: await uniqueName(r.recipient, "pac"), type: "pac", description: `Tennessee political committee; files with the Tennessee Registry of Election Finance as "${r.recipient}".`, internal_key: key, metadata: { state: "TN", tn_tref_recipient_name: r.recipient, source: "tn_tref" } });
      entityCache.set(key, id);
    }
    result = { kind: "committee", entity_id: id, candidate: null, study: null };
  }
  recipientCache.set(name, result);
  return result;
}
async function loadIngestedKeys() {
  // Ordered offset pages. An unordered .range() page is unstable and dropped a
  // third of the keys on a re-run (Tennessee, 2026-10-14; the twins were
  // deleted by key), and a keyset scan over the whole donations table filtered
  // by source hits the statement timeout; the per-source set is a few
  // thousand rows, so ordered offset pages are cheap. Stops on an empty page.
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("id, metadata->>tn_tref_row_key")
      .filter("metadata->>source", "eq", "tn_tref").order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(String(d.tn_tref_row_key));
    if (!data || data.length === 0) break;
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
async function run() {
  const picked = new Map();
  const take = (r, attr) => { const k = rowKey(r); if (!picked.has(k)) picked.set(k, { r, attr, row_key: k }); };
  const log = [];
  for (const year of YEARS) {
    for (const p of PAYERS) {
      const res = await search(year, { contributor: p.query });
      let kept = 0;
      for (const r of res.rows) {
        if (!p.re.test(r.contributor)) continue;
        if (r.contributor.toUpperCase() === r.recipient.toUpperCase()) continue; // the filer's own summary line
        if (looksLikeRefund(r)) continue; // "AMAZON (EXP REFUND)" $46.49: a vendor refund booked as a receipt
        const payer = p.alias_of ? PAYERS.find((q) => q.key === p.alias_of && !q.alias_of) : p;
        take(r, { kind: "payer", payer, query: `contributorName=${p.query}` });
        kept++;
      }
      log.push(`${year} contributorName=${p.query}: ${res.resultText || (res.errors.length ? "ERROR " + res.errors.join("; ") : "no results")}; ${kept} kept`);
    }
    for (const e of EMPLOYERS) {
      const res = await search(year, { employer: e.query });
      let kept = 0;
      for (const r of res.rows) {
        if (!e.re.test(r.employer)) continue;
        if (/\bpac\b/i.test(r.recipient) && /tva|tennessee valley|mlgw|memphis light/i.test(r.employer) && /utilit|tva|valley/i.test(r.recipient)) { take(r, { kind: "employee", rule: e, query: `employer=${e.query}`, note: "payroll deduction into the employer-linked PAC" }); kept++; continue; }
        take(r, { kind: "employee", rule: e, query: `employer=${e.query}` });
        kept++;
      }
      log.push(`${year} employer=${e.query}: ${res.resultText || (res.errors.length ? "ERROR " + res.errors.join("; ") : "no results")}; ${kept} kept`);
    }
    for (const s of STUDY_RECIPIENTS) {
      // A recipientName with a comma returns the search form again, so the
      // query uses the surname and the exact "LAST, FIRST" is matched here.
      const res = await search(year, { recipient: s.recipient.split(",")[0].trim(), minAmount: RECIPIENT_FLOOR });
      let kept = 0;
      for (const r of res.rows) {
        // Prefix match: the Registry files some officeholders with a middle initial ("HICKS, GARY W.").
        if (!bareRecipient(r.recipient).toUpperCase().startsWith(s.recipient)) continue;
        if (r.amount < RECIPIENT_FLOOR) continue;
        take(r, { kind: "recipient_set", query: `recipientName=${s.recipient}&amount>=${RECIPIENT_FLOOR}` });
        kept++;
      }
      log.push(`${year} recipientName=${s.recipient} >= $${RECIPIENT_FLOOR}: ${res.resultText || (res.errors.length ? "ERROR " + res.errors.join("; ") : "no results")}; ${kept} kept`);
    }
  }
  for (const l of log) console.log("  " + l);

  const ingestedKeys = await loadIngestedKeys();
  if (ingestedKeys.size) console.log(`${ingestedKeys.size} tn_tref rows already in the database`);
  const counts = { payer: 0, employee: 0, recipient_set: 0, inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0 };
  const byPayer = new Map();
  const add = (label, year, recipient, amount) => { if (!byPayer.has(label)) byPayer.set(label, { total: 0, n: 0, byYear: new Map(), byRecipient: new Map() }); const s = byPayer.get(label); s.total += amount; s.n++; s.byYear.set(year, (s.byYear.get(year) || 0) + amount); s.byRecipient.set(recipient, (s.byRecipient.get(recipient) || 0) + amount); };
  const studyTotals = new Map();
  for (const { r, attr, row_key } of picked.values()) {
    const date = isoDate(r.date);
    if (!date || date < DATE_FROM || !Number.isFinite(r.amount) || r.amount <= 0 || r.adj === "Y" || /refund/i.test(r.description)) { counts.skipped++; continue; }
    let donorId, label, type;
    if (attr.kind === "payer") { donorId = await ensurePayerEntity(attr.payer); label = attr.payer.name; type = attr.payer.type === "pac" ? "pac" : "corporate"; }
    else if (attr.kind === "employee") { donorId = await ensureEmployeeEntity(r, attr.rule); label = `${attr.rule.sponsor} employees (by employer field)`; type = "individual"; }
    else { donorId = await ensureOtherDonor(r); label = null; const k = donorKind(r); type = k; }
    counts[attr.kind]++;
    const resolved = await resolveRecipient(r);
    const year = Number(date.slice(0, 4));
    const recipientLabel = resolved.candidate || r.recipient;
    if (label) add(label, year, recipientLabel, r.amount);
    if (resolved.study) { const s = studyTotals.get(resolved.study.candidate) || { payer: 0, other: 0, n: 0 }; if (label) s.payer += r.amount; else s.other += r.amount; s.n++; studyTotals.set(resolved.study.candidate, s); }
    const row = {
      donor_id: donorId, recipient_id: resolved.entity_id, amount: r.amount, date, cycle: null, type,
      source_url: r.report_id ? REPORT_URL(r.report_id) : `${BASE}/tncamp/public/cesearch.htm`,
      metadata: {
        source: "tn_tref", state: "TN", methodology_label: METHOD_LABEL, reported_by: "recipient",
        tn_tref_row_key: row_key, tn_tref_query: attr.query, tn_tref_report_id: r.report_id, tn_tref_report_name: r.report_name, tn_tref_report_year: null,
        tn_tref_type: r.type, tn_tref_election_year: r.election_year || null, tn_tref_recipient_name: r.recipient, tn_tref_contributor_name: r.contributor,
        tn_tref_contributor_address: r.address || null, tn_tref_occupation: r.occupation || null, tn_tref_employer: r.employer || null,
        tn_tref_description: r.description || null, tn_tref_candidate_pac_name: r.candidate_pac_name || null,
        ...(attr.kind === "payer" ? { payer_key: attr.payer.key, sponsor: attr.payer.sponsor } : {}),
        ...(attr.kind === "employee" ? { employer_sponsor: attr.rule.sponsor } : {}),
        ...(attr.note ? { attribution_note: attr.note } : {}),
        ...(resolved.study ? { recipient_role: resolved.study.role } : {}),
        year, ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    if (ingestedKeys.has(row_key)) { counts.duplicate++; continue; }
    const outcome = await insertDonationDeduped(row);
    counts[outcome] = (counts[outcome] || 0) + 1;
  }
  // Leadership PACs of study officeholders, as registered with the Registry.
  const LEADERSHIP_PACS = [
    ["MCPAC", "tn_tref_candidate:randy-mcnally", "MCPAC is Lt. Gov. Randy McNally's leadership PAC (Tennessee Registry of Election Finance)."],
    ["CAM PAC", "tn_tref_candidate:cameron-sexton", "CAM PAC is Speaker Cameron Sexton's leadership PAC (Tennessee Registry of Election Finance)."],
    ["LAMBERTH PAC", "tn_tref_candidate:william-lamberth", "LAMBERTH PAC is House Majority Leader William Lamberth's leadership PAC (Tennessee Registry of Election Finance)."],
  ];
  if (!DRY) {
    for (const [pacName, personKey, description] of LEADERSHIP_PACS) {
      const pacId = entityCache.get(`tn_tref_committee:${slugify(pacName)}`);
      const personId = entityCache.get(personKey) || (await findByKey(personKey) || {}).id;
      if (!pacId || !personId) continue;
      await upsertRelationship({ source_entity_id: pacId, target_entity_id: personId, relationship_type: "affiliated_with", description, date: null, source_url: `${BASE}/tncamp/public/cesearch.htm`, evidence_type: "government_record" });
    }
  }
  console.log(`\nrows: payer committees/corporations ${counts.payer}, employees of payers ${counts.employee}, other donors >= $${RECIPIENT_FLOOR} to study recipients ${counts.recipient_set}; skipped ${counts.skipped} (adjustments, refunds, before ${DATE_FROM})`);
  console.log(`inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}`);
  console.log("\n=== Totals by payer ===");
  for (const [label, s] of Array.from(byPayer.entries()).sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${label}: $${s.total.toLocaleString()} in ${s.n} rows; by year ${Array.from(s.byYear.entries()).sort().map(([y, v]) => `${y} $${v.toLocaleString()}`).join(", ")}`);
    const top = Array.from(s.byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log(`  top recipients: ${top.map(([n, v]) => `${n} $${v.toLocaleString()}`).join("; ")}`);
  }
  console.log("\n=== Study politician set ===");
  for (const s of STUDY_RECIPIENTS) {
    const t = studyTotals.get(s.candidate);
    const parts = [];
    for (const [label, ps] of byPayer.entries()) { const v = ps.byRecipient.get(s.candidate); if (v) parts.push(`${label} $${v.toLocaleString()}`); }
    console.log(`  ${s.candidate}: ${t ? `payer set $${t.payer.toLocaleString()} (${parts.join("; ") || "none"}); other donors >= floor $${t.other.toLocaleString()}; ${t.n} rows` : "no rows"}`);
  }
}
async function main() {
  console.log(`Tennessee Registry of Election Finance contributions${DRY ? " [DRY RUN]" : ""}; cache ${CACHE_DIR}; years ${YEARS.join(",")}; recipient floor $${RECIPIENT_FLOOR}`);
  await run();
  if (!DRY) await refreshHomepageStatsCache();
}
main().catch((e) => { console.error(e); process.exit(1); });
