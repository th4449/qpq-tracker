// scripts/ingest/dc-map/paperwork-identifications.js
//
// Applications identified as data center applications from their own
// paperwork, when nothing in the county's map data says so (PLAN.md section
// 10). Each entry quotes the document and page it was read from. The reading
// is a reviewer's or a model's, so each is written to dc_review_queue as a
// pending lead; the map shows it as unverified until a reviewer accepts it.
//
// Prince William entries quote the Board's own ordinance, as attested by the
// Clerk to the Board, from the County's FOIA2026-0249 batch
// (data/dc-map/raw/pwc/foia2026-0249/, outside the repository; hashes in
// verification-log.md, section 4). Without them the county's zoning and
// permit layers do not say what these cases were for, and the votes read
// from the same ordinances (checked-records.js) would hang off applications
// the map lists as "other county records".
//
//   node scripts/ingest/dc-map/paperwork-identifications.js [--dry-run]

const { queueSql, runSql, queryJson } = require("./staging");

const FOIA_READ_BY = "Claude, from the County's FOIA2026-0249 file, text layer (no OCR); verification-log.md, section 4";

const IDENTIFICATIONS = [
  {
    application_number: "SUP2020-00037",
    applicant: "CTP 1 LLC",
    document: "Ord. 21-30 (FOIA2026-0249 file ord21-30 SUP2020-00037 Village Place Tech Park.pdf)",
    page: 1,
    quote: "this is a request to allow data center uses on the subject site which is outside of the Data Center Opportunity Overlay District",
    // The applicant is named on the conditions attached to the ordinance (page 3).
    read_by: FOIA_READ_BY,
    read_on: "2026-11-09",
  },
  {
    application_number: "REZ2020-00022",
    applicant: "JK Land Holdings II, LLC",
    document: "Ord. 21-48 (FOIA2026-0249 file ord21-48 REZ2020-00022 Hunter Property Rezoning.pdf)",
    page: 1,
    quote: "this is a request to rezone ±196.28 acres from A-1, Agricultural, to M-2, Light Industrial, to develop flex industrial and data center uses",
    // The applicant is named on the proffer statement attached to the ordinance (page 3).
    read_by: FOIA_READ_BY,
    read_on: "2026-11-09",
  },
  {
    application_number: "SUP2021-00002",
    applicant: "Southview 66, LLC",
    document: "Ord. 21-66 (FOIA2026-0249 file ord21-66 SUP2021-00002 I-66 Route 29 Tech Park.pdf)",
    page: 1,
    quote: "this is a request for a special use permit to allow data center uses in the B-1 zoning district",
    // The applicant is named on the conditions attached to the ordinance (page 3).
    read_by: FOIA_READ_BY,
    read_on: "2026-11-09",
  },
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
      from dc_review_queue where kind in ('loudoun_legislative_application', 'pwc_zoning_case', 'pwc_use_permit') and status <> 'rejected'`);
  const candidates = build(applications);
  console.log(JSON.stringify(candidates, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  runSql(queueSql({ kind: "dc_application_identification", extractedBy: "paperwork-identifications.js", keyField: "record_key", candidates }));
}

if (require.main === module) main();

module.exports = { build, IDENTIFICATIONS };
