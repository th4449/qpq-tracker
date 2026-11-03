// scripts/ingest/dc-map/paperwork-identifications.js
//
// Applications identified as data center applications from their own
// paperwork, when nothing in the county's map data says so (PLAN.md section
// 10). Each entry quotes the document and page it was read from. The reading
// is a reviewer's or a model's, so each is written to dc_review_queue as a
// pending lead; the map shows it as unverified until a reviewer accepts it.
//
//   node scripts/ingest/dc-map/paperwork-identifications.js [--dry-run]

const { queueSql, runSql, queryJson } = require("./staging");

const IDENTIFICATIONS = [
  {
    application_number: "ZMAP-2021-0012",
    applicant: "Leesburg Commercial LC",
    document: "SUBMISSION 1 PAPERWORK.pdf",
    page: 4,
    quote: "Rezone approximately 10 acres of PIN 234-38-2596 to the PDIP zoning district to allow data center development",
    // The statement of justification in the same file (page 16) says the
    // applicant seeks the rezoning "to allow its development with data center
    // and other PD-IP uses."
    read_by: "Claude, from the copy supplied by the reviewer; the file name matches the LandMARC attachment list",
    read_on: "2026-11-03",
  },
];

function build(applications) {
  const byNumber = new Map(applications.map((a) => [a.application_number, a]));
  return IDENTIFICATIONS.map((i) => {
    const a = byNumber.get(i.application_number);
    if (!a) throw new Error(`${i.application_number} is not in staging`);
    return {
      record_key: `paperwork:${a.record_key}:${i.document}:${i.page ?? ""}`,
      application_key: a.record_key,
      application_number: i.application_number,
      applicant: i.applicant ?? null,
      document: i.document,
      page: i.page ?? null,
      quote: i.quote,
      record_url: a.record_url ?? null,
      read_by: i.read_by,
      read_on: i.read_on,
      source_url: a.record_url ?? a.source_url,
      evidence_label: "lead",
    };
  });
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const applications = queryJson(`
    select coalesce(json_agg(json_build_object('record_key', payload->>'record_key', 'application_number', payload->>'application_number',
                                               'record_url', payload->>'record_url', 'source_url', payload->>'source_url')), '[]')
      from dc_review_queue where kind = 'loudoun_legislative_application' and status <> 'rejected'`);
  const candidates = build(applications);
  console.log(JSON.stringify(candidates, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  runSql(queueSql({ kind: "dc_application_identification", extractedBy: "paperwork-identifications.js", keyField: "record_key", candidates }));
}

if (require.main === module) main();

module.exports = { build, IDENTIFICATIONS };
