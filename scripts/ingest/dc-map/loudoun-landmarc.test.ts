// scripts/ingest/dc-map/loudoun-landmarc.test.ts
//
// The LandMARC reader names documents from their file names only. Pins the
// names seen on ZMAP-2021-0012 (read 2026-11-03) and the record it writes.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { documentKind, toRecord } = require("./loudoun-landmarc.js");

describe("documentKind", () => {
  it.each([
    ["09-14-2022 BOSPH Copy Teste.pdf", "vote_record"],
    ["BOSPH DISCLOSURE AFFIDAVIT 08-31-2022.pdf", "disclosure"],
    ["AFFIDAVIT OF DISCLOSURES REAFFIRMATION 06-15-2022.pdf", "disclosure"],
    ["BOSPH STAFF REPORT 09-14-2022.pdf", "staff_report"],
    ["SUBMISSION 3 - STATEMENT OF JUSTIFICATION.pdf", "justification"],
    ["SUBMISSION 1 SOJ 8-25-2021.pdf", "justification"],
    ["SUBMISSION 1 PAPERWORK.pdf", "application"],
    ["LDA.pdf", "application"],
    ["08-31-2022 PROFFER STATEMENT (SIGNED).pdf", "proffers"],
    ["BOSPH PUBLIC NOTICE AFFIDAVIT 09-14-2022.pdf", "other"],
    ["TREE SURVEY 03-6-12.pdf", "other"],
  ])("%s is %s", (name, kind) => {
    expect(documentKind(name)).toBe(kind);
  });
});

describe("toRecord", () => {
  const app = { record_key: "loudoun:legislative:ZMAP-2021-0012", application_number: "ZMAP-2021-0012", plan_guid: "E710D599" };
  const plan = {
    PlanNumber: "ZMAP-2021-0012      ", PlanType: "Zoning Map Amendment - ZCASE", PlanStatus: "Approved",
    ApplyDate: "2021-08-13T04:00:00Z", CompleteDate: "2022-09-14T04:00:00Z",
    Description: "COMPASS CREEK SECTION 4 : A Zoning Map Amendment to rezone approx. 10.03 acre portion   of Parcel A2-1",
    DistrictName: "Catoctin", MainParcelNumber: "234382596001",
  };
  const contacts = [{ ContactTypeName: "Applicant", GlobalEntityName: "Stack Infrastructure", FirstName: "M", LastName: "B" }];
  const attachments = [
    { FileName: "09-14-2022 BOSPH Copy Teste.pdf", AddedOn: "2022-09-29T10:00:00" },
    { FileName: "SUBMISSION 1 PAPERWORK.pdf", AddedOn: "2021-09-13T14:14:33" },
  ];

  it("keeps the organization, not the person, and orders documents by date", () => {
    const r = toRecord(app, plan, contacts, attachments, "2026-11-03T00:00:00Z");
    expect(r.plan_number).toBe("ZMAP-2021-0012");
    expect(r.description).toBe("COMPASS CREEK SECTION 4 : A Zoning Map Amendment to rezone approx. 10.03 acre portion of Parcel A2-1");
    expect(r.contacts).toEqual([{ role: "Applicant", organization: "Stack Infrastructure", person: null }]);
    expect(r.documents.map((d: { name: string }) => d.name)).toEqual(["SUBMISSION 1 PAPERWORK.pdf", "09-14-2022 BOSPH Copy Teste.pdf"]);
    expect(r.complete_date).toBe("2022-09-14");
    expect(r.data_center_terms).toEqual({ description: false, documents: [] });
    expect(r.record_url).toContain("#/plan/E710D599?tab=attachments");
  });

  it("flags a description or document name that mentions a data center", () => {
    const r = toRecord(app, { ...plan, Description: "Rezoning to permit a data center" }, [], [{ FileName: "DATA CENTER ELEVATIONS.pdf", AddedOn: null }], "x");
    expect(r.data_center_terms).toEqual({ description: true, documents: ["DATA CENTER ELEVATIONS.pdf"] });
  });
});
