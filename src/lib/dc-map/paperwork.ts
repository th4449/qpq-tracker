// src/lib/dc-map/paperwork.ts
//
// Sorts the county records that cover a project's sites into the three
// groups the review panel shows (PLAN.md section 10): the data center
// applications, the countywide rules that apply, and the other records whose
// boundaries happen to cover the site. A record joins the first group only
// on something it says itself or that the county says about it: an outline
// alone is not enough (a 2012 retail rezoning and an airport overlay both
// cover the Compass Creek site, for example).

import type {
  LandmarcDocumentKind, ReviewApplication, ReviewIdentification, ReviewLandmarcRecord, ReviewPlan, ReviewProject,
} from "./data";

export type DataCenterBasis =
  | "county_dc_layer"
  | "digital_gateway"
  | "county_description"
  | "landmarc_description"
  | "landmarc_documents"
  | "applicant_paperwork"
  | "paperwork_mentions";

export const BASIS_TEXT: Record<DataCenterBasis, string> = {
  county_dc_layer: "Prince William's data center layer names this case",
  digital_gateway: "on Prince William's Digital Gateway layer",
  county_description: "the county's map description mentions a data center",
  landmarc_description: "its LandMARC description mentions a data center",
  landmarc_documents: "a document on its record names a data center",
  applicant_paperwork: "the applicant's paperwork asks for data center use (a reviewer's reading, unverified)",
  paperwork_mentions: "a downloaded form or report on its record mentions a data center (text match, unverified: read the quote)",
};

const DATA_CENTER = /data\s*cent(er|re)/i;

export function dataCenterBases(
  a: ReviewApplication,
  project: ReviewProject,
  landmarc: ReviewLandmarcRecord | undefined,
  identifications: ReviewIdentification[],
): DataCenterBasis[] {
  const out: DataCenterBasis[] = [];
  if (a.number && project.county_case_numbers.includes(a.number)) out.push("county_dc_layer");
  if (a.kind === "pwc_digital_gateway") out.push("digital_gateway");
  if ((a.matched_by ?? []).includes("text")) out.push("county_description");
  if (landmarc?.data_center_terms.description) out.push("landmarc_description");
  if (landmarc?.data_center_terms.documents.length) out.push("landmarc_documents");
  const open = identifications.filter((i) => i.status !== "rejected");
  if (open.some((i) => i.method !== "text_match")) out.push("applicant_paperwork");
  if (open.some((i) => i.method === "text_match")) out.push("paperwork_mentions");
  return out;
}

export type DataCenterApplication = {
  application: ReviewApplication;
  bases: DataCenterBasis[];
  landmarc: ReviewLandmarcRecord | null;
  identifications: ReviewIdentification[];
};

export type SortedRecords = {
  dataCenter: DataCenterApplication[];
  // Only a text match says data center: shown with the quote, not counted.
  possible: DataCenterApplication[];
  rules: ReviewApplication[];
  other: ReviewApplication[];
};

// A countywide measure that names data centers, or Prince William's Data
// Center Opportunity Zone overlay, is a rule that applies to the site. A
// site-scale record with a basis is a data center application, or only a
// possible one when its sole basis is a text match in its documents (a
// mention is not a request). The rest cover the site and say nothing yet
// about a data center.
export function sortRecords(
  project: ReviewProject,
  applications: ReviewApplication[],
  landmarcByApplication: Map<string, ReviewLandmarcRecord>,
  identificationsByApplication: Map<string, ReviewIdentification[]>,
): SortedRecords {
  const out: SortedRecords = { dataCenter: [], possible: [], rules: [], other: [] };
  for (const a of applications) {
    const landmarc = landmarcByApplication.get(a.key);
    const identifications = identificationsByApplication.get(a.key) ?? [];
    const bases = dataCenterBases(a, project, landmarc, identifications);
    if (a.kind === "pwc_overlay" || (a.area_wide_hint && bases.length)) out.rules.push(a);
    else if (bases.length === 1 && bases[0] === "paperwork_mentions") out.possible.push({ application: a, bases, landmarc: landmarc ?? null, identifications });
    else if (bases.length) out.dataCenter.push({ application: a, bases, landmarc: landmarc ?? null, identifications });
    else out.other.push(a);
  }
  return out;
}

// Site plans and other staff-approved plans whose own name says data center,
// leaving out plan rows that repeat a legislative application.
export function dataCenterPlans(plans: ReviewPlan[], applications: ReviewApplication[]): ReviewPlan[] {
  const numbers = new Set(applications.map((a) => a.number).filter(Boolean));
  return plans.filter((p) => p.name && DATA_CENTER.test(p.name) && !(p.number && numbers.has(p.number)));
}

export const DOCUMENT_LABEL: Record<Exclude<LandmarcDocumentKind, "proffers" | "other">, string> = {
  application: "Application form",
  justification: "Statement of justification",
  staff_report: "Staff report",
  disclosure: "Disclosure of real parties in interest",
  vote_record: "Signed record of the vote (copy teste)",
};

// The documents a researcher opens first, in reading order: the first
// application forms, the latest statement of justification, staff report and
// disclosure, and every signed vote record. Files added the same day are all
// listed (an affidavit and its reaffirmation, say), less redlines when a
// clean copy is there.
export function keyDocuments(record: ReviewLandmarcRecord): { kind: keyof typeof DOCUMENT_LABEL; name: string; added_on: string | null }[] {
  const of = (kind: LandmarcDocumentKind) => record.documents.filter((d) => d.kind === kind);
  type Doc = ReviewLandmarcRecord["documents"][number];
  const sameDay = (xs: Doc[], day: string | null | undefined) => {
    const on = xs.filter((d) => d.added_on === day);
    const clean = on.filter((d) => !/redline/i.test(d.name));
    return clean.length ? clean : on;
  };
  const first = (xs: Doc[]) => (xs.length ? sameDay(xs, xs[0].added_on) : []);
  const last = (xs: Doc[]) => (xs.length ? sameDay(xs, xs[xs.length - 1].added_on) : []);
  return [
    ...first(of("application")).map((d) => ({ ...d, kind: "application" as const })),
    ...last(of("justification")).map((d) => ({ ...d, kind: "justification" as const })),
    ...last(of("staff_report")).map((d) => ({ ...d, kind: "staff_report" as const })),
    ...last(of("disclosure")).map((d) => ({ ...d, kind: "disclosure" as const })),
    ...of("vote_record").map((d) => ({ ...d, kind: "vote_record" as const })),
  ];
}

// LandMARC puts "Legacy Conversion Contact" or "Loudoun County Legacy
// Staff" on records carried over from the old system: placeholders, not
// applicants.
const PLACEHOLDER = /\blegacy\b/i;

export function applicantsOf(record: ReviewLandmarcRecord | null): string[] {
  if (!record) return [];
  return [...new Set(record.contacts.filter((c) => /applicant/i.test(c.role ?? "")).map((c) => c.organization ?? c.person)
    .filter((x): x is string => Boolean(x) && !PLACEHOLDER.test(x!)))];
}
