// src/lib/dc-map/data.ts
//
// Server-side reads for /data-centers/map (PLAN.md section 10). The public
// page reads dc_map_cache only, through the payload guard. Review mode reads
// a file written from local staging by scripts/dc-map/staging/review-payload.js;
// it runs only when DC_MAP_REVIEW=1 and VERCEL_ENV is unset, and
// next.config.mjs refuses to build with the flag set on Vercel.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { createServiceClient } from "@/lib/supabase/server";
import { assertPublicPayload, type DcMapPayload } from "./public-payload";

export type ReviewSite = {
  key: string;
  layer: "point" | "building" | "campus";
  county: "Loudoun" | "Prince William";
  name: string | null;
  operator: string | null;
  ref: string | null;
  footprint_sqft: number | null;
  lat: number;
  lon: number;
  geojson: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  in_campus: string[];
  buildings: string[];
  license: "ODbL-1.0";
  evidence_label: "lead";
};

export type ReviewApplication = {
  key: string;
  county: "Loudoun" | "Prince William";
  kind: "loudoun_legislative_application" | "pwc_zoning_case" | "pwc_use_permit" | "pwc_digital_gateway" | "pwc_overlay";
  number: string | null;
  type: string | null;
  name: string | null;
  project_name: string | null;
  description: string | null;
  approval_date: string | null;
  // Why a row has no date, or what kind of record it is (Prince William).
  date_note: string | null;
  status: string | null;
  ordinance_number: string | null;
  zoning_district: string | null;
  proffers: string | null;
  site_keys: string[];
  matched_by: string[];
  area_wide_hint: boolean;
  conditions: { type: string | null; link: string | null; record_url: string | null; source_url: string }[];
  // The county's own case page, whose Attachments tab holds the documents
  // (LandMARC for Loudoun, the ePortal for Prince William). source_url is
  // the GIS row the record came from.
  record_url: string | null;
  // "search" when the link is a LandMARC search for the number, not the
  // record itself.
  record_link: "record" | "search" | null;
  source_url: string;
  retrieved_at: string;
  evidence_label: "lead";
};

export type ReviewPendingCase = {
  key: string;
  county: "Prince William";
  number: string | null;
  type: string | null;
  name: string | null;
  transmittal_date: string | null;
  staff_report_link: string | null;
  record_url: string | null;
  site_keys: string[];
  source_url: string;
  evidence_label: "lead";
};

export type ReviewPlan = {
  key: string;
  county: "Loudoun" | "Prince William";
  number: string | null;
  type: string | null;
  status: string | null;
  name: string | null;
  application_date: string | null;
  site_keys: string[];
  record_url: string | null;
  source_url: string;
  evidence_label: "lead";
};

// Prince William's own data center tracking layer. GFA is the county's
// figure, always shown with the source the county names for it.
export type ReviewCountyBuilding = {
  key: string;
  county: "Prince William";
  name: string | null;
  address: string | null;
  status: string | null;
  year_built: number | null;
  occupancy_date: string | null;
  permit_case: string | null;
  planning_case: string | null;
  gfa: number | null;
  gfa_source: string | null;
  in_dcoz: string | null;
  lat: number;
  lon: number;
  // The building permit's ePortal page, and the planning case's.
  record_url: string | null;
  case_url: string | null;
  source_url: string;
  evidence_label: "lead";
};

export type ReviewCountyCampus = {
  key: string;
  county: "Prince William";
  name: string | null;
  case_number: string | null;
  case_name: string | null;
  status: string | null;
  zoning_district: string | null;
  planned_gfa: number | null;
  remaining_gfa: number | null;
  in_dcoz: string | null;
  geojson: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  record_url: string | null;
  source_url: string;
  evidence_label: "lead";
};

// A Loudoun application's LandMARC record (scripts/ingest/dc-map/loudoun-landmarc.js):
// the county's description, the applicant and representative of record, and
// the names of the documents on its Attachments tab. No document is read.
export type LandmarcDocumentKind = "vote_record" | "disclosure" | "staff_report" | "justification" | "application" | "proffers" | "other";

export type ReviewLandmarcRecord = {
  record_key: string;
  application_key: string;
  application_number: string;
  plan_type: string | null;
  plan_status: string | null;
  apply_date: string | null;
  complete_date: string | null;
  description: string | null;
  district: string | null;
  contacts: { role: string | null; organization: string | null; person: string | null }[];
  documents: { name: string; added_on: string | null; kind: LandmarcDocumentKind }[];
  data_center_terms: { description: boolean; documents: string[] };
  record_url: string;
  source_url: string;
  retrieved_at: string;
  evidence_label: "lead";
};

// An application's own paperwork read for data center use: by a reviewer
// (scripts/ingest/dc-map/paperwork-identifications.js) or by a text match
// on the downloaded forms (paperwork-text-matches.js). A lead until accepted.
export type ReviewIdentification = {
  record_key: string;
  application_key: string;
  application_number: string;
  applicant: string | null;
  // Absent on reviewer readings.
  method?: "text_match";
  document_kind?: string;
  mentions?: number;
  ocr?: boolean;
  document: string;
  page: number | null;
  quote: string;
  record_url: string | null;
  read_by: string;
  read_on: string;
  status: "pending" | "accepted" | "rejected";
  evidence_label: "lead";
};

// A Loudoun copy teste, the clerk's signed record of a Board action
// (scripts/ingest/dc-map/copy-teste-votes.js). Motions and vote lines are
// verbatim; names are as the record gives them, not yet matched to officials.
export type CopyTesteTally = { yes: string[]; no: string[]; abstain: string[]; absent: string[]; recused: string[]; other: string[] };

export type ReviewCopyTeste = {
  record_key: string;
  application_key: string;
  application_number: string;
  document: string;
  record_url: string;
  ocr: boolean;
  meeting_date: string | null;
  motions: { mover: string; text: string; seconded_by: string | null; amended: boolean; vote_line: string | null; tally: CopyTesteTally | null }[];
  decisive: number | null;
  // What a reviewer should check against the scan.
  checks: string[];
  read_by: string;
  status: "pending" | "accepted" | "rejected";
  evidence_label: "lead";
};

// A Loudoun disclosure document (scripts/ingest/dc-map/disclosure-parties.js):
// an affidavit's organizations and its sworn answers about Board members,
// verbatim; a reaffirmation; or a Board Member Meeting Form, verbatim.
export type ReviewDisclosure = {
  record_key: string;
  application_key: string;
  application_number: string;
  document: string;
  added_on: string | null;
  record_url: string;
  ocr: boolean;
  ocr_pages?: number[];
  pages?: number;
  form: "affidavit" | "reaffirmation" | "board_member_meeting";
  organizations?: { name: string; kind: "corporation" | "partnership"; roles: string[] }[];
  // blank: nothing is written under the question. read_from_page: the date the answer
  // was read from the page image rather than by OCR or the text layer.
  board_answers?: { question: "interest_in_land" | "business_or_gift" | "other"; answer: string | null; page: number; blank?: boolean; read_from_page?: string }[];
  board_member?: string | null;
  project?: string | null;
  verbatim?: string;
  status: "pending" | "accepted" | "rejected";
  evidence_label: "lead";
};

// A vote read from a signed record other than a Loudoun copy teste: Prince
// William's resolutions and ordinances (scripts/ingest/dc-map/checked-records.js).
// Names in the tally are as the record gives them.
export type VoteTally = { yes: string[]; no: string[]; abstain: string[]; absent: string[]; recused: string[] };

export type ReviewVoteRecord = {
  record_key: string;
  county: "Loudoun" | "Prince William";
  title: string;
  application_numbers: string[];
  // The applications whose sites the vote decides or covers. For an
  // area-wide plan amendment, the cases inside its corridor.
  covers_applications: string[];
  scope: "site" | "area";
  date: string;
  date_note: string | null;
  document: string;
  document_id: string | null;
  page: number | null;
  url: string | null;
  moved_by: string | null;
  seconded_by: string | null;
  tally: VoteTally;
  outcome: { text: string; url: string | null } | null;
  names: Record<string, string>;
  source_note: string;
  status: "pending" | "accepted" | "rejected";
  evidence_label: "lead";
};

// One gift from a filing (ELECT): who gave, to which official's committee,
// when, how much, cash or in kind. Never summed across kinds or forms.
export type ReviewMoneyLine = {
  record_key: string;
  // "Virginia" for gifts to state officials.
  county: "Loudoun" | "Prince William" | "Virginia";
  payer: string;
  // Groups a payer's entities ("IBEW Local 26", "IBEW PAC (national)").
  payer_group: string;
  contributor_class: "union" | "union_pac" | "pac" | "organization" | "individual";
  official_key: string;
  official_name: string;
  committee: string | null;
  committee_code: string | null;
  // Why a committee counts as the official's, when it is not their own campaign.
  committee_basis?: string | null;
  report_id: string;
  amended_by: string | null;
  schedule: "A" | "B";
  line_id: string | null;
  date: string;
  amount: number;
  form: "cash" | "in_kind";
  description: string | null;
  source: string;
  status: "pending" | "accepted" | "rejected";
  evidence_label: "lead";
};

// A landowner or executive who gave to a supervisor with a recorded data center
// decision (PLAN.md section 12, item 3). No one else is named. Matched by name
// to an affidavit, or by employer and occupation on the filing, and unverified.
export type ReviewNamedIndividual = {
  record_key: string;
  name: string;
  county: "Loudoun" | "Prince William";
  basis:
    | { kind: "party"; ties: { application_number: string; party: string; roles: string[]; document: string | null }[] }
    | { kind: "employer"; group: string; employer: string; occupation: string };
  gifts: { official_name: string; official_key: string; committee: string; date: string; amount: number; form: "cash" | "in_kind"; report_id: string; line_id: string }[];
  status: "pending" | "accepted" | "rejected";
  evidence_label: "lead";
};

// A Virginia bill the study tracks (scripts/ingest/dc-map/state-chains.js):
// the roll calls linked to it, each member's recorded position on them, and
// the governor's veto or signature where the study records it. `status` is
// the bill's; `status_review` is the review queue's.
export type StatePosition = "yes" | "no" | "abstain" | "not_voting" | "signed" | "vetoed";

export type ReviewStateDecision = {
  record_key: string;
  county: "Virginia";
  bill: string;
  title: string;
  status: string;
  reach: string;
  date: string;
  url: string;
  // Every substantive roll on the bill, from the General Assembly's files.
  // `chamber` names who cast it: "House", "Senate committee".
  rolls: { roll: string; chamber: string; date: string; question: string; url: string }[];
  // One row per member per roll, and the governor's veto or signature, whose
  // `question` is the bill history's line. `member` is the LIS member number,
  // which places a legislator in a local seat (seats.ts).
  actions: { official_key: string; name: string; position: StatePosition; date: string; body: string; roll: string | null; member?: string | null; question?: string }[];
  source_note: string;
  status_review: "pending" | "accepted" | "rejected";
  evidence_label: "lead";
};

export type ProposalLink = { a: string; b: string; basis: "inside_pnnl_campus" | "inside_county_campus" | "county_building_in_pnnl_outline" | "same_county_case" | "data_center_application" | "reviewer_merge"; via: string | null };

export type ReviewLogEntry = { action: "accept" | "reject" | "reopen" | "rename" | "split" | "merge"; reviewer: string; at: string; note: string | null };

// A proposed project (PLAN.md section 3, "Proposed groupings").
export type ReviewProject = {
  proposal_key: string;
  county: "Loudoun" | "Prince William";
  name: string | null;
  name_source: string | null;
  lat: number;
  lon: number;
  pnnl_keys: string[];
  county_building_keys: string[];
  county_campus_keys: string[];
  lineage_applications: string[];
  county_case_numbers: string[];
  links: ProposalLink[];
  operators_osm: string[];
  county_building_status: Record<string, number>;
  flags: ("operators_differ" | "large_group" | "no_data_center_application_found" | "no_name")[];
  status: "pending" | "accepted" | "rejected";
  reviewer: string | null;
  reviewed_at: string | null;
  // project-proposals.js, or review-controls for a row a reviewer made or renamed.
  extracted_by: string;
  review_log?: ReviewLogEntry[];
  derived_from?: string[];
  superseded_by?: string[];
  evidence_label: "lead";
};

export type ReviewPayload = {
  mode: "review";
  generated_at: string;
  note: string;
  counties: string[];
  licenses: string[];
  projects: ReviewProject[];
  sites: ReviewSite[];
  county_buildings: ReviewCountyBuilding[];
  county_campuses: ReviewCountyCampus[];
  applications: ReviewApplication[];
  pending_cases: ReviewPendingCase[];
  plans: ReviewPlan[];
  // Absent from payloads written before 2026-11-03.
  landmarc_records?: ReviewLandmarcRecord[];
  identifications?: ReviewIdentification[];
  copy_testes?: ReviewCopyTeste[];
  disclosures?: ReviewDisclosure[];
  vote_records?: ReviewVoteRecord[];
  money_lines?: ReviewMoneyLine[];
  named_individuals?: ReviewNamedIndividual[];
  state_decisions?: ReviewStateDecision[];
};

// Review mode runs on a local machine, or on a Vercel preview deployment
// of the review branch so invited readers can see the unverified copy and
// comment (PLAN.md section 15.4). Never in production.
export function reviewModeEnabled(): boolean {
  return process.env.DC_MAP_REVIEW === "1" && process.env.VERCEL_ENV !== "production";
}

// Review decisions write to the local staging database, so only the local
// copy takes them; a deployed review copy is read-only.
export function reviewWritable(): boolean {
  return reviewModeEnabled() && !process.env.VERCEL_ENV;
}

export async function getReviewPayload(): Promise<ReviewPayload | null> {
  if (!reviewModeEnabled()) return null;
  try {
    const text = await readFile(path.join(process.cwd(), "data/dc-map/review/payload.json"), "utf8");
    const payload = JSON.parse(text) as ReviewPayload;
    return payload.mode === "review" ? payload : null;
  } catch (e) {
    console.error("dc-map review payload unreadable:", (e as Error).message);
    return null;
  }
}

// Null until dc_map_cache exists in production (phase 7) or while it is
// empty; the page then returns 404.
export async function getPublicPayload(): Promise<DcMapPayload | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.from("dc_map_cache").select("payload").eq("id", 1).maybeSingle();
  if (error || !data?.payload) {
    if (error) console.error("dc_map_cache read failed:", error.message);
    return null;
  }
  const payload = data.payload as DcMapPayload;
  if (!payload.projects?.length) return null;
  return assertPublicPayload(payload);
}
