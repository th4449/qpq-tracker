// scripts/ingest/dc-map/va-elect-local.test.ts
//
// The ELECT loader. Every fixture here is made up, including the names. The
// column names come from the project's notes on the files (sources.md); a run on
// a real month stops and prints the header if they differ.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const {
  isoDate, latestReports, officialsFrom, committeeFor, surnameOf, payerGroupOf, personKey, stakeholders, nameBasis,
  readFolders, dropRepeats, shownFrom, dedupeMoneyLines, checkHandRead, crosswalk,
} = require("./va-elect-local.js");

const officials = new Map([
  ["Prince William:sample", { key: "Prince William:sample", county: "Prince William", surname: "Sample", full_name: "Pat Sample" }],
  ["Loudoun:ridge", { key: "Loudoun:ridge", county: "Loudoun", surname: "Ridge", full_name: null }],
]);

describe("isoDate", () => {
  it("reads both date forms", () => {
    expect(isoDate("2023-01-17 16:11:57")).toBe("2023-01-17");
    expect(isoDate("1/7/2023")).toBe("2023-01-07");
    expect(isoDate("")).toBeNull();
  });
});

describe("latestReports", () => {
  const r = (report_id: string, amendment_count: string, filing_date: string, filing_type = "Report") =>
    ({ report_id, committee_code: "CC-1", start_date: "2023-01-01", end_date: "2023-03-31", filing_type, amendment_count, filing_date });

  it("keeps the highest amendment of each filing, and separates filing types", () => {
    const kept = latestReports([r("10", "0", "2023-04-15"), r("11", "1", "2023-05-01"), r("12", "0", "2023-02-01", "Large Contribution Report")]);
    expect(kept.map((k: { report_id: string }) => k.report_id).sort()).toEqual(["11", "12"]);
  });
});

describe("officialsFrom", () => {
  it("takes everyone with a recorded position on a decisive motion, and skips an undecided record", () => {
    const got = officialsFrom(
      [{ county: "Loudoun", decisive: 0, motions: [{ tally: { yes: ["Ridge"], no: ["Hill"] } }] }, { county: "Loudoun", decisive: null, motions: [{ tally: { yes: ["Nobody"] } }] }],
      [{ county: "Prince William", tally: { yes: ["Sample"], no: [], abstain: ["Stone"] }, names: { Sample: "Pat Sample" } }],
    );
    expect([...got.keys()].sort()).toEqual(["Loudoun:hill", "Loudoun:ridge", "Prince William:sample", "Prince William:stone"]);
    expect(got.get("Prince William:sample").full_name).toBe("Pat Sample");
  });
});

describe("committeeFor", () => {
  const base = { committee_code: "CC-9", committee_name: "Friends of Pat", is_local: "True" };

  it("needs the office and the county or a district, not a surname alone", () => {
    const hit = committeeFor({ ...base, candidate_name: "Pat Sample", office: "Member, Board of Supervisors", district: "Coles" }, officials, new Map());
    expect(hit.official.key).toBe("Prince William:sample");
    expect(committeeFor({ ...base, candidate_name: "Dana Sample", office: "Member, Board of Supervisors", district: "Providence" }, officials, new Map())).toBeNull();
    expect(committeeFor({ ...base, candidate_name: "Dana Sample", office: "School Board", district: "Springfield" }, officials, new Map())).toBeNull();
  });

  it("finds an official's other office only by full name", () => {
    const hit = committeeFor({ ...base, is_local: "False", candidate_name: "Pat Sample", office: "House of Delegates", district: "2" }, officials, new Map());
    expect(hit).toMatchObject({ kind: "other_office" });
    expect(committeeFor({ ...base, is_local: "False", candidate_name: "Kim Ridge", office: "House of Delegates", district: "2" }, officials, new Map())).toBeNull();
  });

  it("trusts a committee already read by hand", () => {
    const known = new Map([["CC-9", { official_key: "Prince William:sample", source: "report 1" }]]);
    expect(committeeFor({ ...base, candidate_name: "", office: "" }, officials, known).official.key).toBe("Prince William:sample");
  });
});

describe("names", () => {
  it("reads surnames and matching keys", () => {
    expect(surnameOf("Sample, Pat")).toBe("sample");
    expect(surnameOf("Pat Q. Sample Jr.")).toBe("sample");
    expect(personKey("Pat Q. Sample, Jr.")).toBe("pat sample");
    expect(personKey("Sample")).toBeNull();
  });

  it("sorts payers without catching lookalikes", () => {
    expect(payerGroupOf("Dominion Energy Inc")).toBe("Dominion Energy");
    expect(payerGroupOf("IBEW Local 26")).toBe("IBEW");
    expect(payerGroupOf("Dominion Title Company")).toBeNull();
    expect(payerGroupOf("Compass Realty")).toBeNull();
  });
});

describe("the naming rule", () => {
  const stakes = stakeholders([{ county: "Loudoun", application_number: "ZMAP-1", parties: [
    { name: "Land Co LLC", roles: ["Title Owner"], people: ["Terry Land"] },
    { name: "Law Firm LLP", roles: ["Attorney"], people: ["Ana Lawyer"] },
    { name: "Unclear", roles: ["Title Owner"], people: ["Ima Blur"], ambiguous: true },
  ] }]);
  const gift = (o: object) => ({ contributor_is_individual: true, contributor_name: "Terry Land", county: "Loudoun", official_key: "Loudoun:ridge", contributor_employer: null, contributor_occupation: null, ...o });

  it("keeps landowners and leaves out hired consultants and unclear rows", () => {
    expect([...stakes.keys()]).toEqual(["terry land"]);
  });

  it("names a landowner who gave to a supervisor with a recorded decision", () => {
    expect(nameBasis(gift({}), officials, stakes)).toMatchObject({ kind: "party" });
  });

  it("does not name them for a gift to anyone else", () => {
    expect(nameBasis(gift({ official_key: "Loudoun:nobody" }), officials, stakes)).toBeNull();
  });

  it("does not match across counties", () => {
    expect(nameBasis(gift({ county: "Prince William", official_key: "Prince William:sample" }), officials, stakes)).toBeNull();
  });

  it("names an executive of a study payer, and not a rank-and-file employee", () => {
    const exec = gift({ contributor_name: "Exa Cutive", contributor_employer: "Amazon Web Services", contributor_occupation: "Vice President" });
    expect(nameBasis(exec, officials, stakes)).toMatchObject({ kind: "employer", group: "Amazon" });
    expect(nameBasis({ ...exec, contributor_occupation: "Technician" }, officials, stakes)).toBeNull();
  });

  it("never names an ordinary donor", () => {
    expect(nameBasis(gift({ contributor_name: "Ora Dinary", contributor_employer: "A School", contributor_occupation: "Teacher" }), officials, stakes)).toBeNull();
  });

  it("puts only allowed people and payers on the map, and keeps addresses off", () => {
    const c = (o: object) => ({ report_id: "1", schedule: "A", line_id: "1", committee_code: "CC-1", committee_name: "Friends", form: "cash", amount: 100, contribution_date: "2023-01-01",
      official_name: "Kim Ridge", contributor_address: "1 Home St", in_kind_description: null, contributor_class_guess: "individual", ...gift({}), ...o });
    const { moneyLines, namedPeople } = shownFrom([
      c({}),
      c({ line_id: "2", contributor_name: "Ora Dinary", contributor_employer: "A School", contributor_occupation: "Teacher" }),
      c({ line_id: "3", contributor_is_individual: false, contributor_name: "Dominion Energy", contributor_class_guess: "organization" }),
      c({ line_id: "4", contributor_is_individual: false, contributor_name: "Local Bakery LLC", contributor_class_guess: "organization" }),
    ], officials, stakes);
    expect(moneyLines.map((l: { payer: string }) => l.payer)).toEqual(["Terry Land", "Dominion Energy"]);
    expect(namedPeople.map((p: { name: string }) => p.name)).toEqual(["Terry Land"]);
    expect(JSON.stringify({ moneyLines, namedPeople })).not.toContain("1 Home St");
    expect(moneyLines[0].source).toContain("matched by name, not yet verified");
  });
});

describe("reading the folders", () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "elect-load-")); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (month: string, name: string, text: string) => {
    fs.mkdirSync(path.join(dir, month), { recursive: true });
    fs.writeFileSync(path.join(dir, month, name), text);
  };
  const REPORT = "ReportId,CommitteeCode,CommitteeName,CandidateName,IsLocal,OfficeSought,District,FilingType,AmendmentCount,FilingDate,StartDate,EndDate\n";
  const A = "ScheduleAId,ReportId,LastOrCompanyName,FirstName,IsIndividual,TransactionDate,Amount,NameOfEmployer,OccupationOrTypeOfBusiness,AddressLine1\n";
  const B = "ScheduleBId,ReportId,LastOrCompanyName,FirstName,IsIndividual,TransactionDate,Amount,ItemOrService\n";

  it("loads only a supervisor's committees, from the latest amendment", () => {
    put("2023_04", "Report.csv", `${REPORT}10,CC-1,Sample for Supervisor,Pat Sample,True,Board of Supervisors,Coles,Report,0,2023-04-15,2023-01-01,2023-03-31\n20,CC-2,Other for Supervisor,Lee Other,True,Board of Supervisors,Mount Vernon,Report,0,2023-04-15,2023-01-01,2023-03-31\n`);
    put("2023_04", "ScheduleA.csv", `${A}1,10,Dominion Energy,,False,2023-02-01,500,,,\n2,20,Dominion Energy,,False,2023-02-01,900,,,\n`);
    put("2023_04", "ScheduleB.csv", B);
    put("2023_05", "Report.csv", `${REPORT}11,CC-1,Sample for Supervisor,Pat Sample,True,Board of Supervisors,Coles,Report,1,2023-05-01,2023-01-01,2023-03-31\n`);
    put("2023_05", "ScheduleA.csv", `${A}3,11,Dominion Energy,,False,2023-02-01,750,,,\n`);
    put("2023_05", "ScheduleB.csv", `${B}4,11,IBEW Local 26,,False,2023-02-02,1000,Polling\n`);
    const got = readFolders(dir, ["2023_04", "2023_05"], officials);
    expect(got.tied.map((c: { committee_code: string }) => c.committee_code)).toEqual(["CC-1"]);
    expect(got.reports.map((r: { report_id: string }) => r.report_id)).toEqual(["11"]);
    expect(got.lines.map((l: { schedule: string; amount: number }) => [l.schedule, l.amount])).toEqual([["A", 750], ["B", 1000]]);
    expect(got.lines[1]).toMatchObject({ form: "in_kind", in_kind_description: "Polling", official_key: "Prince William:sample", county: "Prince William" });
    expect(got.lines[0].source_url).toBe("https://cfreports.elections.virginia.gov/Report/Index/11");
  });

  it("leaves out gifts outside the study's period", () => {
    put("2018_04", "Report.csv", `${REPORT}5,CC-1,Sample for Supervisor,Pat Sample,True,Board of Supervisors,Coles,Report,0,2018-04-15,2018-01-01,2018-03-31\n`);
    put("2018_04", "ScheduleA.csv", `${A}1,5,Dominion Energy,,False,2018-02-01,500,,,\n`);
    put("2018_04", "ScheduleB.csv", B);
    expect(readFolders(dir, ["2018_04"], officials).lines).toEqual([]);
  });

  it("stops and prints the header when a column is missing", () => {
    put("2023_04", "Report.csv", "ReportId,CommitteeCode,CommitteeName\n1,CC-1,X\n");
    expect(() => readFolders(dir, ["2023_04"], officials)).toThrow(/no column for candidate_name[\s\S]*The file has: ReportId, CommitteeCode, CommitteeName/);
  });

  it("reports a missing schedule instead of skipping it quietly", () => {
    put("2023_04", "Report.csv", REPORT);
    expect(readFolders(dir, ["2023_04"], officials).missing).toEqual(["2023_04/ScheduleA.csv", "2023_04/ScheduleB.csv"]);
  });
});

describe("repeats and duplicates", () => {
  const line = (o: object) => ({ committee_code: "CC-1", schedule: "A", contributor_name: "Dominion Energy", contribution_date: "2023-02-01", amount: 500, large_contribution: false, ...o });

  it("drops a Large Contribution item only once the regular report shows it", () => {
    expect(dropRepeats([line({ large_contribution: true, report_id: "L" }), line({ report_id: "R" })]).map((l: { report_id: string }) => l.report_id)).toEqual(["R"]);
    expect(dropRepeats([line({ large_contribution: true, report_id: "L" })]).map((l: { report_id: string }) => l.report_id)).toEqual(["L"]);
  });

  it("lets a filed line replace the same gift read by hand", () => {
    const money = (o: object) => ({ official_key: "k", date: "2023-02-01", amount: 500, form: "cash", payer_group: "IBEW", ...o });
    const got = dedupeMoneyLines([money({ extracted_by: "checked-records.js", id: 1 }), money({ extracted_by: "va-elect-local.js", id: 2 }), money({ extracted_by: "checked-records.js", amount: 9, id: 3 })]);
    expect(got.map((l: { id: number }) => l.id)).toEqual([2, 3]);
  });

  it("looks each hand-read gift up in the files", () => {
    const hand = [{ record_key: "h", official_name: "X", official_key: "k", date: "2023-02-01", amount: 500, form: "cash" }];
    expect(checkHandRead([{ official_key: "k", contribution_date: "2023-02-01", amount: 500, form: "cash" }], hand)[0].found).toBe(true);
    expect(checkHandRead([], hand)[0].found).toBe(false);
  });

  it("points a line at the VPAP row for the same gift", () => {
    const got = crosswalk(
      [{ committee_name: "Friends of Pat", contribution_date: "2023-02-01", amount: 500 }, { committee_name: "Friends of Pat", contribution_date: "2023-02-02", amount: 500 }],
      [{ id: "v1", date: "2023-02-01", amount: "500.00", metadata: { vpap_recipient_name: "FRIENDS OF PAT" } }],
    );
    expect(got.map((c: { vpap_donation_id: string | null }) => c.vpap_donation_id)).toEqual(["v1", null]);
  });
});
