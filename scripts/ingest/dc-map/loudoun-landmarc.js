// scripts/ingest/dc-map/loudoun-landmarc.js
//
// Phase 2, the paperwork behind each Loudoun application (PLAN.md sections
// 6 and 10). For every legislative application already in staging that has
// a LandMARC plan record, reads three JSON responses from LandMARC, the
// county's online plan system (Tyler EnerGov self-service; no robots.txt,
// no terms of use found, checked 2026-11-02 and 2026-11-03):
//
//   GET  .../api/energov/plans/{guid}                       description, dates, district, parcel
//   POST .../api/energov/entity/contacts/search/search      applicant and representative of record
//   GET  .../api/energov/entity/attachments/search/entityattachments/{guid}/2/true
//                                                           the document list: names and dates only
//
// No document is downloaded. The document names tell a researcher which
// file on the record's Attachments tab holds the signed vote ("Copy
// Teste"), the disclosure of real parties in interest, the staff report and
// the statement of justification. Each record is written to dc_review_queue
// as a pending lead.
//
//   node scripts/ingest/dc-map/loudoun-landmarc.js [--dry-run] [--refresh]
//
// Responses are cached under data/dc-map/raw/landmarc/ and reused unless
// --refresh is given. One request a second.

const fs = require("fs");
const path = require("path");
const { queueSql, runSql, queryJson } = require("./staging");
const { landmarcUrl } = require("./loudoun-applications");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const CACHE = path.join(ROOT, "data/dc-map/raw/landmarc");
const API = "https://loudouncountyvaeg.tylerhost.net/prod/selfservice/api/energov";
// The self-service app sends these with every call; without them the plan
// and contact endpoints return HTTP 500.
const HEADERS = { tenantid: "1", tenantname: "LoudounCountyVAProd", "tyler-tenanturl": "LoudounCountyVAProd", accept: "application/json" };
const PLAN_MODULE = 2;

// What a document is, from its name. Order matters: the first match wins.
const DOCUMENT_KINDS = [
  ["vote_record", /copy\s*teste/i],
  ["disclosure", /disclosure/i],
  ["staff_report", /staff\s*report/i],
  ["justification", /statement\s+of\s+justification|\bSOJ\b/i],
  ["application", /paperwork|application\s+form|^LDA\.pdf$/i],
  ["proffers", /proffer\s+statement/i],
];
const DATA_CENTER = /data\s*cent(er|re)/i;

function documentKind(name) {
  return (DOCUMENT_KINDS.find(([, re]) => re.test(name)) ?? ["other"])[0];
}

const squash = (s) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() || null : null);
const day = (s) => (typeof s === "string" && s ? s.slice(0, 10) : null);

// One LandMARC record as a review-queue candidate.
function toRecord(app, plan, contacts, attachments, retrievedAt) {
  const documents = (attachments ?? [])
    .map((a) => ({ name: squash(a.FileName) ?? "", added_on: day(a.AddedOn), kind: documentKind(a.FileName ?? "") }))
    .filter((d) => d.name)
    .sort((a, b) => (a.added_on ?? "").localeCompare(b.added_on ?? "") || a.name.localeCompare(b.name));
  const description = squash(plan?.Description);
  return {
    record_key: `landmarc:${app.plan_guid}`,
    county: "Loudoun",
    application_key: app.record_key,
    application_number: app.application_number,
    plan_guid: app.plan_guid,
    plan_number: squash(plan?.PlanNumber),
    plan_type: squash(plan?.PlanType),
    plan_status: squash(plan?.PlanStatus),
    apply_date: day(plan?.ApplyDate),
    complete_date: day(plan?.CompleteDate),
    description,
    district: squash(plan?.DistrictName),
    parcel: squash(plan?.MainParcelNumber),
    // Organization first; a person's name only when no organization is given.
    contacts: (contacts ?? []).map((c) => ({
      role: squash(c.ContactTypeName),
      organization: squash(c.GlobalEntityName),
      person: squash(c.GlobalEntityName) ? null : squash([c.FirstName, c.LastName].filter(Boolean).join(" ")),
    })),
    documents,
    data_center_terms: {
      description: Boolean(description && DATA_CENTER.test(description)),
      documents: documents.filter((d) => DATA_CENTER.test(d.name)).map((d) => d.name),
    },
    record_url: landmarcUrl(app.plan_guid),
    source_url: `${API}/plans/${app.plan_guid}`,
    retrieved_at: retrievedAt,
    evidence_label: "lead",
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(url, init = {}) {
  const res = await fetch(url, { ...init, headers: { ...HEADERS, ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function fetchRecord(guid, refresh) {
  const file = path.join(CACHE, `${guid}.json`);
  if (!refresh && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const plan = await call(`${API}/plans/${guid}`);
  await sleep(1000);
  const contacts = await call(`${API}/entity/contacts/search/search`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ EntityId: guid, ModuleId: PLAN_MODULE, PageNumber: 1, PageSize: 50, SortBy: "", SortAscending: true }),
  });
  await sleep(1000);
  const attachments = await call(`${API}/entity/attachments/search/entityattachments/${guid}/${PLAN_MODULE}/true`);
  await sleep(1000);
  const out = { plan: plan.Result, contacts: contacts.Result, attachments: attachments.Result?.Attachments ?? [], retrieved_at: new Date().toISOString() };
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const refresh = args.includes("--refresh");
  const apps = queryJson(`
    select coalesce(json_agg(json_build_object('record_key', payload->>'record_key', 'application_number', payload->>'application_number',
                                               'plan_guid', payload->>'plan_guid') order by payload->>'application_number'), '[]')
      from dc_review_queue
     where kind = 'loudoun_legislative_application' and status <> 'rejected' and payload->>'plan_guid' is not null`);
  const records = [];
  const failed = [];
  for (const [i, app] of apps.entries()) {
    try {
      const r = await fetchRecord(app.plan_guid, refresh);
      records.push(toRecord(app, r.plan, r.contacts, r.attachments, r.retrieved_at));
    } catch (e) {
      failed.push({ application_number: app.application_number, error: e.message });
    }
    if ((i + 1) % 25 === 0) console.log(`${i + 1}/${apps.length}`);
  }
  const count = (f) => records.filter(f).length;
  console.log(JSON.stringify({
    applications_with_plan_record: apps.length,
    records: records.length,
    failed,
    with_vote_record: count((r) => r.documents.some((d) => d.kind === "vote_record")),
    with_disclosure: count((r) => r.documents.some((d) => d.kind === "disclosure")),
    with_staff_report: count((r) => r.documents.some((d) => d.kind === "staff_report")),
    with_contacts: count((r) => r.contacts.length > 0),
    data_center_in_description: count((r) => r.data_center_terms.description),
    data_center_in_document_names: count((r) => r.data_center_terms.documents.length > 0),
  }, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  runSql(queueSql({
    kind: "loudoun_landmarc_record",
    extractedBy: "loudoun-landmarc.js",
    keyField: "record_key",
    source: { title: "Loudoun County LandMARC (Tyler EnerGov self-service): plan records, contacts and attachment lists", url: API, publication: "Loudoun County Department of Building and Development", type: "government_record" },
    candidates: records,
  }));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { toRecord, documentKind, DOCUMENT_KINDS };
