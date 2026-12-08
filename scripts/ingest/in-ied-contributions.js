// scripts/ingest/in-ied-contributions.js
//
// Indiana state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md section 6.3, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the utility PACs and corporate treasuries
// that sit behind Indiana's large-load regime (Duke Energy, NiSource /
// NIPSCO, CenterPoint, AEP / Indiana Michigan Power), the hyperscalers and
// the Data Center Coalition, giving to Indiana candidates and committees
// from 2023 on, plus every contribution of --recipient-floor or more to the
// HEA 1210 (2026) politicians.
//
// SOURCE. The Indiana Election Division's campaign finance portal
// (https://campaignfinance.in.gov) publishes one bulk file per calendar
// year at PublicSite/Reporting/DataDownload.aspx:
//
//   https://campaignfinance.in.gov/PublicSite/Docs/BulkDataDownloads/<year>_ContributionData.csv.zip
//
// (probed 2026-10-14: plain GET, no challenge, 0.8-2.8 MB each). Each zip
// holds <year>_ContributionData.csv, Windows-1252 encoded, 17 columns:
// FileNumber (the committee's id), CommitteeType, Committee, CandidateName,
// ContributorType, Name, Address, City, State, Zip, Occupation, Type
// (Direct / In-Kind / Unitemized / Loan / Misc ...), Description, Amount,
// ContributionDate, Received_By, Amended. The year is the report year, so
// the 2026 file already carries 2026 filings and is refreshed nightly.
// There is NO employer column: Indiana asks contributors for occupation
// only, so "executives by employer" cannot be built from this source (the
// occupation strings were checked for every payer name on 2026-10-14 and
// none appears).
//
// Per-committee citation: every row cites the committee's detail page,
//   https://campaignfinance.in.gov/PublicSite/SearchPages/CommitteeDetail.aspx?CommitteeId=<FileNumber>
// which lists the filed reports; the bulk file the row came from is in
// metadata.in_ied_bulk_file.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.in_ied_row_key, so re-runs are idempotent:
//   donor_id      the payer entity (existing FEC rows for the Duke Energy,
//                 NiSource, CenterPoint, AEP and Microsoft PACs; new rows for
//                 I&M's state PAC and for corporate treasuries, which Indiana
//                 allows to give directly: Duke Energy Indiana, NIPSCO,
//                 CenterPoint, Indiana Michigan Power, Lifeline Data Centers),
//                 or a person / organisation row for a recipient-set donor.
//   recipient_id  a person entity for the candidate behind a candidate
//                 committee (in_ied_candidate:<FileNumber>), else a pac entity
//                 for the committee (in_ied_committee:<FileNumber>).
//   type          'pac' for committee contributors, 'corporate' for company
//                 treasuries, 'individual' for people.
//   metadata      source = 'in_ied', methodology_label, the IED row fields,
//                 year, the query the row satisfied.
// Vendor refunds filed under a company name (Amazon merchandise returns,
// Google Ads credits, Facebook overpayment refunds, 73 rows in 2023-2026)
// are dropped by the refund rule below; they are not political giving.
//
// Usage:
//   node scripts/ingest/in-ied-contributions.js --dry-run            # download, parse, print counts, write nothing
//   node scripts/ingest/in-ied-contributions.js                      # full run
//   node scripts/ingest/in-ied-contributions.js --cache-dir /tmp/in-ied --years 2023,2024,2025,2026
//   node scripts/ingest/in-ied-contributions.js --recipient-floor 5000

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const {
  supabase, upsertEntity, upsertRelationship, insertDonationDeduped, refreshHomepageStatsCache,
} = require("./_lib");

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
function argVal(flag, dflt) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "in-ied-cache"));
// Default: 2023 through the current year, so a scheduled run picks up a new
// year's file without an edit here.
const THIS_YEAR = new Date().getUTCFullYear();
const DEFAULT_YEARS = Array.from({ length: THIS_YEAR - 2022 }, (_, i) => String(2023 + i)).join(",");
const YEARS = argVal("--years", DEFAULT_YEARS).split(",").map((s) => s.trim()).filter(Boolean);
const DATE_FROM = argVal("--date-from", "2023-01-01");
const RECIPIENT_FLOOR = Number(argVal("--recipient-floor", "5000"));
const INGESTED_AT = new Date().toISOString();
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const BULK_URL = (y) => `https://campaignfinance.in.gov/PublicSite/Docs/BulkDataDownloads/${y}_ContributionData.csv.zip`;
const COMMITTEE_URL = (fileNumber) => `https://campaignfinance.in.gov/PublicSite/SearchPages/CommitteeDetail.aspx?CommitteeId=${fileNumber}`;
const METHOD_LABEL = "Indiana state campaign contributions (Indiana Election Division, reported by recipient)";

// ---------------------------------------------------------------------------
// Payer set. A non-individual contributor row is attributed by name. Where
// the committee already exists from the FEC ingests it is reused through
// its FEC id (external_ids.fec_committee_id) or internal_key so Indiana
// money lands on the same row as federal money. `corporate` payers are
// company treasuries (Indiana lets corporations give $5,000 to statewide
// and $2,000 to legislative candidates a year, and unlimited amounts to
// PACs); they are distinct entities from the PACs that share the name.
// ---------------------------------------------------------------------------
const PAYERS = [
  { key: "duke_pac", internal_key: "pac_duke_energy", fec_id: "C00083535", kind: "pac",
    re: /^duke energy\b.*(pac|political action|employee)|^duke energy corporation$|^duke energy$/i, city_re: /washington|charlotte|indianapolis/i,
    name: "Duke Energy PAC", type: "pac", sectors: ["utilities"], sponsor: "Duke Energy",
    description: "Duke Energy Corporation's federal PAC (FEC C00083535), which also gives to Indiana state candidates and files those gifts with the Indiana Election Division." },
  { key: "duke_corporate", internal_key: "in_ied_contributor:duke-energy-indiana", kind: "corporate",
    re: /^duke energy (indiana|business services|corporation|llc)|^duke energy$/i,
    name: "Duke Energy Indiana, LLC", type: "organization", sectors: ["utilities"], sponsor: "Duke Energy",
    description: "Duke Energy's Indiana utility and its service company (Duke Energy Business Services LLC), giving corporate treasury money to Indiana candidates, caucuses and PACs as Indiana law allows." },
  { key: "nisource_pac", internal_key: "fec_committee:C00051979", fec_id: "C00051979", kind: "pac",
    re: /^ni ?sources?\b.*(pac|political)|^nisource(,? inc\.?)?$|^nisource pac/i,
    name: "NISOURCE INC. PAC", type: "pac", sectors: ["utilities"], sponsor: "NiSource",
    description: "NiSource Inc.'s federal PAC (FEC C00051979; NIPSCO's parent), which also gives to Indiana state candidates." },
  { key: "nipsco_corporate", internal_key: "in_ied_contributor:nipsco", kind: "corporate",
    re: /^nipsco$|^northern indiana public service/i,
    name: "Northern Indiana Public Service Company (NIPSCO)", type: "organization", sectors: ["utilities"], sponsor: "NiSource",
    description: "NIPSCO, NiSource's Indiana electric and gas utility, giving corporate treasury money to Indiana committees." },
  { key: "centerpoint_pac", internal_key: "fec_committee:C00333534", fec_id: "C00333534", kind: "pac",
    re: /^centerpoint\b.*(pac|political action|inc\.?$)|^centerpoint energy$|^centerpoint enegery/i,
    name: "CENTERPOINT ENERGY, INC. POLITICAL ACTION COMMITTEE", type: "pac", sectors: ["utilities"], sponsor: "CenterPoint Energy",
    description: "CenterPoint Energy's federal PAC (FEC C00333534), which also gives to Indiana state candidates (CenterPoint Energy Indiana, formerly Vectren)." },
  { key: "centerpoint_corporate", internal_key: "in_ied_contributor:centerpoint-energy-indiana", kind: "corporate",
    re: /^centerpoint energy$/i, corporate_only: true,
    name: "CenterPoint Energy Indiana (corporate)", type: "organization", sectors: ["utilities"], sponsor: "CenterPoint Energy",
    description: "CenterPoint Energy's Indiana utilities (the former Vectren), giving corporate treasury money to Indiana committees." },
  { key: "aep_pac", internal_key: "fec_committee:C00096842", fec_id: "C00096842", kind: "pac",
    re: /^(the )?american electric(al)? power\b(?!.*indiana)|^aep\b(?!.*indiana)/i,
    name: "AMERICAN ELECTRIC POWER COMMITTEE FOR RESPONSIBLE GOVERNMENT", type: "pac", sectors: ["utilities"], sponsor: "American Electric Power",
    description: "American Electric Power's federal PAC (FEC C00096842), which also gives to Indiana state candidates (Indiana Michigan Power's parent)." },
  { key: "im_pac", internal_key: "in_ied_committee:indiana-michigan-power-pac", kind: "pac",
    re: /indiana michigan power (company )?(pac|civic action)|american electric power.*indiana.*committee|^aep indiana/i,
    name: "Indiana Michigan Power Company Civic Action Program (AEP Indiana PAC)", type: "pac", sectors: ["utilities"], sponsor: "American Electric Power",
    description: "Indiana Michigan Power's state-registered political action committee (filed as 'American Electric Power - Indiana - Committee for Responsible Government' and 'Indiana Michigan Power Company Civic Action Program')." },
  { key: "im_corporate", internal_key: "in_ied_contributor:indiana-michigan-power", kind: "corporate",
    re: /^indiana michigan power( co(mpany)?(-dist)?)?$/i,
    name: "Indiana Michigan Power Company", type: "organization", sectors: ["utilities"], sponsor: "American Electric Power",
    description: "Indiana Michigan Power (I&M), AEP's Indiana utility, giving corporate treasury money to Indiana committees." },
  { key: "microsoft_pac", internal_key: "fec_committee:C00227546", fec_id: "C00227546", kind: "pac",
    re: /^microsoft/i,
    name: "MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC", type: "pac", sectors: ["tech_ai"], sponsor: "Microsoft",
    description: "Microsoft's federal PAC (FEC C00227546)." },
  { key: "google_pac", internal_key: "fec_committee:C00428623", fec_id: "C00428623", kind: "pac", re: /^google.*(pac|netpac)|^alphabet.*pac/i,
    name: "GOOGLE LLC NETPAC", type: "pac", sectors: ["tech_ai"], sponsor: "Google", description: "Google's federal PAC (FEC C00428623)." },
  { key: "amazon_pac", internal_key: "fec_committee:C00360354", fec_id: "C00360354", kind: "pac", re: /^amazon.*(pac|fund)/i,
    name: "AMAZON.COM SERVICES LLC SEPARATE SEGREGATED FUND (AMAZON PAC)", type: "pac", sectors: ["tech_ai"], sponsor: "Amazon", description: "Amazon's federal PAC (FEC C00360354)." },
  { key: "meta_pac", internal_key: "pac_meta", fec_id: "C00502906", kind: "pac", re: /^meta platforms|^facebook.*pac/i,
    name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], sponsor: "Meta", description: "Meta's federal PAC (FEC C00502906)." },
  { key: "oracle_pac", internal_key: "fec_committee:C00323048", fec_id: "C00323048", kind: "pac", re: /^oracle america|^oracle.*pac/i,
    name: "ORACLE AMERICA, INC. POLITICAL ACTION COMMITTEE (ORACLE PAC)", type: "pac", sectors: ["tech_ai"], sponsor: "Oracle", description: "Oracle's federal PAC (FEC C00323048)." },
  { key: "data_center_coalition", internal_key: "in_ied_contributor:data-center-coalition", kind: "pac", re: /data center coalition/i,
    name: "Data Center Coalition (Indiana filer)", type: "pac", sectors: ["tech_ai"], sponsor: "Data Center Coalition", description: "The Data Center Coalition as it files with the Indiana Election Division." },
  { key: "lifeline", internal_key: "in_ied_contributor:lifeline-data-centers", kind: "corporate", re: /^lifeline data centers/i,
    name: "Lifeline Data Centers, LLC", type: "organization", sectors: ["tech_ai"], sponsor: "Lifeline Data Centers",
    description: "Indianapolis data center operator giving corporate treasury money to Indiana committees." },
];

// The study's Indiana politician set, by IED FileNumber (committee id),
// read from the bulk files on 2026-10-14. `entity_id` points at an
// existing person row. Contributions of RECIPIENT_FLOOR or more to these
// committees are ingested whoever the donor is; smaller ones only from the
// payer set.
const STUDY_COMMITTEES = {
  "7771": { candidate: "Mike Braun", role: "Governor of Indiana (R); signed HEA 1210 on March 12, 2026", entity_id: "05be1868-c437-408f-93f1-f3ba9ae254b2" },
  "8066": { candidate: "Mike Braun", role: "Team Braun, the governor's leadership PAC", committee_only: true, affiliated_with: "7771" },
  "5479": { candidate: "Ed Soliday", role: "Indiana House District 4 (R); chair, House Utilities, Energy and Telecommunications; author of the 2019 data center sales-tax exemption and of the HEA 1210 local-payment idea" },
  "7342": { candidate: "Craig Snow", role: "Indiana House District 22 (R); author of HB 1210 (2026) and chair of its conference committee" },
  "7332": { candidate: "Scott Baldwin", role: "Indiana Senate District 20 (R); Senate sponsor of HB 1210 (2026) and Senate conferee" },
  "5729": { candidate: "Cherrish Pryor", role: "Indiana House District 94 (D); HB 1210 co-author and conferee" },
  "7583": { candidate: "Andrea Hunley", role: "Indiana Senate District 46 (D); HB 1210 Senate conferee" },
  "5752": { candidate: "Travis Holdman", role: "Indiana Senate District 19 (R); HB 1210 Senate sponsor, carried the bill on the floor, Senate advisor" },
  "5034": { candidate: "Ryan Mishler", role: "Indiana Senate District 9 (R); HB 1210 Senate sponsor and advisor" },
  "6715": { candidate: "Jack Jordan", role: "Indiana House District 17 (R); HB 1210 House advisor" },
  "4383": { candidate: "Jeffrey Thompson", role: "Indiana House District 28 (R); chair, House Ways and Means; HB 1210 House advisor" },
  "7182": { candidate: "Chris Campbell", role: "Indiana House District 26 (D); HB 1210 House advisor" },
  "6768": { candidate: "Earl Harris Jr.", role: "Indiana House District 2 (D); HB 1210 House advisor" },
  "7258": { candidate: "Fady Qaddoura", role: "Indiana Senate District 30 (D); HB 1210 Senate advisor" },
  "6234": { candidate: "Harold Slager", role: "Indiana House District 15 (R); HB 1210 co-author" },
  "6971": { candidate: "Linda Rogers", role: "Indiana Senate District 11 (R); HB 1210 Senate sponsor" },
  "5719": { candidate: "Lonnie Randolph", role: "Indiana Senate District 2 (D); HB 1210 Senate sponsor" },
};
// Danny Lopez (House District 39, co-author and advisor) has no IED candidate
// committee in the 2023-2026 files under that name; his money is not here.

// ---------------------------------------------------------------------------
// Download and parse
// ---------------------------------------------------------------------------
function ensureFile(year) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const zip = path.join(CACHE_DIR, `${year}_ContributionData.csv.zip`);
  const csv = path.join(CACHE_DIR, `${year}_ContributionData.csv`);
  if (fs.existsSync(csv)) return csv;
  if (!fs.existsSync(zip)) {
    console.log(`downloading ${BULK_URL(year)}`);
    let status;
    try {
      status = execFileSync("curl", ["-sS", "-A", UA, "--max-time", "600", "-o", zip, "-w", "%{http_code}", BULK_URL(year)], { encoding: "utf8" }).trim();
    } catch (e) {
      // Timeouts and network errors fail the run, current year included.
      try { fs.unlinkSync(zip); } catch {}
      throw e;
    }
    if (status !== "200") {
      try { fs.unlinkSync(zip); } catch {}
      // Early in January the new year's file is not published yet, and the
      // server answers 404 (checked 2026-12-07). Only that answer, and only
      // for the current year, is skipped; any other status fails the run.
      if (status === "404" && Number(year) === THIS_YEAR) { console.log(`  ${year} file not published yet (HTTP 404); skipped`); return null; }
      throw new Error(`HTTP ${status} for ${BULK_URL(year)}`);
    }
  }
  execFileSync("unzip", ["-o", "-q", zip, "-d", CACHE_DIR]);
  if (!fs.existsSync(csv)) throw new Error(`unzip of ${zip} did not produce ${csv}`);
  return csv;
}

// Minimal RFC-4180 parser (quoted fields, doubled quotes, CRLF). The files
// are Windows-1252; latin1 decoding keeps every byte readable.
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function loadYear(year) {
  const file = ensureFile(year);
  if (!file) return [];
  const text = fs.readFileSync(file, "latin1");
  const rows = parseCsv(text);
  const header = rows[0].map((h) => h.replace(/^﻿/, "").trim());
  const out = [];
  for (const r of rows.slice(1)) {
    if (r.length < header.length - 1) continue;
    const o = {};
    header.forEach((h, i) => { o[h] = (r[i] || "").trim(); });
    out.push(o);
  }
  return out;
}

function slugify(s) {
  return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function titleCase(s) {
  return String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => `Mc${c.toUpperCase()}`);
}

// ---------------------------------------------------------------------------
// Attribution
// ---------------------------------------------------------------------------
const PAC_TYPES = new Set(["Political Action Committee", "Political Action"]);
const CORP_TYPES = new Set(["Corporation", "Other Organization"]);

// A company-named row that is a vendor refund or other non-contribution
// income: the Description says so, or the amount has cents / is under $100
// (an Amazon return of $37.44 is not a political gift; the PAC cheques are
// round dollars and at least $100).
function looksLikeRefund(rec) {
  if (/refund|return|credit|reimburse|verif|test deposit|overpay|adwords|google ads/i.test(`${rec.Description} ${rec.Name}`)) return true;
  if (rec.Type === "Misc") return true;
  const amt = Number(rec.Amount);
  return amt % 1 !== 0 || amt < 100;
}

function attributePayer(rec) {
  if (rec.ContributorType === "Individual" || !rec.Name) return null;
  const name = rec.Name.replace(/\s+/g, " ").trim();
  const isPacName = /\bpac\b|political action|committee|civic action|segregated fund|netpac/i.test(name);
  const isPacType = PAC_TYPES.has(rec.ContributorType);
  for (const p of PAYERS) {
    if (!p.re.test(name)) continue;
    if (p.corporate_only && (isPacName || isPacType)) continue;
    if (p.kind === "pac" && !isPacName && !isPacType && CORP_TYPES.has(rec.ContributorType)) {
      // A bare company name filed as a corporation: the treasury, if a
      // corporate payer exists for it; otherwise fall through to the PAC.
      const corp = PAYERS.find((q) => q.kind === "corporate" && q.sponsor === p.sponsor && q.re.test(name));
      if (corp) return corp;
    }
    if (p.kind === "corporate" && (isPacName || isPacType)) continue;
    return p;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------
const entityCache = new Map();

async function findByKey(key) {
  const { data, error } = await supabase.from("entities").select("id, name, external_ids, metadata")
    .filter("external_ids->>internal_key", "eq", key).limit(1);
  if (error) throw error;
  if (data && data.length) return data[0]; /* a merged twin's key lives on in the survivor's internal_key_aliases (migrations 202, 214, 248) */ const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name, external_ids, metadata").contains("external_ids", { internal_key_aliases: [key] }).limit(1); if (aliasErr) throw aliasErr; return byAlias && byAlias.length ? byAlias[0] : null;
}
async function findByFecId(fecId) {
  const { data, error } = await supabase.from("entities").select("id, name, external_ids, metadata")
    .filter("external_ids->>fec_committee_id", "eq", fecId).eq("type", "pac").limit(1);
  if (error) throw error;
  return data && data.length ? data[0] : null;
}
async function patchEntity(id, extraIds, extraMeta) {
  if (DRY) return;
  const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single();
  if (error) throw error;
  const ids = { ...(data.external_ids || {}) };
  for (const [k, v] of Object.entries(extraIds || {})) if (ids[k] == null) ids[k] = v;
  const meta = { ...(data.metadata || {}), ...(extraMeta || {}) };
  const { error: upErr } = await supabase.from("entities").update({ external_ids: ids, metadata: meta }).eq("id", id);
  if (upErr) throw upErr;
}

async function ensurePayerEntity(p) {
  if (entityCache.has(p.internal_key)) return entityCache.get(p.internal_key);
  let existing = await findByKey(p.internal_key);
  if (!existing && p.fec_id) existing = await findByFecId(p.fec_id);
  let id;
  if (existing) {
    id = existing.id;
    await patchEntity(id, { ...(existing.external_ids && existing.external_ids.internal_key ? {} : { internal_key: p.internal_key }) }, { in_ied_filer: true, study_role: "data_center_payer" });
  } else if (DRY) {
    id = `dry:${p.internal_key}`;
  } else {
    id = await upsertEntity({
      name: p.name, type: p.type, description: p.description, internal_key: p.internal_key,
      external_ids: p.fec_id ? { fec_committee_id: p.fec_id } : {},
      metadata: { state: "IN", in_ied_filer: true, sponsor: p.sponsor, study_role: "data_center_payer", source: "in_ied" },
      sectors: p.sectors,
    });
  }
  entityCache.set(p.internal_key, id);
  return id;
}

// entities has a unique (lower(name), type) index and upsertEntity's
// duplicate fallback would return an unrelated same-named row (an FEC
// contributor), so a colliding name gets the state suffix.
async function uniqueName(name, type, suffix) {
  const { data, error } = await supabase.from("entities").select("id").eq("type", type).ilike("name", name).limit(1);
  if (error) throw error;
  return data && data.length ? `${name} (${suffix})` : name;
}

async function ensureCandidateEntity(rec, study) {
  const key = `in_ied_candidate:${rec.FileNumber}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const display = study && study.candidate ? study.candidate : titleCase(rec.CandidateName.replace(/\s+/g, " "));
  const meta = { state: "IN", in_ied_file_number: rec.FileNumber, in_ied_committee: rec.Committee, in_ied_candidate_name: rec.CandidateName, ...(study && study.role ? { role: study.role } : {}), source: "in_ied" };
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (study && study.entity_id) { id = study.entity_id; await patchEntity(id, { internal_key: key, in_ied_file_number: rec.FileNumber }, meta); }
  else if (DRY) id = `dry:${key}`;
  else {
    id = await upsertEntity({
      name: await uniqueName(display, "person", "Indiana"), type: "person",
      description: `Indiana candidate${study && study.role ? `; ${study.role}` : ""}; committee: ${rec.Committee} (Indiana Election Division file no. ${rec.FileNumber}).`,
      internal_key: key, external_ids: { in_ied_file_number: rec.FileNumber }, metadata: meta,
    });
  }
  entityCache.set(key, id);
  return id;
}

async function ensureCommitteeEntity(rec, study) {
  const key = `in_ied_committee:${rec.FileNumber}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    id = await upsertEntity({
      name: await uniqueName(rec.Committee.replace(/\s+/g, " "), "pac", "Indiana"), type: "pac",
      description: `Indiana ${rec.CommitteeType.toLowerCase()} committee${study && study.role ? `: ${study.role}` : ""} (Indiana Election Division file no. ${rec.FileNumber}).`,
      internal_key: key, external_ids: { in_ied_file_number: rec.FileNumber },
      metadata: { state: "IN", in_ied_file_number: rec.FileNumber, in_ied_committee_type: rec.CommitteeType, source: "in_ied" },
    });
  }
  entityCache.set(key, id);
  return id;
}

// Recipient-set donors who are not in the payer set: a person or an
// organisation keyed by name + city, created once.
async function ensureOtherDonor(rec) {
  const isPerson = rec.ContributorType === "Individual";
  const key = `in_ied_contributor:${slugify(rec.Name)}|${slugify(rec.City)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) id = existing.id;
  else if (DRY) id = `dry:${key}`;
  else {
    const type = isPerson ? "person" : (PAC_TYPES.has(rec.ContributorType) || /\bpac\b|committee/i.test(rec.Name) ? "pac" : "organization");
    id = await upsertEntity({
      name: await uniqueName(isPerson ? titleCase(rec.Name) : rec.Name.replace(/\s+/g, " "), type, "Indiana"), type,
      description: `Indiana campaign contributor (${rec.ContributorType || "unknown type"}${rec.Occupation ? `, occupation "${rec.Occupation}"` : ""}, ${rec.City || "city not given"}, ${rec.State || ""}); Indiana Election Division filings.`,
      internal_key: key,
      metadata: { state: "IN", in_ied_contributor_type: rec.ContributorType, in_ied_occupation: rec.Occupation || null, in_ied_city: rec.City || null, in_ied_contributor_state: rec.State || null, source: "in_ied" },
    });
  }
  entityCache.set(key, id);
  return id;
}

const recipientCache = new Map();
async function resolveRecipient(rec) {
  if (recipientCache.has(rec.FileNumber)) return recipientCache.get(rec.FileNumber);
  const study = STUDY_COMMITTEES[rec.FileNumber];
  let result;
  if (rec.CommitteeType === "Candidate" && rec.CandidateName && !(study && study.committee_only)) {
    result = { kind: "candidate", entity_id: await ensureCandidateEntity(rec, study), candidate: study ? study.candidate : titleCase(rec.CandidateName) };
  } else {
    result = { kind: "committee", entity_id: await ensureCommitteeEntity(rec, study), candidate: null };
  }
  recipientCache.set(rec.FileNumber, result);
  return result;
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------
async function loadIngestedKeys() {
  // Ordered offset pages. An unordered .range() page is unstable and dropped a
  // third of the keys on a re-run (Tennessee, 2026-10-14; the twins were
  // deleted by key), and a keyset scan over the whole donations table filtered
  // by source hits the statement timeout; the per-source set is a few
  // thousand rows, so ordered offset pages are cheap. Stops on an empty page.
  const keys = new Set();
  if (DRY) return keys;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("id, metadata->>in_ied_row_key")
      .filter("metadata->>source", "eq", "in_ied").order("id", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(String(d.in_ied_row_key));
    if (!data || data.length === 0) break;
  }
  return keys;
}

async function run() {
  // Load every year, collapse exact duplicates and amendment twins.
  const byKey = new Map();
  const stats = { read: 0, before_date: 0, exact_dup: 0, amended_twin: 0 };
  for (const year of YEARS) {
    const rows = loadYear(year);
    for (const r of rows) {
      stats.read++;
      r.date = (r.ContributionDate || "").slice(0, 10);
      if (!r.date || r.date < DATE_FROM) { stats.before_date++; continue; }
      r.year_file = year;
      const base = [r.FileNumber, r.Name, r.ContributorType, r.date, r.Amount, r.Type, r.Description, r.Received_By].join("|");
      const k = crypto.createHash("sha1").update(base).digest("hex").slice(0, 20);
      const prev = byKey.get(k);
      if (prev) {
        // An amended report re-files the row with Amended = 1; keep that one.
        if (prev.Amended === "0" && r.Amended === "1") { stats.amended_twin++; byKey.set(k, { ...r, row_key: k }); }
        else if (prev.Amended === r.Amended) stats.exact_dup++;
        else stats.amended_twin++;
        continue;
      }
      byKey.set(k, { ...r, row_key: k });
    }
  }
  const rows = Array.from(byKey.values());
  console.log(`read ${stats.read} rows from ${YEARS.join(", ")}; ${stats.before_date} before ${DATE_FROM}; ${stats.exact_dup} exact duplicates and ${stats.amended_twin} amendment twins collapsed; ${rows.length} distinct rows`);

  const ingestedKeys = await loadIngestedKeys();
  if (ingestedKeys.size) console.log(`${ingestedKeys.size} in_ied rows already in the database`);

  const counts = { payer_rows: 0, refund: 0, recipient_set_rows: 0, inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0 };
  const byPayer = new Map();
  const add = (label, year, recipient, amount) => {
    if (!byPayer.has(label)) byPayer.set(label, { total: 0, n: 0, byYear: new Map(), byRecipient: new Map() });
    const s = byPayer.get(label);
    s.total += amount; s.n++;
    s.byYear.set(year, (s.byYear.get(year) || 0) + amount);
    s.byRecipient.set(recipient, (s.byRecipient.get(recipient) || 0) + amount);
  };
  const studyTotals = new Map(); // candidate -> { payer: $, other: $, n }

  for (const rec of rows) {
    const amount = Number(rec.Amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (!["Direct", "In-Kind", "Unitemized", "Misc"].includes(rec.Type)) continue; // loans, interest, debts are not contributions
    const payer = attributePayer(rec);
    const study = STUDY_COMMITTEES[rec.FileNumber];
    let query, donorId, label, type;
    if (payer) {
      if (looksLikeRefund(rec) && payer.kind !== "pac") { counts.refund++; continue; }
      if (payer.kind === "pac" && looksLikeRefund(rec) && !/\bpac\b|committee|civic action/i.test(rec.Name)) { counts.refund++; continue; }
      query = "payer_set";
      donorId = await ensurePayerEntity(payer);
      label = payer.name; type = payer.kind === "corporate" ? "corporate" : "pac";
      counts.payer_rows++;
    } else if (study && amount >= RECIPIENT_FLOOR && rec.Type !== "Unitemized") {
      if (CORP_TYPES.has(rec.ContributorType) && looksLikeRefund(rec)) { counts.refund++; continue; }
      query = "recipient_set";
      donorId = await ensureOtherDonor(rec);
      label = null;
      type = rec.ContributorType === "Individual" ? "individual" : (PAC_TYPES.has(rec.ContributorType) || /\bpac\b|committee/i.test(rec.Name)) ? "pac" : "corporate";
      counts.recipient_set_rows++;
    } else continue;

    const resolved = await resolveRecipient(rec);
    const year = Number(rec.date.slice(0, 4));
    const recipientLabel = resolved.candidate || rec.Committee;
    if (label) add(label, year, recipientLabel, amount);
    if (study) {
      const s = studyTotals.get(study.candidate) || { payer: 0, other: 0, n: 0 };
      if (payer) s.payer += amount; else s.other += amount;
      s.n++; studyTotals.set(study.candidate, s);
    }
    const row = {
      donor_id: donorId, recipient_id: resolved.entity_id, amount, date: rec.date, cycle: null, type,
      source_url: COMMITTEE_URL(rec.FileNumber),
      metadata: {
        source: "in_ied", state: "IN", methodology_label: METHOD_LABEL, reported_by: "recipient",
        in_ied_row_key: rec.row_key, in_ied_query: query, in_ied_bulk_file: BULK_URL(rec.year_file),
        in_ied_file_number: rec.FileNumber, in_ied_committee: rec.Committee, in_ied_committee_type: rec.CommitteeType,
        in_ied_candidate_name: rec.CandidateName || null,
        in_ied_contributor_name: rec.Name, in_ied_contributor_type: rec.ContributorType,
        in_ied_contributor_city: rec.City || null, in_ied_contributor_state: rec.State || null, in_ied_contributor_zip: rec.Zip || null,
        in_ied_occupation: rec.Occupation || null, in_ied_type: rec.Type, in_ied_description: rec.Description || null,
        in_ied_received_by: rec.Received_By || null, in_ied_amended: rec.Amended === "1",
        ...(payer ? { payer_key: payer.key, sponsor: payer.sponsor } : {}),
        ...(study && study.role ? { recipient_role: study.role } : {}),
        year, ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    if (ingestedKeys.has(rec.row_key)) { counts.duplicate++; continue; }
    const outcome = await insertDonationDeduped(row);
    counts[outcome] = (counts[outcome] || 0) + 1;
  }

  // Team Braun is the governor's leadership PAC: link it to him.
  if (!DRY && entityCache.has("in_ied_committee:8066") && entityCache.has("in_ied_candidate:7771")) {
    await upsertRelationship({
      source_entity_id: entityCache.get("in_ied_committee:8066"), target_entity_id: entityCache.get("in_ied_candidate:7771"),
      relationship_type: "affiliated_with", description: "Team Braun is Gov. Mike Braun's Indiana political action committee (Indiana Election Division file no. 8066).",
      date: null, source_url: COMMITTEE_URL("8066"), evidence_type: "government_record",
    });
  }

  console.log(`\npayer-set rows ${counts.payer_rows}; recipient-set rows (>= $${RECIPIENT_FLOOR.toLocaleString()} to the HEA 1210 politicians) ${counts.recipient_set_rows}; refunds / non-contribution income under a payer name dropped ${counts.refund}`);
  console.log(`inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}`);
  console.log("\n=== Totals by payer ===");
  for (const [label, s] of Array.from(byPayer.entries()).sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${label}: $${s.total.toLocaleString()} in ${s.n} rows; by year ${Array.from(s.byYear.entries()).sort().map(([y, v]) => `${y} $${v.toLocaleString()}`).join(", ")}`);
    const top = Array.from(s.byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log(`  top recipients: ${top.map(([n, v]) => `${n} $${v.toLocaleString()}`).join("; ")}`);
  }
  console.log("\n=== Study politician set (payer-set money / other money >= floor) ===");
  for (const [cand, s] of Array.from(studyTotals.entries()).sort((a, b) => b[1].payer - a[1].payer)) {
    const parts = [];
    for (const [label, ps] of byPayer.entries()) { const v = ps.byRecipient.get(cand); if (v) parts.push(`${label} $${v.toLocaleString()}`); }
    console.log(`  ${cand}: payer set $${s.payer.toLocaleString()} (${parts.join("; ") || "none"}); other donors >= floor $${s.other.toLocaleString()}; ${s.n} rows`);
  }
}

async function main() {
  console.log(`Indiana Election Division contributions${DRY ? " [DRY RUN]" : ""}; cache ${CACHE_DIR}; years ${YEARS.join(",")}; recipient floor $${RECIPIENT_FLOOR}`);
  await run();
  if (!DRY) await refreshHomepageStatsCache();
}

main().catch((e) => { console.error(e); process.exit(1); });
