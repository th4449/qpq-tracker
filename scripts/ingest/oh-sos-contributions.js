// scripts/ingest/oh-sos-contributions.js
//
// Ohio state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md, ticket DC-7 in
// docs/reports/WORK-PLAN.md): the AEP and FirstEnergy PACs, the Ohio Data
// Center Coalition, the hyperscalers' PACs and their employees, giving to
// Ohio candidates and committees from 2023 on.
//
// SOURCE. The Ohio Secretary of State's campaign finance database
// (https://data.ohiosos.gov/portal/campaign-finance, an Oracle APEX app at
// https://www6.ohiosos.gov/ords/f?p=CFDISCLOSURE). Three things matter about
// access (checked 2026-10-14):
//
//   1. Every ohiosos.gov host, including the search app and the bulk "File
//      Transfer Page", sits behind a Cloudflare managed challenge. curl and
//      in-page fetch() get the challenge (HTTP 403, cf-mitigated: challenge);
//      a real browser passes it, but after a few dozen page loads in a
//      short span the challenge turns interactive. There is no API.
//   2. The Advanced Search > Contributions page (f?p=CFDISCLOSURE:2) filters
//      contributions by recipient entity type (CAC candidate committees,
//      PAC, PPC parties), contributing committee name (substring), employer
//      and date range, and renders up to 100 rows a page with a CSV
//      "Download" link that is itself challenged. The results table is what
//      this script ingests: it is copied out of the rendered page (see
//      README) into tab-separated "page dumps" under --input-dir.
//   3. The Advanced Search > Committee page (f?p=CFDISCLOSURE:35) lists
//      committees with the candidate's name, office, district, party and
//      the SOS entity id ("En Id"), which is how a recipient committee name
//      maps to a person. Its results are dumped the same way.
//
//   The File Transfer Page (f?p=CFDISCLOSURE:73) offers yearly bulk CSVs
//   (candidate / PAC / party contribution files) that would replace the
//   page dumps entirely; they are large browser downloads behind the same
//   challenge and were not pulled for this run.
//
// INPUT FILES (--input-dir, default scripts/ingest/data/oh-sos):
//   contrib_*.tsv    one per search: an optional "#QUERY ..." comment line
//                    recording the filters, a header row, then one row per
//                    contribution. Columns (the search page's, minus
//                    address): Contributor Name, Contributor Non Individual,
//                    Contributing PAC Reg No, State, Report Type, Year,
//                    Contribution Date, Amount, Event Date,
//                    Employer/Occupation, Committee. The full 14-column page
//                    layout (with Address, City, Zip) is accepted too.
//   committees_*.tsv the Committee search results: Candidate Name, Comm
//                    Name, Ad Address, Ad City, Ad State, Ad Zip, Office,
//                    Cr District, Party, Treasurer Name, En Id, Id First
//                    Name, Id Last Name, Status.
// The same row can appear in several dumps (a PAC search and an employer
// search overlap); rows are keyed on their content and ingested once.
//
// WRITES. donations rows through insertDonationDeduped after a lookup on
// metadata.oh_sos_row_key, so re-runs and overlapping dumps are idempotent:
//   donor_id      the payer PAC entity (existing FEC rows for AEP's and
//                 FirstEnergy's federal PACs, which also give to Ohio state
//                 candidates and are identified by their FEC id in the
//                 "Contributing PAC Reg No" column; a new pac row for the
//                 state-registered AEP Ohio PAC, reg no CP1227), or a person
//                 entity for an individual contributor matched by employer.
//   recipient_id  a person entity for the candidate behind a candidate
//                 committee (from the committee dump or STUDY_COMMITTEES),
//                 else a pac entity for the committee (caucus, party, PAC).
//   type          'pac' for committee contributors, 'individual' otherwise
//   metadata      source = 'oh_sos', methodology_label, the SOS row fields,
//                 the query the row came from, year.
// Ohio bans corporate treasury contributions to candidates, so the
// hyperscalers appear here only through their PACs and employees.
//
// Usage:
//   node scripts/ingest/oh-sos-contributions.js --dry-run     # parse, resolve, print counts, write nothing
//   node scripts/ingest/oh-sos-contributions.js               # full run
//   node scripts/ingest/oh-sos-contributions.js --input-dir /path/to/dumps
//   node scripts/ingest/oh-sos-contributions.js --reconcile-only

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  supabase,
  upsertEntity, resolveDistinctPerson, upsertRelationship, insertDonationDeduped, refreshHomepageStatsCache,
} = require("./_lib");

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
function argVal(flag, dflt) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}
const INPUT_DIR = argVal("--input-dir", path.join(__dirname, "data", "oh-sos"));
const DATE_FROM = argVal("--date-from", "2023-01-01");
const INGESTED_AT = new Date().toISOString();
const SEARCH_URL = "https://www6.ohiosos.gov/ords/f?p=CFDISCLOSURE:2";
const METHOD_LABEL = "Ohio state campaign contributions (SOS, reported by recipient)";

// ---------------------------------------------------------------------------
// Payer set. A contributor row is attributed to a payer by its PAC reg no
// first (FEC ids are stable; filers misspell names) and then by name. The
// internal_key points at the existing FEC entity where one exists so the
// Ohio giving lands on the same row as the federal giving.
// ---------------------------------------------------------------------------
const PAYERS = [
  { key: "aep_pac", internal_key: "fec_committee:C00096842", reg_nos: ["C00096842"],
    name_re: /AMERICAN ELECTRIC POWER|^AEP\b|COMMITTEE FOR RESP/i,
    name: "AMERICAN ELECTRIC POWER COMMITTEE FOR RESPONSIBLE GOVERNMENT", type: "pac", sectors: ["utilities"], sponsor: "American Electric Power",
    description: "American Electric Power's federal PAC (FEC C00096842), which also gives to Ohio state candidates and files those gifts with the Ohio Secretary of State." },
  { key: "aep_ohio_pac", internal_key: "oh_sos_committee:CP1227", reg_nos: ["CP1227"],
    name_re: /AMERICAN ELECTRIC POWER.*OHIO COMMITTEE|AEP OHIO/i,
    name: "American Electric Power Ohio Committee for Responsible Government (AEP Ohio PAC)", type: "pac", sectors: ["utilities"], sponsor: "AEP Ohio",
    description: "AEP Ohio's state-registered political action committee (Ohio SOS reg. no. CP1227), the committee the study calls the AEP Ohio PAC." },
  { key: "aep_corporate", internal_key: "oh_sos_filer:american-electric-power-service-corporation", reg_nos: [],
    name_re: /AMERICAN ELECTRIC POWER (SERVICE )?CORP/i, corporate: true,
    name: "American Electric Power Service Corporation", type: "organization", sectors: ["utilities"], sponsor: "American Electric Power",
    description: "AEP's service company, giving corporate (treasury) money where Ohio law allows it: party building funds. Not a PAC." },
  { key: "firstenergy_pac", internal_key: "fec_committee:C00140855", reg_nos: ["C00140855"],
    name_re: /FIRST ?ENERGY/i,
    name: "FIRSTENERGY CORP POLITICAL ACTION COMMITTEE", type: "pac", sectors: ["utilities"], sponsor: "FirstEnergy",
    description: "FirstEnergy Corp.'s federal PAC (FEC C00140855), which also gives to Ohio state candidates." },
  { key: "firstenergy_ohio_pac", internal_key: "oh_sos_committee:firstenergy-ohio", reg_nos: [],
    name_re: /FIRST ?ENERGY.*(OHIO|STATE)/i,
    name: "FirstEnergy Ohio PAC", type: "pac", sectors: ["utilities"], sponsor: "FirstEnergy",
    description: "FirstEnergy's Ohio-registered political action committee (Ohio SOS filer)." },
  { key: "ohio_data_center_coalition", internal_key: "oh_sos_committee:ohio-data-center-coalition", reg_nos: [],
    name_re: /DATA CENTER COALITION/i,
    name: "Ohio Data Center Coalition", type: "pac", sectors: ["tech_ai"], sponsor: "Ohio Data Center Coalition",
    description: "Ohio data center industry committee (Ohio SOS filer)." },
  { key: "amazon_pac", internal_key: "fec_committee:C00360354", reg_nos: ["C00360354"], name_re: /AMAZON/i,
    name: "AMAZON.COM SERVICES LLC SEPARATE SEGREGATED FUND (AMAZON PAC)", type: "pac", sectors: ["tech_ai"], sponsor: "Amazon", description: "Amazon's federal PAC (FEC C00360354)." },
  { key: "google_pac", internal_key: "fec_committee:C00428623", reg_nos: ["C00428623"], name_re: /GOOGLE|ALPHABET|NETPAC/i,
    name: "GOOGLE LLC NETPAC", type: "pac", sectors: ["tech_ai"], sponsor: "Google", description: "Google's federal PAC (FEC C00428623)." },
  { key: "meta_pac", internal_key: "pac_meta", reg_nos: ["C00502906"], name_re: /META PLATFORMS|FACEBOOK/i,
    name: "Meta Platforms PAC", type: "pac", sectors: ["tech_ai"], sponsor: "Meta", description: "Meta's federal PAC (FEC C00502906)." },
  { key: "microsoft_pac", internal_key: "fec_committee:C00227546", reg_nos: ["C00227546"], name_re: /MICROSOFT/i,
    name: "MICROSOFT CORPORATION POLITICAL ACTION COMMITTEE", type: "pac", sectors: ["tech_ai"], sponsor: "Microsoft", description: "Microsoft's federal PAC (FEC C00227546)." },
  { key: "oracle_pac", internal_key: "oh_sos_committee:oracle-pac", reg_nos: [], name_re: /ORACLE/i,
    name: "Oracle America Inc. PAC", type: "pac", sectors: ["tech_ai"], sponsor: "Oracle", description: "Oracle's PAC as it files with the Ohio Secretary of State." },
  { key: "qts", internal_key: "oh_sos_committee:qts", reg_nos: [], name_re: /\bQTS\b|QUALITY TECHNOLOGY SERVICES/i,
    name: "QTS Data Centers (Ohio SOS filer)", type: "pac", sectors: ["tech_ai"], sponsor: "QTS", description: "QTS as it files with the Ohio Secretary of State." },
  { key: "softbank", internal_key: "oh_sos_committee:softbank", reg_nos: [], name_re: /SOFTBANK/i,
    name: "SoftBank (Ohio SOS filer)", type: "pac", sectors: ["tech_ai"], sponsor: "SoftBank", description: "SoftBank as it files with the Ohio Secretary of State." },
];

// Individual contributors are attributed to a sponsor by the
// Employer/Occupation column. Matches are substring, case-insensitive;
// EXCLUDE_EMPLOYER stops "META" from catching "METAL".
const EMPLOYER_RULES = [
  { sponsor: "American Electric Power", re: /AMERICAN ELECTRIC|\bAEP\b/i, sectors: ["utilities"] },
  { sponsor: "FirstEnergy", re: /FIRST ?ENERGY/i, sectors: ["utilities"] },
  { sponsor: "Amazon", re: /AMAZON|\bAWS\b/i, sectors: ["tech_ai"] },
  { sponsor: "Google", re: /GOOGLE|ALPHABET/i, sectors: ["tech_ai"] },
  { sponsor: "Meta", re: /\bMETA\b(?!L)|FACEBOOK/i, sectors: ["tech_ai"] },
  { sponsor: "Microsoft", re: /MICROSOFT/i, sectors: ["tech_ai"] },
  { sponsor: "QTS", re: /\bQTS\b|QUALITY TECHNOLOGY/i, sectors: ["tech_ai"] },
  { sponsor: "Oracle", re: /ORACLE/i, sectors: ["tech_ai"] },
  { sponsor: "SoftBank", re: /SOFTBANK/i, sectors: ["tech_ai"] },
];

// The study's Ohio politician set: committee name as the SOS spells it ->
// candidate. Checked by hand against the SOS committee directory on
// 2026-10-14 so these resolve even without a committees_*.tsv dump.
// `entity_id` points at an existing person row where one exists.
const STUDY_COMMITTEES = {
  "DEWINE HUSTED FOR OHIO": { candidate: "Mike DeWine", office: "GOVERNOR", party: "REPUBLICAN", note: "joint DeWine-Husted committee; attributed to the governor" },
  "JON HUSTED FOR OHIO": { candidate: "Jon Husted", office: "GOVERNOR", party: "REPUBLICAN", entity_id: "085c97c2-1d5b-42f0-b71b-0a444b1a400a" },
  "MATT HUFFMAN FOR OHIO": { candidate: "Matt Huffman", office: "HOUSE", district: "78", party: "REPUBLICAN", role: "Speaker of the Ohio House" },
  "CITIZENS FOR MCCOLLEY": { candidate: "Rob McColley", office: "SENATE", district: "1", party: "REPUBLICAN", role: "President of the Ohio Senate" },
  "VIVEK RAMASWAMY AND ROB MCCOLLEY FOR OHIO": { candidate: "Rob McColley", office: "LIEUTENANT GOVERNOR", party: "REPUBLICAN", note: "joint Ramaswamy-McColley 2026 ticket committee; attributed to McColley, the study's gatekeeper" },
  "CHAVEZ FOR OHIO": { candidate: "Brian Chavez", office: "SENATE", district: "30", party: "REPUBLICAN" },
  "KENT SMITH COMMITTEE": { candidate: "Kent Smith", office: "SENATE", district: "21", party: "DEMOCRAT" },
  "CITIZENS FOR BLESSING": { candidate: "Louis Blessing", office: "SENATE", district: "8", party: "REPUBLICAN" },
  "FRIENDS OF TRISTAN RADER": { candidate: "Tristan Rader", office: "HOUSE", district: "13", party: "DEMOCRAT" },
  "KLOPFENSTEIN FOR OHIO": { candidate: "Roy Klopfenstein", office: "HOUSE", district: "82", party: "REPUBLICAN", role: "HB 15 primary sponsor" },
};

// Transparency USA's figure for the AEP Ohio PAC (committee page read
// 2026-10-14; "Data through 06/30/2026").
const TUSA_AEP_OHIO = { contributions: 13157, expenditures: 15750,
  url: "https://www.transparencyusa.org/oh/committee/american-electric-power-ohio-committee-for-responsible-government-10284-pac" };

// ---------------------------------------------------------------------------
// Input parsing
// ---------------------------------------------------------------------------
function readTsv(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const meta = [];
  let header = null;
  const rows = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (line.startsWith("#")) { meta.push(line); continue; }
    const cells = line.split("\t");
    if (!header) { header = cells.map((h) => h.trim()); continue; }
    const row = {};
    header.forEach((h, i) => { row[h] = (cells[i] || "").trim(); });
    rows.push(row);
  }
  return { meta, header: header || [], rows };
}

function money(s) {
  const n = Number(String(s).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : NaN;
}
function isoDate(mdy) {
  const m = String(mdy).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}
function slugify(s) {
  return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function clean(s) { return (s || "").replace(/^-$/, "").trim(); }

// Load committee directory dumps: Comm Name -> info
function loadDirectory() {
  const dir = new Map();
  if (!fs.existsSync(INPUT_DIR)) return dir;
  for (const f of fs.readdirSync(INPUT_DIR).filter((n) => /^committees_.*\.tsv$/.test(n))) {
    const { rows } = readTsv(path.join(INPUT_DIR, f));
    for (const r of rows) {
      const comm = (r["Comm Name"] || "").toUpperCase().trim();
      if (!comm) continue;
      dir.set(comm, {
        candidate_sos: clean(r["Candidate Name"]), office: clean(r["Office"]), district: clean(r["Cr District"]),
        party: clean(r["Party"]), en_id: clean(r["En Id"]), first: clean(r["Id First Name"]), last: clean(r["Id Last Name"]),
        status: clean(r["Status"]), comm_name: r["Comm Name"].trim(),
      });
    }
  }
  return dir;
}

// Load contribution dumps -> deduplicated rows with a stable key
function loadContributions() {
  const byKey = new Map();
  const files = fs.existsSync(INPUT_DIR) ? fs.readdirSync(INPUT_DIR).filter((n) => /^contrib_.*\.tsv$/.test(n)).sort() : [];
  const perFile = [];
  for (const f of files) {
    const { meta, rows } = readTsv(path.join(INPUT_DIR, f));
    const query = (meta.find((m) => m.startsWith("#QUERY")) || "").replace(/^#QUERY\s*/, "");
    let kept = 0;
    for (const r of rows) {
      const rec = {
        contributor: clean(r["Contributor Name"]),
        non_individual: clean(r["Contributor Non Individual"]),
        reg_no: clean(r["Contributing PAC Reg No"]).toUpperCase().replace(/O/g, "0").replace(/^C0+0?(\d{5,6})$/, (m, d) => `C${d.padStart(8, "0")}`),
        reg_no_raw: clean(r["Contributing PAC Reg No"]),
        recipient_reg: clean(r["Recipient PAC Reg No"] || "").toUpperCase(),
        state: clean(r["State"]),
        report_type: clean(r["Report Type"]),
        report_year: clean(r["Year"]),
        date: isoDate(r["Contribution Date"]),
        amount: money(r["Amount"]),
        event_date: isoDate(r["Event Date"]),
        employer: clean(r["Employer/Occupation"]),
        committee: (r["Committee"] || "").trim(),
        file: f, query,
      };
      if (!rec.date || !Number.isFinite(rec.amount) || rec.amount <= 0 || !rec.committee) continue;
      if (rec.date < DATE_FROM) continue;
      const key = crypto.createHash("sha1").update([rec.contributor, rec.non_individual, rec.reg_no_raw, rec.report_type, rec.report_year, rec.date, rec.amount, rec.committee].join("|")).digest("hex").slice(0, 20);
      rec.row_key = key;
      if (!byKey.has(key)) { byKey.set(key, rec); kept++; }
    }
    perFile.push({ file: f, rows: rows.length, kept, query });
  }
  return { rows: Array.from(byKey.values()), perFile };
}

// ---------------------------------------------------------------------------
// Attribution: which payer (or employer-matched individual) a row belongs to
// ---------------------------------------------------------------------------
// A non-individual contributor row is political giving only when it is a
// committee: a PAC reg no, or a name that says so. Everything else under a
// company name in the SOS data is a vendor refund or other income (Amazon
// marketplace refunds of $28, Google Ads credits), not a contribution.
function looksLikeVendorRefund(rec) {
  if (/REFUND|MARKETPLACE|\.COM\b|\bADS\b|\bLLC\b/i.test(`${rec.non_individual} ${rec.employer}`)) return true;
  if (rec.reg_no || /\bPAC\b|COMMITTEE|POLITICAL|NETPAC|\bFUND\b|RESPONSIBLE GOV|RESP GOVT|SERVICE CORP/i.test(rec.non_individual)) return false;
  // A bare company name with no reg no: a PAC check is round dollars and
  // at least $100 (Ohio bans corporate treasury gifts, so "AMERICAN
  // ELECTRIC POWER $7,500" is the PAC); "$28.02" is a refund.
  return rec.amount % 1 !== 0 || rec.amount < 100;
}

function attribute(rec) {
  if (rec.non_individual) {
    if (looksLikeVendorRefund(rec)) return { kind: "vendor_or_refund" };
    // A company-named gift with no PAC reg no to a ballot-issue committee
    // (recipient reg no "BI...") is corporate treasury money, which Ohio
    // allows for issue campaigns; it belongs to the corporate payer, not
    // the PAC that shares the name.
    if (!rec.reg_no && /^BI/.test(rec.recipient_reg)) {
      const corp = PAYERS.find((p) => p.corporate && p.name_re.test(rec.non_individual + " CORP"));
      if (corp) return { kind: "pac", payer: corp, conflict: null };
    }
    const byReg = PAYERS.find((p) => p.reg_nos.includes(rec.reg_no));
    if (byReg) {
      // The filer typed a reg no that belongs to one committee and a name
      // that reads like another (AEP Ohio PAC rows carrying the federal
      // PAC's FEC id). The reg no wins; the conflict is recorded on the row.
      const nameSaysOhio = /OHIO COMMITTEE/i.test(rec.non_individual);
      const conflict = byReg.key === "aep_pac" && nameSaysOhio ? "name reads as the AEP Ohio PAC but the filer gave the federal PAC's FEC id C00096842" : null;
      return { kind: "pac", payer: byReg, conflict };
    }
    // Name match: the state-registered AEP Ohio PAC before AEP's federal PAC,
    // since "AMERICAN ELECTRIC POWER OHIO COMMITTEE ..." matches both.
    const rank = (p) => (p.key === "aep_ohio_pac" ? 0 : p.corporate ? 1 : 2);
    const ohioFirst = [...PAYERS].sort((a, b) => rank(a) - rank(b));
    const byName = ohioFirst.find((p) => p.name_re.test(rec.non_individual));
    if (byName) return { kind: "pac", payer: byName };
    return { kind: "other_committee" };
  }
  if (rec.contributor) {
    const rule = EMPLOYER_RULES.find((e) => e.re.test(rec.employer));
    if (rule) return { kind: "individual", rule };
    return { kind: "individual_unmatched" };
  }
  return { kind: "blank" };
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
  const existing = await findByKey(p.internal_key);
  let id;
  if (existing) {
    id = existing.id;
    await patchEntity(id, {}, { oh_sos_filer: true, ...(p.reg_nos.length ? { oh_sos_reg_no: p.reg_nos[0] } : {}) });
  } else if (DRY) {
    id = `dry:${p.internal_key}`;
  } else {
    id = await upsertEntity({
      name: p.name, type: p.type, description: p.description, internal_key: p.internal_key,
      external_ids: { ...(p.reg_nos.length ? { oh_sos_reg_no: p.reg_nos[0] } : {}) },
      metadata: { state: "OH", oh_sos_filer: true, sponsor: p.sponsor, study_role: "data_center_payer", ...(p.reg_nos.length ? { oh_sos_reg_no: p.reg_nos[0] } : {}) },
      sectors: p.sectors,
    });
  }
  entityCache.set(p.internal_key, id);
  return id;
}

// Individual contributor keyed by name + employer as filed.
async function ensureIndividualEntity(rec, rule) {
  const key = `oh_sos_contributor:${slugify(rec.contributor)}|${slugify(rec.employer).slice(0, 40)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) {
    id = existing.id;
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    const nm = titleCase(rec.contributor);
    const distinct = await resolveDistinctPerson({ name: nm, internal_key: key,
      variants: [`${nm} (Ohio contributor)`, `${nm} (Ohio contributor, ${titleCase(rec.employer || "no employer")})`] });
    id = distinct.id || await upsertEntity({
      name: distinct.name, type: "person",
      description: `Ohio campaign contributor; employer/occupation reported as "${rec.employer}" (Ohio Secretary of State).`,
      internal_key: key,
      metadata: { state: "OH", oh_sos_employer: rec.employer, oh_sos_contributor_state: rec.state, employer_sponsor: rule.sponsor, source: "oh_sos" },
      sectors: rule.sectors,
    });
  }
  entityCache.set(key, id);
  return id;
}

function titleCase(s) {
  return String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => `Mc${c.toUpperCase()}`);
}

// Candidate behind a committee: person keyed oh_sos_candidate:<slug>.
// entities has a unique (lower(name), type) index, and upsertEntity's
// duplicate fallback would silently return an unrelated person row that
// happens to carry the same name (an FEC contributor). Check first and
// suffix the state so the candidate gets a row of their own.
async function uniquePersonName(name) {
  const { data, error } = await supabase.from("entities").select("id, external_ids")
    .eq("type", "person").ilike("name", name).limit(1);
  if (error) throw error;
  if (!data || !data.length) return name;
  return `${name} (Ohio)`;
}

async function ensureCandidateEntity(info, committeeName) {
  const key = `oh_sos_candidate:${slugify(info.candidate)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  const meta = {
    state: "OH", oh_sos_candidate_name: info.candidate, oh_sos_committee_name: committeeName,
    oh_sos_office: info.office || null, oh_sos_district: info.district || null, oh_sos_party: info.party || null,
    ...(info.en_id ? { oh_sos_entity_id: info.en_id } : {}), ...(info.role ? { role: info.role } : {}),
  };
  if (existing) {
    id = existing.id;
  } else if (info.entity_id) {
    id = info.entity_id;
    await patchEntity(id, { internal_key: key }, meta);
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    id = await upsertEntity({
      name: await uniquePersonName(info.candidate), type: "person",
      description: `Ohio candidate${info.office ? ` for ${titleCase(info.office)}${info.district ? ` district ${info.district}` : ""}` : ""}${info.party ? ` (${titleCase(info.party)})` : ""}${info.role ? `; ${info.role}` : ""}; committee: ${committeeName} (Ohio Secretary of State).`,
      internal_key: key,
      external_ids: { ...(info.en_id ? { oh_sos_entity_id: info.en_id } : {}) },
      metadata: meta,
    });
  }
  entityCache.set(key, id);
  return id;
}

// Committee with no candidate: pac keyed oh_sos_committee:<slug>.
async function ensureCommitteeEntity(committeeName, info) {
  const key = `oh_sos_committee:${slugify(committeeName)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) {
    id = existing.id;
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    id = await upsertEntity({
      name: committeeName, type: "pac",
      description: `Ohio political committee${info && info.party ? ` (${titleCase(info.party)})` : ""}; filer with the Ohio Secretary of State.`,
      internal_key: key,
      metadata: { state: "OH", oh_sos_committee_name: committeeName, ...(info && info.en_id ? { oh_sos_entity_id: info.en_id } : {}), ...(info && info.party ? { oh_sos_party: info.party } : {}) },
    });
  }
  entityCache.set(key, id);
  return id;
}

// Candidate display name from the directory's "LAST, FIRST M" form.
function candidateDisplay(info) {
  if (info.first && info.last) return `${titleCase(info.first)} ${titleCase(info.last)}`;
  // "RUSSO, CATHERINE ALLISON" -> "Catherine Allison Russo" (all given names kept)
  const m = (info.candidate_sos || "").match(/^([^,]+),\s*(.+)$/);
  return m ? `${titleCase(m[2].trim().replace(/\s+/g, " "))} ${titleCase(m[1].trim())}` : titleCase(info.candidate_sos || "");
}

const resolution = { study: 0, directory: 0, committee: 0 };
const recipientCache = new Map();

async function resolveRecipient(committeeName, directory) {
  const name = committeeName.toUpperCase().trim();
  if (recipientCache.has(name)) return recipientCache.get(name);
  let result;
  const study = STUDY_COMMITTEES[name];
  const dirInfo = directory.get(name);
  if (study) {
    resolution.study++;
    const info = { ...study, en_id: dirInfo ? dirInfo.en_id : undefined };
    result = { kind: "candidate", entity_id: await ensureCandidateEntity(info, committeeName), info };
  } else if (dirInfo && dirInfo.candidate_sos) {
    resolution.directory++;
    const info = { candidate: candidateDisplay(dirInfo), office: dirInfo.office, district: dirInfo.district, party: dirInfo.party, en_id: dirInfo.en_id };
    result = { kind: "candidate", entity_id: await ensureCandidateEntity(info, committeeName), info };
  } else {
    resolution.committee++;
    result = { kind: "committee", entity_id: await ensureCommitteeEntity(committeeName, dirInfo), info: dirInfo || {} };
  }
  recipientCache.set(name, result);
  return result;
}

// ---------------------------------------------------------------------------
// Ingest
// ---------------------------------------------------------------------------
// Row keys already in the database, loaded once. A per-row lookup on
// metadata->>oh_sos_row_key has no index and scans the whole donations
// table; metadata->>source is indexed.
async function loadIngestedKeys() {
  const keys = new Set();
  if (DRY) return keys;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase.from("donations").select("metadata->>oh_sos_row_key")
      .filter("metadata->>source", "eq", "oh_sos").range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) keys.add(String(d.oh_sos_row_key));
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return keys;
}

async function run() {
  const directory = loadDirectory();
  const { rows, perFile } = loadContributions();
  console.log(`input ${INPUT_DIR}: ${perFile.length} contribution dumps, ${rows.length} distinct rows on/after ${DATE_FROM}; ${directory.size} committees in directory dumps`);
  for (const f of perFile) console.log(`  ${f.file}: ${f.rows} rows (${f.kept} new) ${f.query ? `[${f.query}]` : ""}`);

  const counts = { rows: 0, inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, other_committee: 0, individual_unmatched: 0, blank: 0 };
  const ingestedKeys = await loadIngestedKeys();
  if (ingestedKeys.size) console.log(`${ingestedKeys.size} oh_sos rows already in the database`);
  const byPayer = new Map(); // payer label -> { total, n, byYear, byRecipient }
  const add = (label, year, recipient, amount) => {
    if (!byPayer.has(label)) byPayer.set(label, { total: 0, n: 0, byYear: new Map(), byRecipient: new Map() });
    const s = byPayer.get(label);
    s.total += amount; s.n++;
    s.byYear.set(year, (s.byYear.get(year) || 0) + amount);
    s.byRecipient.set(recipient, (s.byRecipient.get(recipient) || 0) + amount);
  };

  for (const rec of rows) {
    const attr = attribute(rec);
    if (attr.kind === "other_committee" || attr.kind === "individual_unmatched" || attr.kind === "blank" || attr.kind === "vendor_or_refund") { counts[attr.kind] = (counts[attr.kind] || 0) + 1; continue; }
    let donorId, label, type;
    if (attr.kind === "pac") {
      donorId = await ensurePayerEntity(attr.payer);
      label = attr.payer.name; type = attr.payer.corporate ? "corporate" : "pac";
    } else {
      donorId = await ensureIndividualEntity(rec, attr.rule);
      label = `${attr.rule.sponsor} employees (by employer field)`; type = "individual";
    }
    const resolved = await resolveRecipient(rec.committee, directory);
    counts.rows++;
    const year = Number(rec.date.slice(0, 4));
    add(label, year, resolved.info.candidate || rec.committee, rec.amount);
    const row = {
      donor_id: donorId,
      recipient_id: resolved.entity_id,
      amount: rec.amount,
      date: rec.date,
      cycle: null,
      type,
      source_url: SEARCH_URL,
      metadata: {
        source: "oh_sos",
        state: "OH",
        methodology_label: METHOD_LABEL,
        reported_by: "recipient",
        oh_sos_row_key: rec.row_key,
        oh_sos_query: rec.query,
        oh_sos_dump_file: rec.file,
        oh_sos_contributor_name: rec.contributor || null,
        oh_sos_contributor_non_individual: rec.non_individual || null,
        oh_sos_contributing_pac_reg_no: rec.reg_no_raw || null,
        oh_sos_contributor_state: rec.state || null,
        oh_sos_report_type: rec.report_type,
        oh_sos_report_year: rec.report_year,
        oh_sos_event_date: rec.event_date,
        oh_sos_employer_occupation: rec.employer || null,
        oh_sos_recipient_committee: rec.committee,
        ...(resolved.info.candidate ? { oh_sos_candidate_name: resolved.info.candidate, oh_sos_office: resolved.info.office || null, oh_sos_district: resolved.info.district || null, oh_sos_party: resolved.info.party || null } : {}),
        ...(resolved.info.note ? { attribution_note: resolved.info.note } : {}),
        ...(attr.kind === "pac" ? { payer_key: attr.payer.key, sponsor: attr.payer.sponsor } : { employer_sponsor: attr.rule.sponsor }),
        ...(attr.conflict ? { attribution_conflict: attr.conflict } : {}),
        year,
        ingested_at: INGESTED_AT,
      },
    };
    if (DRY) { counts.inserted++; continue; }
    if (ingestedKeys.has(rec.row_key)) { counts.duplicate++; continue; }
    const outcome = await insertDonationDeduped(row);
    counts[outcome] = (counts[outcome] || 0) + 1;
  }

  console.log(`\nrows attributed to the payer set: ${counts.rows}; skipped: ${counts.other_committee} other committees, ${counts.vendor_or_refund || 0} vendor refunds / other income under a company name, ${counts.individual_unmatched} individuals with no payer employer, ${counts.blank} blank`);
  console.log(`inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}`);
  console.log(`recipient resolution: ${resolution.study} study-set committees, ${resolution.directory} from the committee directory, ${resolution.committee} committees without a candidate (pac rows)`);
  console.log("\n=== Totals by payer ===");
  for (const [label, s] of Array.from(byPayer.entries()).sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${label}: $${s.total.toLocaleString()} in ${s.n} rows; by year ${Array.from(s.byYear.entries()).sort().map(([y, v]) => `${y} $${v.toLocaleString()}`).join(", ")}`);
    const top = Array.from(s.byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log(`  top recipients: ${top.map(([n, v]) => `${n} $${v.toLocaleString()}`).join("; ")}`);
  }
  console.log("\n=== Study politician set ===");
  const seen = new Set();
  for (const [comm, info] of Object.entries(STUDY_COMMITTEES)) {
    if (seen.has(info.candidate)) continue;
    seen.add(info.candidate);
    const parts = [];
    for (const [label, s] of byPayer.entries()) {
      const v = s.byRecipient.get(info.candidate);
      if (v) parts.push(`${label} $${v.toLocaleString()}`);
    }
    console.log(`  ${info.candidate}: ${parts.length ? parts.join("; ") : "$0 from the payer set"}`);
    void comm;
  }
  return byPayer;
}

async function reconcile(byPayer) {
  console.log("\n=== Reconciliation: AEP Ohio PAC (CP1227) vs Transparency USA ===");
  let ours = 0, n = 0;
  if (byPayer) {
    const s = byPayer.get(PAYERS.find((p) => p.key === "aep_ohio_pac").name);
    if (s) { ours = s.total; n = s.n; }
  } else {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("donations").select("amount")
        .filter("metadata->>source", "eq", "oh_sos").filter("metadata->>payer_key", "eq", "aep_ohio_pac").range(from, from + 999);
      if (error) throw error;
      for (const d of data || []) { ours += Number(d.amount); n++; }
      if (!data || data.length < 1000) break;
    }
  }
  console.log(`AEP Ohio PAC giving to SOS-filing committees since ${DATE_FROM}: $${ours.toLocaleString()} in ${n} rows.`);
  console.log(`Transparency USA shows $${TUSA_AEP_OHIO.expenditures.toLocaleString()} total expenditures and $${TUSA_AEP_OHIO.contributions.toLocaleString()} total contributions for the committee (${TUSA_AEP_OHIO.url}), ` +
    `and its top payees are Columbus city candidates (Ginther $7,500; Wyche, Remy, Hardin $2,500 each) who file with the Franklin County Board of Elections, not the SOS, so they are outside this ingest. ` +
    `Ours = ${TUSA_AEP_OHIO.expenditures ? (100 * ours / TUSA_AEP_OHIO.expenditures).toFixed(1) : "n/a"}% of TUSA's expenditure figure; the state-filed slice reconciles only once the PAC's own expenditure report (Advanced Search > Expenditures) is pulled, which the dumps here do not yet include.`);
}

async function main() {
  console.log(`Ohio SOS contributions${DRY ? " [DRY RUN]" : ""}; input ${INPUT_DIR}`);
  let byPayer = null;
  if (!RECONCILE_ONLY) byPayer = await run();
  await reconcile(byPayer);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}

main().catch((e) => { console.error(e); process.exit(1); });
void upsertRelationship;
