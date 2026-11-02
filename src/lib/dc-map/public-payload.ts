// src/lib/dc-map/public-payload.ts
//
// Shape of dc_map_cache.payload (migration 313) and a guard the map page
// runs before it renders anything. get_dc_map_compute() already drops lead
// rows and rows tagged with an open verification key; the guard refuses a
// payload where that failed, where a money figure lacks its kind or form,
// where kinds or forms are added together, or where geometry lacks a
// license. A refused payload renders nothing rather than a wrong claim.

import { isMoneyForm, isMoneyKind, type MoneyForm, type MoneyKind, type PartyRole } from "./money-kinds";

export type EvidenceLabel = "documented" | "partial" | "lead";
export type PublicLabel = Exclude<EvidenceLabel, "lead">;

export type SourceRef = { title: string; url: string; publication: string | null; date: string | null } | null;

export type MapVote = {
  official_entity_id: string;
  name: string;
  vote: "yes" | "no" | "abstain" | "absent" | "recused";
  moved: boolean;
  seconded: boolean;
  party: "D" | "R" | "I" | null;
  district: string | null;
  locator: string | null;
  evidence_label: PublicLabel;
};

export type MapAction = {
  id: string;
  title: string;
  body: string;
  action_type: string;
  scope: "site" | "area";
  basis: string | null;
  document_number: string | null;
  application_number: string | null;
  acceptance_date: string | null;
  action_date: string;
  outcome: string;
  discretionary: boolean;
  record_kind: string;
  evidence_label: PublicLabel;
  source: SourceRef;
  votes: MapVote[];
};

export type MapMoneyLine = {
  date: string;
  amount: number;
  contributor: string | null;
  committee: string;
  committee_kind: "supervisor" | "other_office" | "pac_tied" | null;
  report_id: string;
  schedule: "A" | "B";
  line_id: string;
  relative: { action_id: string; action_date: string; vote: MapVote["vote"]; days_before: number }[];
};

export type MapMoney = {
  official_entity_id: string;
  official_name: string | null;
  money_kind: MoneyKind;
  form: MoneyForm;
  amount: number;
  n: number;
  first_date: string;
  last_date: string;
  evidence_label: PublicLabel;
  lines: MapMoneyLine[];
};

export type MapProject = {
  id: string;
  slug: string;
  name: string;
  aliases: string[];
  county: "Loudoun" | "Prince William";
  campus_id: string | null;
  evidence_label: PublicLabel;
  stated_mw: { value: number; source: SourceRef } | null;
  stated_sqft: { value: number; source: SourceRef } | null;
  rules_on_acceptance: Record<string, unknown>;
  status: { status: string; effective_date: string; evidence_label: PublicLabel; source: SourceRef }[];
  geometries: {
    kind: "point" | "building" | "campus" | "parcel";
    geojson: { type: string; coordinates: unknown };
    centroid: [number | null, number | null];
    bbox: number[] | null;
    license: "ODbL-1.0" | "public-record" | "public-domain";
    provenance: "pnnl" | "county_gis" | "manual";
    evidence_label: PublicLabel;
  }[];
  parties: {
    entity_id: string;
    name: string;
    entity_type: string;
    role: PartyRole;
    via: string | null;
    start_date: string | null;
    end_date: string | null;
    evidence_label: PublicLabel;
    source: SourceRef;
  }[];
  actions: MapAction[];
  money: MapMoney[];
  // statewide context, never added to the project's money
  measures: {
    outcome_id: string;
    title: string;
    status: string | null;
    date: string | null;
    basis: string;
    evidence_label: PublicLabel;
    source: SourceRef;
  }[];
};

export type DcMapPayload = {
  generated_at: string;
  counties: string[];
  licenses: string[];
  projects: MapProject[];
};

export class PublicPayloadError extends Error {
  constructor(public readonly problems: string[]) {
    super(`dc_map_cache payload refused: ${problems.slice(0, 5).join("; ")}${problems.length > 5 ? ` (+${problems.length - 5} more)` : ""}`);
    this.name = "PublicPayloadError";
  }
}

const LICENSES = new Set(["ODbL-1.0", "public-record", "public-domain"]);
const VOTES = new Set(["yes", "no", "abstain", "absent", "recused"]);
// a key that would add kinds or forms together
const TOTAL_KEY = /total|sum|all_kinds|combined/i;

function walkLabels(node: unknown, path: string, problems: string[]): void {
  if (Array.isArray(node)) {
    node.forEach((child, i) => walkLabels(child, `${path}[${i}]`, problems));
    return;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "evidence_label" && value !== "documented" && value !== "partial") {
        problems.push(`${path}: evidence_label ${String(value)}`);
      }
      if (key === "open_keys" && Array.isArray(value) && value.length > 0) {
        problems.push(`${path}: open verification keys ${value.join(", ")}`);
      }
      // geojson is data, not claims
      if (key !== "geojson" && key !== "rules_on_acceptance") walkLabels(value, `${path}.${key}`, problems);
    }
  }
}

export function payloadProblems(payload: DcMapPayload): string[] {
  const problems: string[] = [];
  walkLabels(payload.projects, "projects", problems);
  for (const p of payload.projects ?? []) {
    const at = `project ${p.slug}`;
    if (p.stated_mw && !p.stated_mw.source?.url) problems.push(`${at}: stated MW without a source`);
    if (p.stated_sqft && !p.stated_sqft.source?.url) problems.push(`${at}: stated square feet without a source`);
    for (const g of p.geometries ?? []) {
      if (!LICENSES.has(g.license)) problems.push(`${at}: geometry license ${String(g.license)}`);
      if (g.provenance === "pnnl" && g.license !== "ODbL-1.0") problems.push(`${at}: PNNL geometry not labeled ODbL-1.0`);
    }
    for (const a of p.actions ?? []) {
      for (const v of a.votes ?? []) {
        if (!VOTES.has(v.vote)) problems.push(`${at}: vote ${String(v.vote)} on ${a.title}`);
      }
    }
    for (const m of p.money ?? []) {
      if (!isMoneyKind(m.money_kind) || !isMoneyForm(m.form)) {
        problems.push(`${at}: money without kind or form (${String(m.money_kind)}, ${String(m.form)})`);
      }
      for (const key of Object.keys(m)) {
        if (TOTAL_KEY.test(key)) problems.push(`${at}: money carries a cross-kind field "${key}"`);
      }
      const lineSum = (m.lines ?? []).reduce((s, l) => s + l.amount, 0);
      if (m.lines?.length && Math.abs(lineSum - m.amount) > 0.005) {
        problems.push(`${at}: money for ${m.official_name} does not equal its lines`);
      }
    }
  }
  return problems;
}

export function assertPublicPayload(payload: DcMapPayload): DcMapPayload {
  const problems = payloadProblems(payload);
  if (problems.length) throw new PublicPayloadError(problems);
  return payload;
}
