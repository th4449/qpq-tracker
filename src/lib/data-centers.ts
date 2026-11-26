// src/lib/data-centers.ts
// Shared types, labels and formatting for the data center study pages
// (/data-centers, /data-centers/findings, /data-centers/report). The figures
// come from data_center_study_cache, one jsonb row that
// refresh_data_center_study_cache() (migration 275) rebuilds with the
// nightly stats caches from the study's loaded rows: payer money is corporate
// and PAC direct giving reported in the sixteen states' filing systems,
// excluding transfers between a politician's own committees, conduit memo
// lines and counterweight gifts. Executives' personal giving, super PAC
// money, 527 transfers and lobbying are different money types and are never
// added to it (docs/reports/QPQ-Data-Center-Study.md, section 3.2).

import { createServiceClient } from "@/lib/supabase/server";
import { STATUS_LABELS, TYPE_LABELS, POSITION_LABELS, statusLabel } from "@/lib/outcome-labels";

export { STATUS_LABELS, TYPE_LABELS, POSITION_LABELS, statusLabel };

export type StudyFamily = {
  family: string;
  amt: number;
  n: number;
  states: number;
  by_state: Record<string, number>;
  entities: { id: string; name: string; type: string }[];
};

export type StudyVote = {
  outcome_id: string;
  title: string;
  slug: string | null;
  status: string | null;
  position: string;
  date: string | null;
  chamber: string | null;
  /** The roll's number, and its question as the record words it (migration 318). Absent on a cache built before it. */
  roll?: number | null;
  question?: string | null;
};

export type StudyEdge = {
  outcome_id: string;
  title: string;
  slug: string | null;
  status: string | null;
  type: string;
  date: string | null;
};

export type StudyPolitician = {
  id: string;
  name: string;
  st: string;
  amount: number;
  rows: number;
  donors: number;
  office: string | null;
  party: string | null;
  payers: { family: string; amount: number }[] | null;
  votes: StudyVote[];
  n_votes: number;
  n_outcomes: number;
  edges: StudyEdge[];
  n_edges: number;
};

export type StudyActor = {
  entity_id: string;
  name: string;
  entity_type: string;
  type: string;
  date: string | null;
};

export type StudyOutcome = {
  id: string;
  title: string;
  type: string | null;
  status: string | null;
  date: string | null;
  official_url: string | null;
  st: string;
  slug: string | null;
  n_votes: number;
  yeas: number;
  nays: number;
  /** The last recorded roll call in each chamber among the members loaded: {house: {n, yea, nay, date, question}, ...}.
   *  `question` is set when that roll was procedural (cloture, a substitute, the Governor's recommendation). */
  tallies: Record<string, { n: number; yea: number; nay: number; date: string | null; question?: string | null }>;
  actors: StudyActor[];
  action_kind?: string | null;
  binding_force?: string | null;
  verified_on?: string | null;
};

export type StudyState = {
  st: string;
  state_name: string;
  rows: number;
  amount: number;
  donors: number;
  recipients: number;
  first_date: string | null;
  last_date: string | null;
  top_payers: { family: string; amount: number }[];
  top_recipients: { id: string; name: string; type: string; amount: number }[];
  outcomes: number;
  outcomes_enacted: number;
  outcomes_blocked: number;
  outcomes_other: number;
  votes: number;
  politicians: number;
};

export type StudyTotals = {
  states: number;
  rows: number;
  amount: number;
  donors: number;
  recipients: number;
  first_date: string | null;
  last_date: string | null;
  families: number;
  politicians: number;
  outcomes: number;
  outcomes_enacted: number;
  votes: number;
  voters: number;
  lda_filings: number;
  lda_amount: number;
};

export type DataCenterStudy = {
  generated_at: string;
  methodology_version?: string;
  totals: StudyTotals;
  families: StudyFamily[];
  politicians: StudyPolitician[];
  /** The twelve largest recipients in each state, keyed by state code (migration 310). Absent on a cache built before it. */
  state_politicians?: Record<string, StudyPolitician[]>;
  outcomes: StudyOutcome[];
  states: StudyState[];
};

/** A state's largest payer-set recipients: the per-state list where the cache has one, else the national list filtered. */
export function statePoliticians(study: DataCenterStudy, st: string): StudyPolitician[] {
  return study.state_politicians?.[st] ?? study.politicians.filter((p) => p.st === st);
}

export async function getDataCenterStudy(): Promise<{ study: DataCenterStudy; refreshedAt: string } | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("data_center_study_cache")
    .select("payload, refreshed_at")
    .eq("id", 1)
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("data_center_study_cache read failed:", error.message);
    return null;
  }
  const payload = data.payload as DataCenterStudy | null;
  if (!payload?.totals) return null;

  // jsonb_agg yields null when a new preview has no matching records.
  const study = {
    ...payload,
    families: payload.families ?? [],
    politicians: payload.politicians ?? [],
    outcomes: payload.outcomes ?? [],
    states: payload.states ?? [],
  };
  return { study, refreshedAt: data.refreshed_at as string };
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

export type PayerClass = "Utility" | "Hyperscaler" | "Data center operator" | "Trade group, developer, pipeline or investor" | "Other company";

const UTILITIES = new Set([
  "Dominion Energy", "Duke Energy", "AEP", "Entergy", "Southern Company / Georgia Power", "PG&E", "Edison International", "Sempra",
  "Xcel Energy", "DTE Energy", "CMS / Consumers Energy", "Ameren", "Exelon (ComEd, PECO)", "NextEra", "Vistra", "NRG Energy", "Oncor",
  "CenterPoint Energy", "Cleco", "NiSource / NIPSCO", "WEC Energy Group", "Alliant Energy", "Madison Gas & Electric",
  "Portland General Electric", "PacifiCorp", "APS / Pinnacle West", "Salt River Project", "ALLETE (Minnesota Power)", "Great River Energy",
  "Otter Tail Power", "ITC Holdings", "El Paso Electric", "MidAmerican Energy", "Umatilla Electric Cooperative", "Gas South",
  "Constellation Energy", "PPL",
]);
const HYPERSCALERS = new Set(["Google", "Amazon", "Meta", "Microsoft", "Oracle"]);
const OPERATORS = new Set([
  "Switch", "QTS Data Centers", "Digital Realty", "CloudHQ", "Vantage Data Centers", "STACK Infrastructure",
  "Lifeline Data Centers", "Skybox Datacenters", "Crow Holdings",
]);

// Energy Transfer is a pipeline company and Black Mountain Power an independent
// power developer, not regulated utilities; the Data Center Coalition is the
// operators' trade association, not an operator. All fall in the fourth class.
export function payerClass(family: string): PayerClass {
  if (family === "Tesla") return "Other company";
  if (UTILITIES.has(family)) return "Utility";
  if (HYPERSCALERS.has(family)) return "Hyperscaler";
  if (OPERATORS.has(family)) return "Data center operator";
  return "Trade group, developer, pipeline or investor";
}

export const CLASS_COLORS: Record<PayerClass, string> = {
  "Other company": "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]",
  Utility: "bg-[#FDF3E7] text-[#8A4B08] border-[#F2D7B5]",
  Hyperscaler: "bg-[#E8F0FE] text-[#1A3656] border-[#C7D7F3]",
  "Data center operator": "bg-[#E6F4EA] text-[#1E6B3A] border-[#BFE3CB]",
  "Trade group, developer, pipeline or investor": "bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]",
};


export const STATUS_COLORS: Record<string, string> = {
  enacted: "bg-[#E6F4EA] text-[#1E6B3A]",
  passed: "bg-[#E8F0FE] text-[#1A3656]",
  vetoed: "bg-[#FDECEC] text-[#8B1E1E]",
  failed: "bg-[#FDECEC] text-[#8B1E1E]",
  dismissed: "bg-[#FDECEC] text-[#8B1E1E]",
  pending: "bg-[#FFF7E0] text-[#7A5A00]",
  proposed: "bg-[#FFF7E0] text-[#7A5A00]",
  introduced: "bg-[#F1F5F9] text-[#475569]",
  challenged: "bg-[#F3E8FF] text-[#5B21B6]",
};


export const EDGE_LABELS: Record<string, string> = {
  advocated_for: "advocated for",
  shaped_policy: "shaped",
  issued_rule: "issued",
  proposed_rule: "proposed",
  commented_on: "commented on",
  lobbied_for: "lobbied on",
  benefited: "benefited from",
  enabled: "enabled",
  is_target_of: "was the target of",
  voted_on: "voted on",
};


// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function fmtMoney(n: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

export function fmtMoneyShort(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 10_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `$${Math.round(n / 1_000)}K`;
  return fmtMoney(n);
}

export function fmtNum(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

export function fmtDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function fmtMonthYear(iso: string | null): string {
  if (!iso) return "";
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** Chamber label for a vote tally; California's lower house is the Assembly. */
export function chamberLabel(chamber: string, st: string): string {
  if (chamber === "house") return st === "CA" ? "Assembly" : "House";
  if (chamber === "senate") return "Senate";
  return chamber.charAt(0).toUpperCase() + chamber.slice(1);
}

/** Short office line for a politician card: the stored office, trimmed. */
export function shortOffice(office: string | null): string | null {
  if (!office) return null;
  const cut = office.split(";")[0].trim();
  return cut.length > 90 ? `${cut.slice(0, 87)}…` : cut;
}

/** The filing system each state's rows were read from, for the coverage note. */
export const SOURCE_SYSTEMS: Record<string, string> = {
  AZ: "Secretary of State's See The Money",
  CA: "Cal-Access bulk export",
  GA: "Government Transparency and Campaign Finance Commission (EFile and PeachFile)",
  IL: "State Board of Elections bulk files",
  IN: "Election Division bulk files",
  LA: "Ethics Administration e-filings",
  MI: "MiTN contribution exports",
  MN: "Campaign Finance Board bulk files",
  NC: "State Board of Elections",
  OH: "Secretary of State campaign finance search",
  OR: "ORESTAR transaction exports",
  PA: "Department of State full exports",
  TN: "Registry of Election Finance",
  TX: "Texas Ethics Commission",
  VA: "Virginia Public Access Project (VPAP) and the General Assembly's roll calls",
  WI: "Ethics Commission campaign finance system",
};

/** URL segment for each state page (/data-centers/texas). */
export const STATE_SLUGS: Record<string, string> = {
  VA: "virginia", TX: "texas", GA: "georgia", LA: "louisiana", AZ: "arizona", OH: "ohio", PA: "pennsylvania", IN: "indiana",
  WI: "wisconsin", NC: "north-carolina", TN: "tennessee", IL: "illinois", MI: "michigan", OR: "oregon", MN: "minnesota", CA: "california",
};

export function stateSlug(st: string): string {
  return STATE_SLUGS[st] ?? st.toLowerCase();
}

export function stateFromSlug(slug: string): string | null {
  const hit = Object.entries(STATE_SLUGS).find(([, s]) => s === slug);
  return hit ? hit[0] : null;
}

export const STATE_NAMES: Record<string, string> = {
  US: "Federal", VA: "Virginia", TX: "Texas", GA: "Georgia", LA: "Louisiana", AZ: "Arizona", OH: "Ohio", PA: "Pennsylvania",
  IN: "Indiana", WI: "Wisconsin", NC: "North Carolina", TN: "Tennessee", IL: "Illinois", MI: "Michigan", OR: "Oregon",
  MN: "Minnesota", CA: "California",
};
