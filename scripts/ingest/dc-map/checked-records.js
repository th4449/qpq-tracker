// scripts/ingest/dc-map/checked-records.js
//
// Records already read by hand from primary documents in this project, so
// the money view (PLAN.md section 10) has its first chains before the
// hand-downloaded ELECT files and signed resolutions arrive:
//
//   votes   the Digital Gateway plan amendment and its three rezonings, as
//           read from Res. 22-508 and Ord. 23-57, 23-58 and 23-59
//           (verification-log.md, section 5, gateway-dates); and the four
//           2021 matters answered by records request FOIA2026-0249, as read
//           from the Clerk-attested ordinances in the County's batch, Ord.
//           21-29, 21-30, 21-48, 21-58, 21-65 and 21-66 (verification-log.md,
//           section 4; the files sit in data/dc-map/raw/pwc/foia2026-0249/,
//           outside the repository)
//   money   IBEW gifts to the Prince William supervisors who voted on them,
//           as read from ELECT reports (corrections-draft.md, item 1,
//           "Record"; committee names from the report index read the same
//           day), and the national PAC's $7,500 to Wheeler that the draft
//           left out (verification-log.md, section 2, report 330159)
//
// Each row cites its document. When the ELECT files and signed resolutions
// are loaded, those loaders write the same kinds and these rows are checked
// against them. Rows go to dc_review_queue as pending leads.
//
//   node scripts/ingest/dc-map/checked-records.js [--dry-run]

const { queueSql, runSql } = require("./staging");

const GATEWAY = ["REZ2022-00032", "REZ2022-00033", "REZ2022-00036"];
const VOID = {
  text: "Void ab initio: Prince William Circuit Court, CL24-375, order of Aug 7, 2025 (final order effective Sept 15, 2025); affirmed by the Court of Appeals of Virginia, Mar 31, 2026",
  url: "https://www.vacourts.gov/static/opinions/opncavwp/1592254.pdf",
};
const REZ_TALLY = { yes: ["Angry", "Bailey", "Franklin", "Wheeler"], no: ["Lawson", "Vega", "Weir"], abstain: ["Boddye"], absent: [], recused: [] };

// The four 2021 matters, one row per Board meeting; a matter decided by two
// ordinances the same night (a rezoning and its special use permit) is two
// records with the same roll call. Each ordinance's vote block is on its page 2.
const FOIA_2021 = [
  {
    date: "2021-06-15", moved_by: "Angry", seconded_by: "Bailey",
    yes: ["Angry", "Bailey", "Boddye", "Franklin", "Wheeler"], no: ["Candland", "Lawson", "Vega"],
    ordinances: [
      ["pwc:ord-21-29", "Ord. 21-29", "REZ2020-00024", "Village Place Technology Park proffer amendment and rezoning"],
      ["pwc:ord-21-30", "Ord. 21-30", "SUP2020-00037", "Village Place Technology Park special use permit"],
    ],
  },
  {
    date: "2021-09-07", moved_by: "Lawson", seconded_by: "Angry",
    yes: ["Angry", "Bailey", "Candland", "Franklin", "Lawson", "Vega", "Wheeler"], no: ["Boddye"],
    ordinances: [["pwc:ord-21-48", "Ord. 21-48", "REZ2020-00022", "Hunter Property rezoning"]],
  },
  {
    date: "2021-10-19", moved_by: "Lawson", seconded_by: "Bailey",
    yes: ["Angry", "Bailey", "Boddye", "Candland", "Franklin", "Lawson", "Vega", "Wheeler"], no: [],
    ordinances: [["pwc:ord-21-58", "Ord. 21-58", "DPA2021-00016", "Data Center Opportunity Zone Overlay District boundary at Innovation Park, zoning text amendment"]],
  },
  {
    date: "2021-12-07", moved_by: "Boddye", seconded_by: "Bailey",
    yes: ["Angry", "Bailey", "Boddye", "Franklin", "Lawson", "Wheeler"], no: ["Candland", "Vega"],
    ordinances: [
      ["pwc:ord-21-65", "Ord. 21-65", "REZ2021-00001", "I-66 and Route 29 Technology Park rezoning and proffer amendment"],
      ["pwc:ord-21-66", "Ord. 21-66", "SUP2021-00002", "I-66 and Route 29 Technology Park special use permit"],
    ],
  },
];

const VOTES = [
  {
    record_key: "pwc:res-22-508", title: "PW Digital Gateway comprehensive plan amendment", application_numbers: ["CPA2021-00004"],
    covers_applications: GATEWAY, scope: "area", date: "2022-11-01", document: "Res. 22-508", document_id: null, page: 7,
    url: "https://www.pwcva.gov/assets/2023-01/CPA2021-00004%20BoCS%20Res._No._22-508.pdf", moved_by: "Angry", seconded_by: "Bailey",
    tally: { yes: ["Angry", "Bailey", "Boddye", "Franklin", "Wheeler"], no: ["Lawson", "Vega"], abstain: [], absent: ["Candland"], recused: [] },
    outcome: { text: "Upheld: Court of Appeals of Virginia, No. 1144-24-4, July 22, 2025 (the plan amendment stands)", url: "https://www.vacourts.gov/static/opinions/opncavwp/1144244.pdf" },
    date_note: "meeting of Nov 1, 2022, adjourned 9:47 a.m. Nov 2 (Res. 22-509)",
  },
  { record_key: "pwc:ord-23-57", title: "Compass Datacenters PWC Campus 1 rezoning", application_numbers: ["REZ2022-00036"], document: "Ord. 23-57", document_id: "GDL 2358607" },
  { record_key: "pwc:ord-23-58", title: "PW Digital Gateway South rezoning", application_numbers: ["REZ2022-00033"], document: "Ord. 23-58", document_id: "GDL 2358609" },
  { record_key: "pwc:ord-23-59", title: "PW Digital Gateway North rezoning", application_numbers: ["REZ2022-00032"], document: "Ord. 23-59", document_id: "GDL 2358610" },
  // FOIA2026-0249 batch. The Board of eight voted every time; no absences.
  // DPA2021-00016 redrew the overlay boundary at Innovation Park (about 174
  // acres). It decided no application on the map, so it covers none; review
  // may attach it to the parcels it added once they are read.
  ...FOIA_2021.flatMap(({ date, moved_by, seconded_by, yes, no, ordinances }) => ordinances.map(([record_key, document, number, title]) => ({
    record_key, title, document, document_id: "FOIA2026-0249", application_numbers: [number],
    covers_applications: number.startsWith("DPA") ? [] : [number], scope: number.startsWith("DPA") ? "area" : "site",
    date, moved_by, seconded_by, outcome: null,
    tally: { yes, no, abstain: [], absent: [], recused: [] },
    source_note: "read from the Clerk-attested ordinance in the County's FOIA2026-0249 batch; verification-log.md, section 4 (vega-bloc)",
  }))),
].map((v) => ({
  county: "Prince William",
  covers_applications: v.application_numbers,
  scope: "site",
  date: "2023-12-13",
  page: 2,
  url: null,
  moved_by: "Angry",
  seconded_by: "Bailey",
  tally: REZ_TALLY,
  outcome: VOID,
  date_note: null,
  ...v,
  // Full names where a filing or the seat record gives them (src/lib/dc-map/seats.ts);
  // others as the record gives them.
  names: { Angry: "Victor Angry", Bailey: "Andrea Bailey", Boddye: "Kenny Boddye", Franklin: "Margaret Franklin", Wheeler: "Ann Wheeler", Vega: "Yesli Vega", Candland: "Peter Candland", Lawson: "Jeanine Lawson" },
  source_note: v.source_note ?? "read from the signed document; verification-log.md, section 5 (gateway-dates)",
  source_url: v.url ?? "docs/reports/data-center-map/verification-log.md",
  evidence_label: "lead",
}));

const COMMITTEES = {
  wheeler: ["Wheeler for PWC", "CC-18-00478"],
  angry: ["Friends of Victor Angry", "CC-19-00301"],
  bailey: ["Friends of Andrea Bailey", "CC-15-00011"],
  franklin: ["Margaret For Woodbridge", "CC-18-00416"],
  boddye: ["Boddye for Supervisor", "CC-18-00418"],
};

// [official, name, payer, class, report, amended by, date, amount, form, description, line]
const LINES = [
  ["wheeler", "Ann Wheeler", "IBEW Local 26", "union", "321216", null, "2023-03-27", 55000, "in_kind", "Market research", "240777"],
  ["franklin", "Margaret Franklin", "IBEW PAC (national)", "union_pac", "310629", null, "2022-12-16", 5000, "cash", null, null],
  ["franklin", "Margaret Franklin", "IBEW PAC (national)", "union_pac", "340732", null, "2023-06-09", 2600, "cash", null, null],
  ["bailey", "Andrea Bailey", "IBEW PAC (national)", "union_pac", "310056", null, "2022-12-31", 5000, "cash", null, null],
  ["bailey", "Andrea Bailey", "IBEW PAC (national)", "union_pac", "340721", null, "2023-06-09", 2600, "cash", null, null],
  // verification-log.md, section 2: the national PAC's cash to Wheeler too.
  ["wheeler", "Ann Wheeler", "IBEW PAC (national)", "union_pac", "330159", null, "2023-06-05", 7500, "cash", null, null],
  ["angry", "Victor Angry", "IBEW PAC (national)", "union_pac", "320510", null, "2023-03-31", 5000, "cash", null, null],
  ["angry", "Victor Angry", "IBEW PAC (national)", "union_pac", "339690", null, "2023-06-29", 2600, "cash", null, null],
  ["angry", "Victor Angry", "IBEW PAC (national)", "union_pac", "407358", null, "2024-05-30", 2600, "cash", null, null],
  // The record gives these as "the IBEW and its PAC" without saying which
  // paid each; both are kind union under PLAN.md section 3.
  ["boddye", "Kenny Boddye", "IBEW or its PAC", "union", "305423", "306580", "2022-12-07", 10000, "cash", null, null],
  ["boddye", "Kenny Boddye", "IBEW or its PAC", "union", "330485", "342629", "2023-04-18", 27500, "in_kind", "Polling", null],
  ["boddye", "Kenny Boddye", "IBEW or its PAC", "union", "350759", null, "2023-08-09", 10000, "cash", null, null],
].map(([official, name, payer, cls, report, amendedBy, date, amount, form, description, line]) => ({
  record_key: `elect:${report}:${date}:${amount}`,
  county: "Prince William",
  payer,
  payer_group: "IBEW",
  contributor_class: cls,
  official_key: `Prince William:${official}`,
  official_name: name,
  // Angry's 2024 report is not in the report index read for 2022-23.
  committee: report === "407358" ? null : COMMITTEES[official][0],
  committee_code: report === "407358" ? null : COMMITTEES[official][1],
  report_id: report,
  amended_by: amendedBy,
  schedule: form === "in_kind" ? "B" : "A",
  line_id: line,
  date,
  amount,
  form,
  description,
  source: `ELECT report ${report}${amendedBy ? ` (amended by ${amendedBy})` : ""}, Schedule ${form === "in_kind" ? "B" : "A"}${line ? `, line ${line}` : ""}; ${report === "330159" ? "verification-log.md, section 2" : "corrections-draft.md, item 1"}`,
  source_url: report === "330159" ? "docs/reports/data-center-map/verification-log.md" : "docs/reports/data-center-map/corrections-draft.md",
  evidence_label: "lead",
}));

function main() {
  const dryRun = process.argv.includes("--dry-run");
  console.log(JSON.stringify({ votes: VOTES.length, money_lines: LINES.length }, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  runSql(queueSql({ kind: "dc_vote_record", extractedBy: "checked-records.js", keyField: "record_key", candidates: VOTES }));
  runSql(queueSql({ kind: "dc_money_line", extractedBy: "checked-records.js", keyField: "record_key", candidates: LINES }));
}

if (require.main === module) main();

module.exports = { VOTES, LINES };
