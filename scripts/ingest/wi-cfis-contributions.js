// scripts/ingest/wi-cfis-contributions.js
//
// Wisconsin state campaign money for the data center study
// (docs/reports/QPQ-Data-Center-Study.md, ticket DC-7 in
// docs/reports/WORK-PLAN.md). The study's Wisconsin money rows came from
// WEC Energy Group's own disclosure page, which gives a yearly total with
// no recipients; this script replaces them with the itemized primary rows
// from the Wisconsin Ethics Commission's campaign finance system.
//
// SOURCE. The Ethics Commission replaced CFIS (cfis.wi.gov) with "Sunshine"
// at https://campaignfinance.wi.gov in August 2025; cfis.wi.gov now 301s
// there. Sunshine is a Next.js app over a tRPC API that needs no login for
// public data (probed 2026-10-14):
//
//   GET /api/trpc/entity.searchEntities?input={"json":{"searchQuery":"WEC Energy","limit":20,"entityTypes":[3]}}
//       registrant lookup (entityTypes 3 = Registrant/committee); returns the
//       entity id, committee type and assigned committee id.
//   GET /api/trpc/publicFrontendApi.getTransactionsTotalCount?input={"json":{"fromId":[651778],"dateFrom":"2025-01-01","dateTo":"2025-12-31"}}
//   GET /api/trpc/publicFrontendApi.getTransactions?input={"json":{...same filter...,"take":20,"skip":0,"sortBy":"date","sortDirection":"desc"}}
//       the Transaction Search behind /browse-data/transactions. Filter keys
//       (from the page bundle): fromId / toId (arrays of entity ids),
//       dateFrom, dateTo, amountFrom, amountTo, createdByEntityId,
//       committeeTypeId, transactionType, transactionCategory,
//       transactionPurpose, reportId, searchTerm/searchField.
//   GET /api/data-download/transactions?queryParams={"fromId":[651778],"dateFrom":"2023-01-01","dateTo":"2026-12-31"}
//       the page's "Download results" button: the same filter as CSV, up
//       to 100,000 rows. 60 columns incl. transaction id, date, amount,
//       contributor/payee entity ids and names, transaction type/category/
//       purpose, final recipient (for conduit rows), the filing registrant
//       and the report the row came from.
//   GET /api/data-download/committees?queryParams={}
//       the Registrant directory as CSV (10,327 rows): assigned committee
//       id, name, type, Candidate Name, party, ballot events (office).
//   GET /api/trpc/entity.getEntityBasicData?input={"json":<entityId>}
//       entity id -> assigned committee id, which joins a transaction's
//       payee to the directory row (the transaction CSV carries entity ids,
//       the directory carries assigned ids).
//
// robots.txt asks for a 10 s crawl delay; this script makes a few dozen
// requests per run at --delay-ms (default 1000) and caches every download
// under --cache-dir so a re-run refetches nothing.
//
// WHICH SIDE OF THE LEDGER. Every contribution appears twice in Sunshine:
// once in the payer committee's report (a Disbursement with purpose
// "Contribution to Committee") and once in the recipient's report (a
// Contribution), usually on different dates and sometimes under a
// different name (a caucus committee's segregated fund). Ingesting both
// would double count, so this script takes the PAYER side only, which is
// the complete set for a PAC and the one that reconciles to WEC's own
// disclosure page to the dollar. Conduit money is taken from the conduit's
// own report (transaction type "Conduit Contribution"): the row names the
// individual who gave (the conduit's "payee") and the committee that
// received it (the "final recipient").
//
// WRITES. donations rows through insertDonationDeduped, after a lookup on
// metadata.wi_cfis_transaction_id so re-runs are idempotent:
//   donor_id      PAC rows: the Wisconsin-registered PAC (a new pac entity,
//                 wi_cfis_committee:<assigned id>; WEC's Wisconsin PAC is not
//                 its federal PAC, which already exists as C00099945).
//                 Conduit rows: a person entity for the individual
//                 (wi_cfis_entity:<entity id>), with the conduit and its
//                 sponsor in metadata.
//   recipient_id  a person entity for the candidate behind a State
//                 Candidate committee (wi_cfis_candidate:<slug>, or an
//                 existing row named in KNOWN_PEOPLE), else a pac entity for
//                 the committee (caucus, party, PAC, segregated fund).
//   type          'pac' for PAC rows, 'individual' for conduit rows
//   metadata      source = 'wi_cfis', methodology_label, reported_by, the
//                 Sunshine transaction / entity / committee / report ids,
//                 candidate name, committee type, party, office, year.
// Disbursements to anything other than a registered committee (bank fees,
// refunds, unitemized) are skipped and counted.
//
// NOT AVAILABLE FROM THIS SOURCE. Wisconsin dropped employer disclosure in
// 2015 (Act 117); contributors report an occupation category only, so the
// study's "executives by employer" cannot be pulled here. The payer set's
// tech companies (Vantage, Oracle, OpenAI, Microsoft, Meta) have no
// Wisconsin committee with activity in the period: Microsoft Corporation
// PAC (0501162) is registered with zero transactions since 2023; the
// others appear only as vendors paid by campaigns. Local candidates (Port
// Washington, Menomonie) file with their municipal clerk, not with the
// Ethics Commission, and are not in Sunshine.
//
// Usage:
//   node scripts/ingest/wi-cfis-contributions.js --dry-run         # download, parse, print counts, write nothing
//   node scripts/ingest/wi-cfis-contributions.js                   # full run, 2023-01-01 to today
//   node scripts/ingest/wi-cfis-contributions.js --payers 0500313  # one payer (assigned committee id)
//   node scripts/ingest/wi-cfis-contributions.js --reconcile-only  # DB-side totals against WEC's page
//   node scripts/ingest/wi-cfis-contributions.js --date-from 2023-01-01 --date-to 2026-12-31
//   node scripts/ingest/wi-cfis-contributions.js --cache-dir /tmp/wi-cfis --delay-ms 3000

const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  supabase, sleep,
  upsertEntity, resolveDistinctPerson, insertDonationDeduped, refreshHomepageStatsCache,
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
const TODAY = new Date().toISOString().slice(0, 10);
const DATE_FROM = argVal("--date-from", "2023-01-01");
const DATE_TO = argVal("--date-to", TODAY);
const DELAY_MS = Number(argVal("--delay-ms", "1000"));
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "wi-cfis-cache"));
const PAYER_FILTER = argVal("--payers", "").split(",").map((s) => s.trim()).filter(Boolean);

const BASE = "https://campaignfinance.wi.gov";
const INGESTED_AT = new Date().toISOString();
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";

// ---------------------------------------------------------------------------
// Payer set. Sunshine entity ids and assigned committee ids were looked up
// with entity.searchEntities on 2026-10-14. `kind` is 'pac' (the committee's
// own disbursements are the rows) or 'conduit' (its conduit-contribution
// rows are the rows; the donor is the individual).
// ---------------------------------------------------------------------------
const PAYERS = [
  { entity_id: 651778, committee_id: "0500313", kind: "pac",
    name: "WEC Energy Group PAC (Wisconsin state PAC)", sponsor: "WEC Energy Group", sectors: ["utilities"],
    description: "Wisconsin-registered political action committee of WEC Energy Group (We Energies, Wisconsin Public Service); distinct from WEC's federal PAC. Gives to state legislative and statewide candidates and caucus committees." },
  { entity_id: 2104641, committee_id: "0900005", kind: "conduit",
    name: "WEC Energy Group Personal Contribution Account (conduit)", sponsor: "WEC Energy Group", sectors: ["utilities"],
    description: "WEC Energy Group's Wisconsin conduit (\"WEC Energy Group PCA\"): employees' personal contributions routed to state candidates and reported by the conduit." },
  { entity_id: 664167, committee_id: "0500204", kind: "pac",
    name: "Alliant Energy Wisconsin Government Action Committee", sponsor: "Alliant Energy", sectors: ["utilities"],
    description: "Wisconsin-registered PAC of Alliant Energy (Wisconsin Power and Light), the utility serving Meta's Beaver Dam data center." },
  { entity_id: 7819648, committee_id: "0900098", kind: "conduit",
    name: "Alliant Energy Personal Contribution Account (conduit)", sponsor: "Alliant Energy", sectors: ["utilities"],
    description: "Alliant Energy's Wisconsin conduit (\"Alliant Energy PCA\"): employees' personal contributions routed to state candidates." },
  { entity_id: 1914212, committee_id: "0500103", kind: "pac",
    name: "Madison Gas & Electric PAC", sponsor: "Madison Gas & Electric", sectors: ["utilities"],
    description: "Wisconsin-registered PAC of Madison Gas & Electric." },
  { entity_id: 6700750, committee_id: "0900128", kind: "conduit",
    name: "Madison Gas and Electric Company Conduit", sponsor: "Madison Gas & Electric", sectors: ["utilities"],
    description: "Madison Gas & Electric's Wisconsin conduit: employees' personal contributions routed to state candidates." },
];

// Registered but inactive in the period; listed so the run reports them.
const PAYERS_CHECKED_EMPTY = [
  { entity_id: 6475301, committee_id: "0501162", name: "Microsoft Corporation PAC (Wisconsin registrant)" },
];

const METHOD_LABEL = {
  pac: "Wisconsin state campaign contributions (CFIS, reported by payer committee)",
  conduit: "Wisconsin state campaign contributions (CFIS, reported by conduit)",
};

// Candidates in the study's politician set who already have a person row.
// Checked by hand on 2026-10-14 (the rows came from FEC individual-donor
// ingests: Vos of Burlington WI is the Speaker; Habush Sinykin of Whitefish
// Bay is the senator). Keyed by the directory's "Candidate Name".
const KNOWN_PEOPLE = {
  "Robin Vos": "881d9e58-8726-4669-9f12-f465c3c94c9d",
  "Jodi L. Habush Sinykin": "1fc4856d-3d16-4c9f-b7eb-006f5f458f5a",
};

// Local committees (they file with a municipal or county clerk, so the
// Ethics Commission directory lists them as unregistered payees with no
// candidate name). Mapped by hand on 2026-10-14 from the committee name and
// the office it names; recorded on the row as an editorial match.
const LOCAL_COMMITTEES = {
  "Crowley for County Executive": { candidate: "David Carl Crowley", office: "Milwaukee County Executive", party: "Democratic" },
};

// WEC Energy Group's own disclosure of Wisconsin political giving
// (https://www.wecenergygroup.com/csr/political-activities.htm, read
// 2026-10-14). The page's yearly total also includes a "Corporate
// contributions" line that is not candidate money and never appears in
// Sunshine; the PAC and conduit lines are what this script can reconcile.
const WEC_DISCLOSURE = {
  2023: { pac: 44575, conduit: 40060, corporate: 48000, total: 132635 },
  2024: { pac: 116650, conduit: 40175, corporate: 42000, total: 198825 },
  2025: { pac: 65200, conduit: 33745, corporate: 40500, total: 139445 },
  2026: { pac: 35500, conduit: 22899, corporate: 14000, total: 72399, note: "January-June only" },
};

// ---------------------------------------------------------------------------
// Fetch layer: disk cache, polite delay, browser user-agent.
// ---------------------------------------------------------------------------
const stats = { fetched: 0, cached: 0 };
let lastFetchAt = 0;

function cachePath(name) {
  return path.join(CACHE_DIR, name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 180));
}

async function politePause() {
  const wait = lastFetchAt + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastFetchAt = Date.now();
}

async function fetchText(url, cacheName) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cp = cachePath(cacheName);
  if (fs.existsSync(cp) && fs.statSync(cp).size > 0) {
    stats.cached++;
    return fs.readFileSync(cp, "utf8");
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    await politePause();
    try {
      const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/csv,application/json;q=0.9,*/*;q=0.8" } });
      const text = await r.text();
      if (r.status === 200 && text.length > 0) {
        stats.fetched++;
        fs.writeFileSync(cp, text);
        return text;
      }
      console.warn(`  HTTP ${r.status} (${text.length} bytes) for ${url.slice(0, 120)}; retry ${attempt + 1}`);
    } catch (e) {
      console.warn(`  fetch error ${e.message.slice(0, 120)}; retry ${attempt + 1}`);
    }
    await sleep(15_000 * (attempt + 1));
  }
  throw new Error(`could not fetch ${url}`);
}

function trpcUrl(proc, input) {
  return `${BASE}/api/trpc/${proc}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`;
}

async function trpc(proc, input, cacheName) {
  const text = await fetchText(trpcUrl(proc, input), cacheName);
  const body = JSON.parse(text);
  if (body.error) throw new Error(`${proc}: ${JSON.stringify(body.error).slice(0, 200)}`);
  return body.result.data.json;
}

async function downloadCsv(kind, queryParams, cacheName) {
  const url = `${BASE}/api/data-download/${kind}?queryParams=${encodeURIComponent(JSON.stringify(queryParams))}`;
  return fetchText(url, cacheName);
}

// ---------------------------------------------------------------------------
// CSV parsing (RFC 4180: quoted fields may contain commas and newlines).
// ---------------------------------------------------------------------------
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift() || [];
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] || "").trim()])));
}

function isoDate(mdy) {
  const m = String(mdy).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

function slugify(s) {
  return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------------
// Committee directory: assigned committee id -> { name, type, candidate,
// party, office }. One CSV download for the whole registry.
// ---------------------------------------------------------------------------
async function loadDirectory() {
  const text = await downloadCsv("committees", {}, "committees-all.csv");
  const rows = parseCsv(text);
  const dir = new Map();
  for (const r of rows) {
    const id = r["Registrant ID"];
    if (!id) continue;
    const type = (r["Registrant Type"] || "").split("->")[0].trim();
    const subtype = ((r["Registrant Type"] || "").split("->")[1] || "").trim();
    // "2026 Fall General (Date: 11/03/2026, Type: Election) - State Assembly / State Assembly, District No. 27 / ..."
    const events = r["Ballot events"] || "";
    const officeM = events.match(/\)\s*-\s*([^/\n]+?)(?:\s*\/\s*([^/\n]+?))?(?:\s*\/|$)/);
    dir.set(id, {
      committee_id: id,
      name: r["Registrant Name"].trim(),
      type, subtype,
      candidate: r["Candidate Name"] && r["Candidate Name"] !== "N/A" ? r["Candidate Name"].trim() : null,
      party: r["Registrant Party"] && r["Registrant Party"] !== "-" ? r["Registrant Party"].trim() : null,
      office: officeM ? officeM[1].trim() : null,
      district: officeM && officeM[2] ? officeM[2].trim() : null,
      status: r["Registrant Status"],
    });
  }
  return dir;
}

// Entity id -> assigned committee id (cached per entity in the download cache).
const assignedCache = new Map();
async function assignedIdFor(entityId) {
  if (assignedCache.has(entityId)) return assignedCache.get(entityId);
  let assigned = null;
  try {
    const e = await trpc("entity.getEntityBasicData", Number(entityId), `entity-${entityId}.json`);
    assigned = e && e.committee ? e.committee.assignedCommitteeId : null;
  } catch (err) {
    console.warn(`  entity ${entityId}: ${err.message.slice(0, 120)}`);
  }
  assignedCache.set(entityId, assigned);
  return assigned;
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------
const entityCache = new Map(); // internal_key -> entity id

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

function registrantUrl(entityId) {
  return `${BASE}/browse-data/registrant/${entityId}`;
}

async function ensurePayerEntity(p) {
  const key = `wi_cfis_committee:${p.committee_id}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) {
    id = existing.id;
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    id = await upsertEntity({
      name: p.name, type: "pac", description: p.description, internal_key: key,
      external_ids: { wi_cfis_committee_id: p.committee_id, wi_cfis_entity_id: String(p.entity_id) },
      metadata: {
        state: "WI", wi_cfis_committee_id: p.committee_id, wi_cfis_entity_id: p.entity_id,
        wi_cfis_committee_type: p.kind === "conduit" ? "Conduit" : "PAC",
        wi_cfis_url: registrantUrl(p.entity_id), sponsor: p.sponsor, study_role: "data_center_payer",
      },
      sectors: p.sectors,
    });
  }
  entityCache.set(key, id);
  return id;
}

// A committee with no candidate (caucus LCC, party, PAC, segregated fund,
// referendum) becomes a pac entity keyed wi_cfis_committee:<assigned id>.
async function ensureCommitteeEntity(info, entityId) {
  const key = `wi_cfis_committee:${info.committee_id}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) {
    id = existing.id;
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    id = await upsertEntity({
      name: info.name, type: "pac",
      description: `Wisconsin ${info.type}${info.subtype ? ` (${info.subtype})` : ""}${info.party ? `, ${info.party}` : ""}; registered with the Wisconsin Ethics Commission as ${info.committee_id}.`,
      internal_key: key,
      external_ids: { wi_cfis_committee_id: info.committee_id, ...(entityId ? { wi_cfis_entity_id: String(entityId) } : {}) },
      metadata: {
        state: "WI", wi_cfis_committee_id: info.committee_id, wi_cfis_committee_type: info.type,
        wi_cfis_committee_subtype: info.subtype || null, wi_cfis_party: info.party,
        ...(entityId ? { wi_cfis_entity_id: Number(entityId), wi_cfis_url: registrantUrl(entityId) } : {}),
      },
    });
  }
  entityCache.set(key, id);
  return id;
}

// The candidate behind a State Candidate committee becomes a person entity
// keyed wi_cfis_candidate:<name slug> (one row per candidate even when the
// candidate has had several committees), unless KNOWN_PEOPLE names an
// existing row.
// entities has a unique (lower(name), type) index, and upsertEntity's
// duplicate fallback would silently return an unrelated person row that
// happens to carry the same name (an FEC contributor). Check first and
// suffix the state so the candidate gets a row of their own.
async function uniquePersonName(name) {
  const { data, error } = await supabase.from("entities").select("id, external_ids")
    .eq("type", "person").ilike("name", name).limit(1);
  if (error) throw error;
  if (!data || !data.length) return name;
  return `${name} (Wisconsin)`;
}

async function ensureCandidateEntity(info, entityId) {
  const key = `wi_cfis_candidate:${slugify(info.candidate)}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let id;
  const known = KNOWN_PEOPLE[info.candidate];
  const existing = await findByKey(key);
  if (existing) {
    id = existing.id;
  } else if (known) {
    id = known;
    await patchEntity(id, { internal_key: key, wi_cfis_committee_id: info.committee_id }, {
      state: "WI", wi_cfis_candidate_name: info.candidate, wi_cfis_committee_id: info.committee_id,
      wi_cfis_party: info.party, wi_cfis_office: info.office, wi_cfis_district: info.district,
      ...(entityId ? { wi_cfis_url: registrantUrl(entityId) } : {}),
    });
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    id = await upsertEntity({
      name: await uniquePersonName(info.candidate), type: "person",
      description: `Wisconsin candidate${info.office ? ` for ${info.office}${info.district ? `, ${info.district}` : ""}` : ""}${info.party ? ` (${info.party})` : ""}; committee: ${info.name} (Wisconsin Ethics Commission ${info.committee_id}).`,
      internal_key: key,
      external_ids: { wi_cfis_committee_id: info.committee_id },
      metadata: {
        state: "WI", wi_cfis_candidate_name: info.candidate, wi_cfis_committee_id: info.committee_id,
        wi_cfis_committee_name: info.name, wi_cfis_party: info.party, wi_cfis_office: info.office,
        wi_cfis_district: info.district, ...(entityId ? { wi_cfis_url: registrantUrl(entityId) } : {}),
      },
    });
  }
  entityCache.set(key, id);
  return id;
}

// The individual behind a conduit contribution: person entity keyed
// wi_cfis_entity:<Sunshine entity id>. Conduit membership means the person
// is an employee or shareholder of the sponsor; that is recorded as the
// conduit, not as an employer claim.
async function ensureIndividualEntity(entityId, name, occupation, payer) {
  const key = `wi_cfis_entity:${entityId}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const existing = await findByKey(key);
  let id;
  if (existing) {
    id = existing.id;
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    const distinct = await resolveDistinctPerson({ name, internal_key: key,
      variants: [`${name} (Wisconsin contributor)`, `${name} (Wisconsin contributor ${entityId})`] });
    id = distinct.id || await upsertEntity({
      name: distinct.name, type: "person",
      description: `Wisconsin contributor through the ${payer.sponsor} conduit (${payer.name}); occupation reported as "${occupation || "n/a"}" (Wisconsin Ethics Commission).`,
      internal_key: key,
      external_ids: { wi_cfis_entity_id: String(entityId) },
      metadata: {
        state: "WI", wi_cfis_entity_id: Number(entityId), wi_cfis_occupation: occupation || null,
        wi_cfis_conduit_id: payer.committee_id, wi_cfis_conduit_name: payer.name, wi_cfis_conduit_sponsor: payer.sponsor,
      },
    });
  }
  entityCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------
// Recipient resolution: a payee / final-recipient entity id and name ->
// { entity_id, kind: 'candidate'|'committee'|'skip', info }
// ---------------------------------------------------------------------------
const resolution = { candidate: 0, committee: 0, local: 0, unknown: 0, skipped_nonregistrant: 0, self_transfer: 0 };
const recipientCache = new Map(); // sunshine entity id -> result

async function resolveRecipient(entityId, name, entityType, directory) {
  if (recipientCache.has(entityId)) return recipientCache.get(entityId);
  let result;
  if (entityType !== "Registrant") {
    resolution.skipped_nonregistrant++;
    result = { kind: "skip", reason: `payee is ${entityType || "unknown"}` };
  } else {
    const assigned = await assignedIdFor(entityId);
    const info = assigned ? directory.get(assigned) : null;
    const local = !info ? LOCAL_COMMITTEES[name.trim()] : null;
    if (!info && local) {
      resolution.local++;
      const linfo = { committee_id: `local:${slugify(name)}`, name: name.trim(), type: "Local Candidate", subtype: "", candidate: local.candidate, party: local.party, office: local.office, district: null, editorial_match: true };
      result = { kind: "candidate", entity_id: await ensureCandidateEntity(linfo, entityId), info: linfo };
    } else if (!info) {
      resolution.unknown++;
      const fallback = { committee_id: assigned || `entity-${entityId}`, name, type: "Committee", subtype: "", candidate: null, party: null, office: null, district: null };
      result = { kind: "committee", entity_id: await ensureCommitteeEntity(fallback, entityId), info: fallback };
    } else if (info.candidate && /^State Candidate/.test(info.type)) {
      resolution.candidate++;
      result = { kind: "candidate", entity_id: await ensureCandidateEntity(info, entityId), info };
    } else {
      resolution.committee++;
      result = { kind: "committee", entity_id: await ensureCommitteeEntity(info, entityId), info };
    }
  }
  recipientCache.set(entityId, result);
  return result;
}

// ---------------------------------------------------------------------------
// Per-payer ingest
// ---------------------------------------------------------------------------
const summary = [];

// Transaction ids already in the database, loaded once per payer. A per-row
// lookup on metadata->>wi_cfis_transaction_id has no index and scans the
// whole donations table (30 s a row); metadata->>source is indexed.
async function loadIngestedIds(p) {
  const ids = new Set();
  if (DRY) return ids;
  let from = 0;
  for (;;) {
    const { data, error } = await supabase.from("donations").select("metadata->>wi_cfis_transaction_id")
      .filter("metadata->>source", "eq", "wi_cfis")
      .filter("metadata->>wi_cfis_payer_committee_id", "eq", p.committee_id)
      .range(from, from + 999);
    if (error) throw error;
    for (const d of data || []) ids.add(String(d.wi_cfis_transaction_id));
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return ids;
}

function reportIdOf(reportsField) {
  const m = String(reportsField || "").match(/ID:\s*(\d+)/);
  return m ? m[1] : null;
}

async function ingestPayer(p, directory) {
  console.log(`\n=== ${p.name} (${p.kind}, Sunshine entity ${p.entity_id}, committee ${p.committee_id}) ===`);
  const text = await downloadCsv("transactions", { fromId: [p.entity_id], dateFrom: DATE_FROM, dateTo: DATE_TO },
    `transactions-from-${p.entity_id}-${DATE_FROM}-${DATE_TO}.csv`);
  const rows = parseCsv(text);
  const payerId = await ensurePayerEntity(p);
  const ingestedIds = await loadIngestedIds(p);
  if (ingestedIds.size) console.log(`  ${ingestedIds.size} transactions from this payer already in the database`);
  const counts = { rows: 0, inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped: 0, recipient_side: 0 };
  const byYear = new Map();
  const byHalf = new Map(); // "2026H1" -> amount, for WEC's January-June line
  const byRecipient = new Map(); // name -> amount
  const rowsOut = [];

  for (const r of rows) {
    const ttype = r["Transaction Type"];
    // The payer's own report: PAC disbursements with a contribution
    // purpose, or the conduit's conduit-contribution lines. Everything else
    // in the download is the recipient's copy or a non-contribution.
    let isPayerRow;
    if (p.kind === "pac") {
      isPayerRow = ttype === "Disbursement" && /Contribution to Committee/i.test(`${r["Transaction Purpose"]} ${r["Transaction Category"]}`);
    } else {
      isPayerRow = ttype === "Conduit Contribution";
    }
    if (!isPayerRow) {
      if (ttype === "Contribution") counts.recipient_side++;
      else counts.skipped++;
      continue;
    }
    const date = isoDate(r["Date"]);
    const amount = Number(r["Amount"]);
    if (!date || !Number.isFinite(amount) || amount <= 0) { counts.skipped++; continue; }

    // Who received it, who gave it.
    let recipientEntityId, recipientName, recipientType, donorId, donorName, occupation = null;
    if (p.kind === "pac") {
      recipientEntityId = r["Payee Entity ID"]; recipientName = r["Payee Name"]; recipientType = r["Payee Entity Type"];
      donorId = payerId; donorName = p.name;
    } else {
      recipientEntityId = r["Final Recipient ID"]; recipientName = r["Final Recipient"]; recipientType = r["Final Recipient Type"];
      const indivId = r["Payee Entity ID"];
      donorName = r["Payee Name"];
      occupation = r["Contributor Occupation"] || null;
      if (!indivId || r["Payee Entity Type"] !== "Individual") { counts.skipped++; continue; }
      donorId = await ensureIndividualEntity(indivId, donorName, occupation, p);
    }
    // A conduit releasing money to its own sponsor's PAC is a transfer, not
    // a contribution to a candidate; skip it so sponsor totals are not
    // inflated (Alliant's conduit did this in 2023).
    if (p.kind === "conduit" && new RegExp(p.sponsor.replace(/[^A-Za-z]+/g, ".*"), "i").test(recipientName || "")) {
      resolution.self_transfer++; counts.skipped++; continue;
    }
    const resolved = await resolveRecipient(recipientEntityId, recipientName, recipientType, directory);
    if (resolved.kind === "skip") { counts.skipped++; continue; }

    counts.rows++;
    const year = Number(date.slice(0, 4));
    byYear.set(year, (byYear.get(year) || 0) + amount);
    if (date <= `${year}-06-30`) byHalf.set(`${year}H1`, (byHalf.get(`${year}H1`) || 0) + amount);
    const recKey = resolved.info.candidate || resolved.info.name;
    byRecipient.set(recKey, (byRecipient.get(recKey) || 0) + amount);
    const reportId = reportIdOf(r["Reports"]);
    const row = {
      donor_id: donorId,
      recipient_id: resolved.entity_id,
      amount,
      date,
      cycle: null,
      type: p.kind === "pac" ? "pac" : "individual",
      source_url: reportId ? `${BASE}/browse-data/transactions?report=[${reportId}]` : `${BASE}/browse-data/transactions?payer=[${p.entity_id}]`,
      metadata: {
        source: "wi_cfis",
        state: "WI",
        methodology_label: METHOD_LABEL[p.kind],
        reported_by: p.kind === "pac" ? "payer_committee" : "conduit",
        wi_cfis_transaction_id: r["ID"],
        wi_cfis_report_id: reportId,
        wi_cfis_report: r["Reports"] || null,
        wi_cfis_payer_entity_id: p.entity_id,
        wi_cfis_payer_committee_id: p.committee_id,
        wi_cfis_payer_name: p.name,
        wi_cfis_sponsor: p.sponsor,
        wi_cfis_recipient_entity_id: Number(recipientEntityId),
        wi_cfis_recipient_committee_id: resolved.info.committee_id,
        wi_cfis_recipient_name: resolved.info.name,
        wi_cfis_recipient_committee_type: resolved.info.type,
        wi_cfis_recipient_party: resolved.info.party,
        ...(resolved.info.candidate ? { wi_cfis_candidate_name: resolved.info.candidate, wi_cfis_office: resolved.info.office, wi_cfis_district: resolved.info.district } : {}),
        ...(resolved.info.editorial_match ? { candidate_match: "editorial: local committee name, not in the Ethics Commission directory" } : {}),
        wi_cfis_transaction_category: r["Transaction Category"],
        ...(r["Comment"] ? { wi_cfis_comment: r["Comment"].slice(0, 200) } : {}),
        ...(p.kind === "conduit" ? {
          conduit: true, wi_cfis_conduit_id: p.committee_id, wi_cfis_conduit_name: p.name,
          wi_cfis_conduit_sponsor: p.sponsor, wi_cfis_individual_entity_id: Number(r["Payee Entity ID"]),
          wi_cfis_occupation: occupation,
        } : {}),
        year,
        ingested_at: INGESTED_AT,
      },
    };
    rowsOut.push({ row, donorName, recipientName: recKey });
    if (DRY) { counts.inserted++; continue; }
    if (ingestedIds.has(String(r["ID"]))) { counts.duplicate++; continue; }
    const outcome = await insertDonationDeduped(row);
    counts[outcome] = (counts[outcome] || 0) + 1;
  }

  const total = Array.from(byYear.values()).reduce((a, b) => a + b, 0);
  console.log(`  download rows ${rows.length}: payer-side contribution rows ${counts.rows} (recipient-side copies ignored ${counts.recipient_side}, other rows skipped ${counts.skipped})`);
  console.log(`  inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}`);
  console.log(`  total $${total.toLocaleString()} by year: ${Array.from(byYear.entries()).sort().map(([y, v]) => `${y} $${v.toLocaleString()}`).join(", ")}`);
  const top = Array.from(byRecipient.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
  console.log(`  top recipients: ${top.map(([n, v]) => `${n} $${v.toLocaleString()}`).join("; ")}`);
  summary.push({ payer: p, counts, byYear, byHalf, byRecipient, rowsOut });
}

// ---------------------------------------------------------------------------
// Reconciliation against WEC's disclosure page, from parsed rows in dry
// run or from the database otherwise.
// ---------------------------------------------------------------------------
async function reconcile() {
  console.log("\n=== Reconciliation: WEC Energy Group PAC + conduit vs wecenergygroup.com/csr/political-activities.htm ===");
  const pac = PAYERS.find((p) => p.committee_id === "0500313");
  const conduit = PAYERS.find((p) => p.committee_id === "0900005");
  const ours = { pac: new Map(), conduit: new Map() };
  const oursH1 = { pac: new Map(), conduit: new Map() };
  if (DRY) {
    for (const s of summary) {
      if (s.payer === pac) { ours.pac = s.byYear; oursH1.pac = s.byHalf; }
      if (s.payer === conduit) { ours.conduit = s.byYear; oursH1.conduit = s.byHalf; }
    }
  } else {
    for (const [k, p] of [["pac", pac], ["conduit", conduit]]) {
      // PostgREST caps a response at 1,000 rows whatever .limit() says, so page.
      const data = [];
      for (let from = 0; ; from += 1000) {
        const { data: page, error } = await supabase.from("donations").select("amount, date")
          .filter("metadata->>source", "eq", "wi_cfis")
          .filter("metadata->>wi_cfis_payer_committee_id", "eq", p.committee_id).range(from, from + 999);
        if (error) throw error;
        data.push(...(page || []));
        if (!page || page.length < 1000) break;
      }
      for (const d of data || []) {
        const y = Number(String(d.date).slice(0, 4));
        ours[k].set(y, (ours[k].get(y) || 0) + Number(d.amount));
        if (String(d.date) <= `${y}-06-30`) oursH1[k].set(`${y}H1`, (oursH1[k].get(`${y}H1`) || 0) + Number(d.amount));
      }
    }
  }
  for (const y of Object.keys(WEC_DISCLOSURE).map(Number).sort()) {
    const w = WEC_DISCLOSURE[y];
    // WEC's page reports January-June for the current year; compare like with like.
    const pacOurs = w.note ? (oursH1.pac.get(`${y}H1`) || 0) : (ours.pac.get(y) || 0);
    const conOurs = w.note ? (oursH1.conduit.get(`${y}H1`) || 0) : (ours.conduit.get(y) || 0);
    const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : "n/a");
    const within = (a, b) => (b && Math.abs(a - b) / b <= 0.10 ? "within 10%" : "OUTSIDE 10%");
    console.log(`${y}${w.note ? ` (${w.note} on WEC's page; ours below is January-June too; full year to ${DATE_TO}: PAC $${(ours.pac.get(y) || 0).toLocaleString()}, conduit $${(ours.conduit.get(y) || 0).toLocaleString()})` : ""}:`);
    console.log(`  PAC     ours $${pacOurs.toLocaleString()} vs WEC $${w.pac.toLocaleString()} = ${pct(pacOurs, w.pac)} (${within(pacOurs, w.pac)})`);
    console.log(`  conduit ours $${conOurs.toLocaleString()} vs WEC $${w.conduit.toLocaleString()} = ${pct(conOurs, w.conduit)} (${within(conOurs, w.conduit)})`);
    console.log(`  PAC+conduit $${(pacOurs + conOurs).toLocaleString()} vs WEC's total $${w.total.toLocaleString()} = ${pct(pacOurs + conOurs, w.total)}; ` +
      `the gap is WEC's "Corporate contributions" line ($${w.corporate.toLocaleString()}), which is not candidate money and does not appear in Sunshine`);
  }
  console.log(`\nrecipient resolution: ${resolution.candidate} candidate committees -> person rows, ${resolution.local} local committees mapped by hand, ${resolution.committee} other committees -> pac rows, ` +
    `${resolution.unknown} not in the directory (pac rows from the payee name), ${resolution.skipped_nonregistrant} non-registrant payees skipped, ${resolution.self_transfer} conduit-to-own-PAC transfers skipped`);
  console.log(`fetch stats: ${stats.fetched} fetched, ${stats.cached} from cache ${CACHE_DIR}`);
}

// Politician-set coverage: which of the study's named Wisconsin politicians
// received money from the payer set in the period.
const STUDY_SET = ["Tony Evers", "David Carl Crowley", "Tom Tiffany", "Andre M Jacque", "Lindee Rae Brill", "Dean R Kaufert",
  "Shae Sortwell", "Jodi L. Habush Sinykin", "Angela Stroud", "Robin Vos", "Devin LeMahieu", "Marc Julian Bradley", "David Steffen"];

function printStudySet() {
  console.log("\n=== Study politician set (candidate name as the Ethics Commission directory spells it) ===");
  for (const name of STUDY_SET) {
    const parts = [];
    for (const s of summary) {
      const v = s.byRecipient.get(name);
      if (v) parts.push(`${s.payer.sponsor} ${s.payer.kind} $${v.toLocaleString()}`);
    }
    console.log(`  ${name}: ${parts.length ? parts.join("; ") : "$0 from the payer set"}`);
  }
  console.log("  (Julian Bradley chairs Senate Utilities, Technology and Telecommunications; David Steffen chairs Assembly Energy and Utilities.)");
}

// ---------------------------------------------------------------------------
async function main() {
  console.log(`Wisconsin Sunshine/CFIS contributions ${DATE_FROM} to ${DATE_TO}${DRY ? " [DRY RUN]" : ""}; cache ${CACHE_DIR}; ${DELAY_MS}ms between requests`);
  if (!RECONCILE_ONLY) {
    const directory = await loadDirectory();
    console.log(`${directory.size} registrants in the Ethics Commission directory`);
    const payers = PAYER_FILTER.length ? PAYERS.filter((p) => PAYER_FILTER.includes(p.committee_id)) : PAYERS;
    for (const p of payers) await ingestPayer(p, directory);
    for (const p of PAYERS_CHECKED_EMPTY) {
      const n = await trpc("publicFrontendApi.getTransactionsTotalCount", { fromId: [p.entity_id], dateFrom: DATE_FROM, dateTo: DATE_TO }, `count-${p.entity_id}-${DATE_FROM}-${DATE_TO}.json`);
      console.log(`\n${p.name} (${p.committee_id}): ${n} transactions in the period${n ? " (NOT INGESTED: add it to PAYERS)" : ""}`);
    }
    printStudySet();
  }
  await reconcile();
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}

main().catch((e) => { console.error(e); process.exit(1); });
