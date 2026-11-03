// src/lib/dc-map/paperwork.test.ts
//
// Pins the rule that a county record joins a site's data center
// applications only on something it or the county says, never on its
// outline alone, and the order in which the panel lists documents.

import { describe, expect, it } from "vitest";
import { dataCenterPlans, keyDocuments, sortRecords, applicantsOf } from "./paperwork";
import type { ReviewApplication, ReviewIdentification, ReviewLandmarcRecord, ReviewPlan, ReviewProject } from "./data";

const project = (over: Partial<ReviewProject> = {}): ReviewProject => ({
  proposal_key: "p", county: "Loudoun", name: null, name_source: null, lat: 0, lon: 0,
  pnnl_keys: ["building:1"], county_building_keys: [], county_campus_keys: [], lineage_applications: [],
  county_case_numbers: [], links: [], operators_osm: [], county_building_status: {}, flags: [],
  status: "pending", reviewer: null, reviewed_at: null, extracted_by: "test", evidence_label: "lead", ...over,
});

const app = (key: string, over: Partial<ReviewApplication> = {}): ReviewApplication => ({
  key, county: "Loudoun", kind: "loudoun_legislative_application", number: key, type: "ZMAP", name: null, project_name: null,
  description: null, approval_date: null, date_note: null, status: null, ordinance_number: null, zoning_district: null,
  proffers: null, site_keys: ["building:1"], matched_by: ["pnnl_point"], area_wide_hint: false, conditions: [],
  record_url: null, record_link: null, source_url: "https://example.test/gis", retrieved_at: "2026-11-03", evidence_label: "lead", ...over,
});

const landmarc = (applicationKey: string, over: Partial<ReviewLandmarcRecord> = {}): ReviewLandmarcRecord => ({
  record_key: `landmarc:${applicationKey}`, application_key: applicationKey, application_number: applicationKey,
  plan_type: null, plan_status: null, apply_date: null, complete_date: null, description: null, district: null,
  contacts: [], documents: [], data_center_terms: { description: false, documents: [] },
  record_url: "https://example.test/plan", source_url: "https://example.test/api", retrieved_at: "2026-11-03", evidence_label: "lead", ...over,
});

const ident = (applicationKey: string, status: ReviewIdentification["status"] = "pending"): ReviewIdentification => ({
  record_key: `paperwork:${applicationKey}`, application_key: applicationKey, application_number: applicationKey, applicant: "A LC",
  document: "SUBMISSION 1 PAPERWORK.pdf", page: 4, quote: "to allow data center development", record_url: null,
  read_by: "test", read_on: "2026-11-03", status, evidence_label: "lead",
});

describe("sortRecords", () => {
  it("leaves a record whose outline alone covers the site among the other records", () => {
    const out = sortRecords(project(), [app("ZMAP-2012-0021")], new Map(), new Map());
    expect(out.dataCenter).toEqual([]);
    expect(out.other.map((a) => a.key)).toEqual(["ZMAP-2012-0021"]);
  });

  it("counts an application on its county description, its LandMARC record, the applicant's paperwork or a text match in it", () => {
    const apps = [
      app("text", { matched_by: ["pnnl_point", "text"] }),
      app("lm-desc"),
      app("lm-doc"),
      app("paper"),
      app("paper-rejected"),
      app("match"),
    ];
    const lm = new Map([
      ["lm-desc", landmarc("lm-desc", { data_center_terms: { description: true, documents: [] } })],
      ["lm-doc", landmarc("lm-doc", { data_center_terms: { description: false, documents: ["DATA CENTER ELEVATIONS.pdf"] } })],
    ]);
    const ids = new Map([
      ["paper", [ident("paper")]],
      ["paper-rejected", [ident("paper-rejected", "rejected")]],
      ["match", [{ ...ident("match"), method: "text_match" as const }]],
    ]);
    const out = sortRecords(project(), apps, lm, ids);
    expect(Object.fromEntries(out.dataCenter.map((d) => [d.application.key, d.bases]))).toEqual({
      text: ["county_description"],
      "lm-desc": ["landmarc_description"],
      "lm-doc": ["landmarc_documents"],
      paper: ["applicant_paperwork"],
    });
    // A text match alone makes a possible data center application only.
    expect(out.possible.map((d) => [d.application.key, d.bases])).toEqual([["match", ["paperwork_mentions"]]]);
    expect(out.other.map((a) => a.key)).toEqual(["paper-rejected"]);
  });

  it("counts a Prince William case its data center layer names, and the Digital Gateway rezonings", () => {
    const p = project({ county: "Prince William", county_case_numbers: ["REZ2019-00012"] });
    const out = sortRecords(p, [
      app("a", { county: "Prince William", kind: "pwc_zoning_case", number: "REZ2019-00012", matched_by: ["site_point"] }),
      app("b", { county: "Prince William", kind: "pwc_digital_gateway", number: "REZ2022-00032", matched_by: ["gateway_layer"] }),
      app("c", { county: "Prince William", kind: "pwc_zoning_case", number: "REZ1990-00001", matched_by: ["site_point"] }),
    ], new Map(), new Map());
    expect(out.dataCenter.map((d) => [d.application.key, d.bases])).toEqual([["a", ["county_dc_layer"]], ["b", ["digital_gateway"]]]);
    expect(out.other.map((a) => a.key)).toEqual(["c"]);
  });

  it("puts the overlay and countywide data center measures under rules, and other area-wide actions among the other records", () => {
    const out = sortRecords(project(), [
      app("overlay", { kind: "pwc_overlay", area_wide_hint: true, matched_by: [] }),
      app("zoam", { area_wide_hint: true, matched_by: ["pnnl_point", "text"] }),
      app("airport", { area_wide_hint: true }),
    ], new Map(), new Map());
    expect(out.rules.map((a) => a.key)).toEqual(["overlay", "zoam"]);
    expect(out.other.map((a) => a.key)).toEqual(["airport"]);
  });
});

describe("keyDocuments", () => {
  it("lists the first application forms, the latest justification, staff report and disclosure, and every vote record", () => {
    // Names and dates as on ZMAP-2021-0012 (LandMARC, read 2026-11-03).
    const docs = keyDocuments(landmarc("x", {
      documents: [
        { name: "LDA.pdf", added_on: "2021-09-13", kind: "application" },
        { name: "SUBMISSION 1 PAPERWORK.pdf", added_on: "2021-09-13", kind: "application" },
        { name: "SUBMISSION 1 SOJ 8-25-2021.pdf", added_on: "2021-09-13", kind: "justification" },
        { name: "SUBMISSION 3 - STATEMENT OF JUSTIFICATION (REDLINE).pdf", added_on: "2022-03-30", kind: "justification" },
        { name: "SUBMISSION 3 - STATEMENT OF JUSTIFICATION.pdf", added_on: "2022-03-30", kind: "justification" },
        { name: "AFFIDAVIT OF DISCLOSURES 06-15-2022.pdf", added_on: "2022-06-15", kind: "disclosure" },
        { name: "BOSPH DISCLOSURE AFFIDAVIT 08-31-2022.pdf", added_on: "2022-09-06", kind: "disclosure" },
        { name: "BOSPH DISCLOSURE REAFFIRMATION 08-31-2022.pdf", added_on: "2022-09-06", kind: "disclosure" },
        { name: "BOSPH STAFF REPORT 09-14-2022.pdf", added_on: "2022-09-06", kind: "staff_report" },
        { name: "09-14-2022 BOSPH Copy Teste.pdf", added_on: "2022-09-29", kind: "vote_record" },
        { name: "TREE SURVEY 03-6-12.pdf", added_on: "2021-09-13", kind: "other" },
      ],
    }));
    expect(docs.map((d) => [d.kind, d.name])).toEqual([
      ["application", "LDA.pdf"],
      ["application", "SUBMISSION 1 PAPERWORK.pdf"],
      ["justification", "SUBMISSION 3 - STATEMENT OF JUSTIFICATION.pdf"],
      ["staff_report", "BOSPH STAFF REPORT 09-14-2022.pdf"],
      ["disclosure", "BOSPH DISCLOSURE AFFIDAVIT 08-31-2022.pdf"],
      ["disclosure", "BOSPH DISCLOSURE REAFFIRMATION 08-31-2022.pdf"],
      ["vote_record", "09-14-2022 BOSPH Copy Teste.pdf"],
    ]);
  });
});

describe("applicantsOf", () => {
  it("names the applicant's organization, or the person when no organization is given, once", () => {
    expect(applicantsOf(landmarc("x", { contacts: [
      { role: "Applicant", organization: "Stack Infrastructure", person: null },
      { role: "Representative/Authorized Agent", organization: "Stack Infrastructure", person: null },
      { role: "Co-Applicant", organization: null, person: "A Person" },
      { role: "Applicant", organization: "Legacy Conversion Contact", person: null },
      { role: "Applicant", organization: "Loudoun County Legacy Staff", person: null },
    ] }))).toEqual(["Stack Infrastructure", "A Person"]);
  });
});

describe("dataCenterPlans", () => {
  it("keeps plans whose name says data center and drops rows that repeat a legislative application", () => {
    const plan = (number: string, name: string): ReviewPlan => ({
      key: number, county: "Loudoun", number, type: "Engineering Plan", status: "Approved", name,
      application_date: null, site_keys: [], record_url: null, source_url: "https://example.test", evidence_label: "lead",
    });
    const out = dataCenterPlans([plan("STPL-2020-0001", "LC9 & LC10 Data Center"), plan("ZMAP-2020-0001", "X Data Center"), plan("STPL-2019-0002", "Retail")],
      [app("ZMAP-2020-0001")]);
    expect(out.map((p) => p.number)).toEqual(["STPL-2020-0001"]);
  });
});
