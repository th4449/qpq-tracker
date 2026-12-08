// src/lib/queries/lobbying.ts
//
// Query functions for lobbying data. Uses three data sources:
//   1. lobbying_filings — structured LDA filings linked to QPQ entities
//   2. lobbyview_* tables — raw LobbyView CSV data (reports, bills,
//      issues) for bill-level lobbying activity. LobbyView's bulk CSVs
//      carry no lobbyist-level data, so lobbyview_lobbyists is always
//      empty and nothing here may count on it.
//   3. lda_lobbyist_positions — the covered-position field of Senate LDA
//      filings (migration 155), the only revolving-door source, read
//      through the page_payload_cache-backed get_revolving_door* RPCs.
//
// All functions use the service client to bypass RLS for aggregation.
//
// The aggregate reads throw on a database error. These pages are ISR
// (revalidate 3600): returning zeros or [] on an error cached an outage as
// real zeros for an hour. A thrown error renders uncached, and ISR keeps
// serving the last good page.

import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type LobbyingSpender = {
  entity_id: string;
  entity_name: string;
  entity_type: string;
  total_spent: number;
  filing_count: number;
  recent_spent: number; // last 2 years
  top_issues: string[];
};

export type LobbyingFirm = {
  entity_id: string | null;
  registrant_name: string;
  total_income: number;
  client_count: number;
  filing_count: number;
};

export type LobbyingIssueBreakdown = {
  issue_code: string;
  issue_label: string;
  total_spent: number;
  filing_count: number;
  top_clients: string[];
};

export type RevolvingDoorPerson = {
  lobbyist_id: number;
  lobbyist_name: string;
  covered_position: string | null;
  // Branch label derived from the disclosed position text (migration 155).
  government_entity: string | null;
  registrant_name: string | null;
  report_count: number;
  client_count: number;
  first_year: number | null;
  last_year: number | null;
  latest_filing_url: string | null;
  clients: string[];
};

export type RevolvingDoorStats = {
  former_officials: number;
  filings: number;
  registrants: number;
  first_year: number | null;
  last_year: number | null;
  sweep: {
    year: number;
    next_page: number;
    total_pages: number | null;
    total_filings: number | null;
    completed_at: string | null;
  }[];
};

export type BillLobbyingActivity = {
  bill_number: string;
  congress_number: number;
  client_count: number;
  top_clients: string[];
  registrant_count: number;
};

export type EntityLobbyingProfile = {
  total_spent: number;
  recent_spent: number;
  filing_count: number;
  by_year: { year: number; amount: number }[];
  top_issues: { code: string; label: string; amount: number }[];
  lobbyists: { name: string; is_former_official: boolean; position: string | null }[];
  bills_lobbied: { bill: string; congress: number }[];
  registrants: { name: string; amount: number }[];
  /** Reports the entity filed for itself (in-house lobbying), never a retained firm. */
  in_house_spent: number;
};

export type LobbyingStats = {
  total_filings: number;
  total_spent: number;
  unique_clients: number;
  unique_registrants: number;
  revolving_door_count: number;
  year_range: { min: number; max: number };
};

// ---------------------------------------------------------------------------
// Issue code labels: the Senate LDA general issue code list, as filed.
// Every code in lobbying_filings.issue_area_codes is on this list (checked
// 2026-12-08). The earlier hand-made map mislabelled HOM (Homeland
// Security, not Housing), TEC (Telecommunications), BNK (Bankruptcy, not
// Banking) and SCI, and was missing ENG, BAN, HOU and AUT, which then
// showed as raw codes.
// ---------------------------------------------------------------------------

const ISSUE_LABELS: Record<string, string> = {
  ACC: "Accounting",
  ADV: "Advertising",
  AER: "Aerospace",
  AGR: "Agriculture",
  ALC: "Alcohol and Drug Abuse",
  ANI: "Animals",
  APP: "Apparel/Clothing Industry/Textiles",
  ART: "Arts/Entertainment",
  AUT: "Automotive Industry",
  AVI: "Aviation/Aircraft/Airlines",
  BAN: "Banking",
  BNK: "Bankruptcy",
  BEV: "Beverage Industry",
  BUD: "Budget/Appropriations",
  CAW: "Clean Air and Water (Quality)",
  CDT: "Commodities (Big Ticket)",
  CHM: "Chemicals/Chemical Industry",
  CIV: "Civil Rights/Civil Liberties",
  COM: "Communications/Broadcasting/Radio/TV",
  CPI: "Computer Industry",
  CSP: "Consumer Issues/Safety/Products",
  CON: "Constitution",
  CPT: "Copyright/Patent/Trademark",
  DEF: "Defense",
  DOC: "District of Columbia",
  DIS: "Disaster Planning/Emergencies",
  ECN: "Economics/Economic Development",
  EDU: "Education",
  ENG: "Energy/Nuclear",
  ENV: "Environmental/Superfund",
  FAM: "Family Issues/Abortion/Adoption",
  FIR: "Firearms/Guns/Ammunition",
  FIN: "Financial Institutions/Investments/Securities",
  FOO: "Food Industry (Safety, Labeling, etc.)",
  FOR: "Foreign Relations",
  FUE: "Fuel/Gas/Oil",
  GAM: "Gaming/Gambling/Casino",
  GOV: "Government Issues",
  HCR: "Health Issues",
  HOM: "Homeland Security",
  HOU: "Housing",
  IMM: "Immigration",
  IND: "Indian/Native American Affairs",
  INS: "Insurance",
  INT: "Intelligence and Surveillance",
  LBR: "Labor Issues/Antitrust/Workplace",
  LAW: "Law Enforcement/Crime/Criminal Justice",
  MAN: "Manufacturing",
  MAR: "Marine/Maritime/Boating/Fisheries",
  MIA: "Media (Information/Publishing)",
  MED: "Medical/Disease Research/Clinical Labs",
  MMM: "Medicare/Medicaid",
  MON: "Minting/Money/Gold Standard",
  NAT: "Natural Resources",
  PHA: "Pharmacy",
  POS: "Postal",
  RRR: "Railroads",
  RES: "Real Estate/Land Use/Conservation",
  REL: "Religion",
  RET: "Retirement",
  ROD: "Roads/Highway",
  SCI: "Science/Technology",
  SMB: "Small Business",
  SPO: "Sports/Athletics",
  TAR: "Miscellaneous Tariff Bills",
  TAX: "Taxation/Internal Revenue Code",
  TEC: "Telecommunications",
  TOB: "Tobacco",
  TOR: "Torts",
  TRD: "Trade (Domestic & Foreign)",
  TRA: "Transportation",
  TOU: "Travel/Tourism",
  TRU: "Trucking/Shipping",
  URB: "Urban Development/Municipalities",
  UNM: "Unemployment",
  UTI: "Utilities",
  VET: "Veterans",
  WAS: "Waste (hazardous/solid/interstate/nuclear)",
  WEL: "Welfare",
};

export function getIssueLabel(code: string): string {
  return ISSUE_LABELS[code] || code;
}

// ---------------------------------------------------------------------------
// Global Stats
// ---------------------------------------------------------------------------

export async function getLobbyingStats(): Promise<LobbyingStats> {
  const supabase = createServiceClient();

  // Sums run in the database (migration 270): PostgREST returns at most
  // 1,000 rows, so adding up fetched rows here only ever saw 1,000 of the
  // filings. The function skips filings an amendment supersedes (268).
  // total_filings counts every live filing; total_spent counts a client's
  // own report when it filed one for the quarter, and outside firms'
  // reports otherwise (394c), so no payment is added twice.
  const { data: row, error } = await supabase.rpc("get_lobbying_page_stats");
  if (error) throw new Error(`get_lobbying_page_stats failed: ${error.message}`);
  const stats = (row ?? {}) as Record<string, number | null>;

  // Revolving door count: the same cached figure the Explorer shows, from
  // lda_lobbyist_positions. This card used to count lobbyview_lobbyists,
  // which is always empty, so it read 0 even after migration 155 filled
  // the Explorer.
  const revolving = await getRevolvingDoorStats();

  return {
    total_filings: Number(stats.total_filings) || 0,
    total_spent: Number(stats.total_spent) || 0,
    unique_clients: Number(stats.unique_clients) || 0,
    unique_registrants: Number(stats.unique_registrants) || 0,
    revolving_door_count: revolving?.former_officials ?? 0,
    year_range: {
      min: Number(stats.min_year) || 0,
      max: Number(stats.max_year) || 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Top Spenders Leaderboard
// ---------------------------------------------------------------------------

export async function getTopSpenders(limit = 25): Promise<LobbyingSpender[]> {
  const supabase = createServiceClient();

  // Aggregated in the database (migration 270) under the client money rule
  // (394c): filing_count is the filings counted toward the total.
  const { data, error } = await supabase.rpc("get_lobbying_top_spenders", {
    p_limit: limit,
    p_recent_from: new Date().getFullYear() - 1,
  });
  if (error) throw new Error(`get_lobbying_top_spenders failed: ${error.message}`);

  return (data ?? []).map((r: {
    entity_id: string; entity_name: string | null; entity_type: string | null;
    total_spent: number; filing_count: number; recent_spent: number; top_issue_codes: string[] | null;
  }) => ({
    entity_id: r.entity_id,
    entity_name: r.entity_name || "Unknown",
    entity_type: r.entity_type || "organization",
    total_spent: Number(r.total_spent) || 0,
    filing_count: Number(r.filing_count) || 0,
    recent_spent: Number(r.recent_spent) || 0,
    top_issues: (r.top_issue_codes ?? []).map(getIssueLabel),
  }));
}

// ---------------------------------------------------------------------------
// Top Lobbying Firms (registrants)
// ---------------------------------------------------------------------------

export async function getTopFirms(limit = 25): Promise<LobbyingFirm[]> {
  const supabase = createServiceClient();

  // Aggregated in the database (migration 270) over the reports outside
  // firms filed; a client's own report is not firm income (394d).
  const { data, error } = await supabase.rpc("get_lobbying_top_firms", { p_limit: limit });
  if (error) throw new Error(`get_lobbying_top_firms failed: ${error.message}`);

  return (data ?? []).map((r: {
    entity_id: string; registrant_name: string | null; total_income: number; client_count: number; filing_count: number;
  }) => ({
    entity_id: r.entity_id,
    registrant_name: r.registrant_name || "Unknown Firm",
    total_income: Number(r.total_income) || 0,
    client_count: Number(r.client_count) || 0,
    filing_count: Number(r.filing_count) || 0,
  }));
}

// ---------------------------------------------------------------------------
// Issue Breakdown
// ---------------------------------------------------------------------------

export async function getIssueBreakdown(limit = 20): Promise<LobbyingIssueBreakdown[]> {
  const supabase = createServiceClient();

  // Aggregated in the database (migration 270) over the filings that count
  // toward client spending (394c). A filing counts under each issue code it
  // lists; top clients are the three that spent most on filings listing the
  // issue.
  const { data, error } = await supabase.rpc("get_lobbying_issue_breakdown", { p_limit: limit });
  if (error) throw new Error(`get_lobbying_issue_breakdown failed: ${error.message}`);

  return (data ?? []).map((r: {
    issue_code: string; total_spent: number; filing_count: number; top_client_names: string[] | null;
  }) => ({
    issue_code: r.issue_code,
    issue_label: getIssueLabel(r.issue_code),
    total_spent: Number(r.total_spent) || 0,
    filing_count: Number(r.filing_count) || 0,
    top_clients: r.top_client_names ?? [],
  }));
}

// ---------------------------------------------------------------------------
// Revolving Door — former officials now lobbying
// ---------------------------------------------------------------------------

// Former officials now lobbying, from the covered-position field of Senate
// LDA filings (lda_lobbyist_positions, migration 155). The earlier LobbyView
// source never had a lobbyists dataset loaded, so this list was always empty.
export async function getRevolvingDoor(limit = 100): Promise<RevolvingDoorPerson[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_revolving_door", { p_limit: limit });
  if (error) throw new Error(`get_revolving_door failed: ${error.message}`);
  return ((data ?? []) as RevolvingDoorPerson[]).map((p) => ({
    ...p,
    report_count: Number(p.report_count ?? 0),
    client_count: Number(p.client_count ?? 0),
    clients: p.clients ?? [],
  }));
}

export async function getRevolvingDoorStats(): Promise<RevolvingDoorStats | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_revolving_door_stats");
  if (error) throw new Error(`get_revolving_door_stats failed: ${error.message}`);
  if (!data) return null;
  const s = data as RevolvingDoorStats;
  return {
    ...s,
    former_officials: Number(s.former_officials ?? 0),
    filings: Number(s.filings ?? 0),
    registrants: Number(s.registrants ?? 0),
    sweep: s.sweep ?? [],
  };
}

// ---------------------------------------------------------------------------
// Bill Lobbying Activity — which bills are most lobbied
// ---------------------------------------------------------------------------

export async function getBillLobbyingActivity(
  limit = 25,
  congressNumber?: number,
): Promise<BillLobbyingActivity[]> {
  const supabase = createServiceClient();

  // lobbyview_bill_activity holds per-bill counts over all 12.6M LobbyView
  // bill rows (migrations 272, 273). Reading lobbyview_bills here only ever
  // saw the 1,000 rows PostgREST returns.
  let query = supabase
    .from("lobbyview_bill_activity")
    .select("bill_number, congress_number, client_count, registrant_count, top_clients")
    .order("client_count", { ascending: false })
    .order("bill_number", { ascending: true })
    .limit(limit);

  if (congressNumber) {
    query = query.eq("congress_number", congressNumber);
  }

  const { data, error } = await query;
  if (error) throw new Error(`lobbyview_bill_activity read failed: ${error.message}`);

  return (data ?? []).map((b) => ({
    bill_number: b.bill_number,
    congress_number: b.congress_number,
    client_count: b.client_count,
    top_clients: b.top_clients ?? [],
    registrant_count: b.registrant_count,
  }));
}

// ---------------------------------------------------------------------------
// Entity-specific lobbying profile
// ---------------------------------------------------------------------------

// One LDA filing where the entity is the client, as lobbying_filings_counted
// returns it (migration 394c).
export type EntityLobbyingFiling = {
  amount: number | string | null;
  filing_year: number | null;
  issue_area_codes: string[] | null;
  registrant_entity_id: string | null;
  bills_referenced: string[] | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lobbyists: any;
  filed_by: "client" | "firm" | null;
  counts_for_client: boolean | null;
};

export async function getEntityLobbyingProfile(
  entityId: string,
): Promise<EntityLobbyingProfile | null> {
  const supabase = createServiceClient();

  // Every live filing where this entity is the client. The view skips
  // reports an amendment replaces (268) and excluded rows, and marks which
  // filings count toward the client's spending (394c). Paged by id: a large
  // client files more than the 1,000 rows PostgREST returns at once.
  const { data: filings } = await fetchAll<EntityLobbyingFiling & { id: string }>(
    supabase
      .from("lobbying_filings_counted")
      .select("id, amount, filing_year, issue_area_codes, registrant_entity_id, bills_referenced, lobbyists, filed_by, counts_for_client")
      .eq("client_entity_id", entityId),
    { idColumn: "id" },
  );

  if (filings.length === 0) return null;

  const { regIds, build } = summarizeEntityLobbying(filings, entityId, new Date().getFullYear());

  // Fetch registrant names
  const regNames = new Map<string, string>();
  for (let i = 0; i < regIds.length; i += 200) {
    const batch = regIds.slice(i, i + 200);
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", batch);
    for (const e of data ?? []) regNames.set(e.id, e.name);
  }

  return build(regNames);
}

// The money rule (migration 394c): a client that filed its own report for a
// quarter included its payments to outside firms in that report, so the
// firms' reports for that quarter are not added again. Totals, years and
// issues sum only the filings with counts_for_client. The firm list still
// shows every outside firm's reported income from this client, and lobbyists
// and bills come from every filing.
export function summarizeEntityLobbying(
  filings: EntityLobbyingFiling[],
  entityId: string,
  currentYear: number,
): { regIds: string[]; build: (regNames: Map<string, string>) => EntityLobbyingProfile } {
  let totalSpent = 0;
  let recentSpent = 0;
  let countedFilings = 0;
  const yearMap = new Map<number, number>();
  const issueMap = new Map<string, { amount: number; filings: number }>();
  const lobbyistSet = new Map<string, { former: boolean; position: string | null }>();
  const billSet = new Set<string>();
  const registrantMap = new Map<string, number>();
  let inHouseSpent = 0;

  for (const f of filings) {
    const amt = Number(f.amount) || 0;
    const year = Number(f.filing_year) || 0;
    // A row from before the view existed carries no flag: count it.
    const counts = f.counts_for_client !== false;
    const ownReport = f.filed_by === "client" || (f.filed_by == null && f.registrant_entity_id === entityId);

    if (counts) {
      countedFilings += 1;
      totalSpent += amt;
      if (year >= currentYear - 1) recentSpent += amt;
      if (year > 0) {
        yearMap.set(year, (yearMap.get(year) || 0) + amt);
      }
    }

    // Issues rank by counted money; ties break on how many filings list the
    // code, as get_lobbying_top_spenders does.
    for (const code of f.issue_area_codes || []) {
      const cur = issueMap.get(code) ?? { amount: 0, filings: 0 };
      if (counts) cur.amount += amt;
      cur.filings += 1;
      issueMap.set(code, cur);
    }

    // Parse lobbyists JSON
    const lobbyists = f.lobbyists || [];
    if (Array.isArray(lobbyists)) {
      for (const l of lobbyists) {
        if (l && typeof l === "object" && l.name) {
          if (!lobbyistSet.has(l.name)) {
            lobbyistSet.set(l.name, {
              former: l.is_former_official || false,
              position: l.covered_position || null,
            });
          }
        }
      }
    }

    for (const bill of f.bills_referenced || []) {
      billSet.add(bill);
    }

    // The client's own reports are in-house lobbying; listing them under
    // "firms retained" named PhRMA as its own lobbyist. filed_by also
    // catches own reports filed under another spelling of the client's name
    // (migration 394b), whose registrant is a separate entity.
    if (ownReport) {
      inHouseSpent += amt;
    } else if (f.registrant_entity_id) {
      registrantMap.set(
        f.registrant_entity_id,
        (registrantMap.get(f.registrant_entity_id) || 0) + amt,
      );
    }
  }

  const build = (regNames: Map<string, string>): EntityLobbyingProfile => ({
    total_spent: totalSpent,
    recent_spent: recentSpent,
    filing_count: countedFilings,
    by_year: Array.from(yearMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, amount]) => ({ year, amount })),
    top_issues: Array.from(issueMap.entries())
      .filter(([, v]) => v.amount > 0)
      .sort((a, b) => b[1].amount - a[1].amount || b[1].filings - a[1].filings || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([code, v]) => ({ code, label: getIssueLabel(code), amount: v.amount })),
    lobbyists: Array.from(lobbyistSet.entries())
      .map(([name, info]) => ({
        name,
        is_former_official: info.former,
        position: info.position,
      })),
    bills_lobbied: Array.from(billSet).slice(0, 20).map(bill => {
      // Parse "HR1234" or "S567" format
      return { bill, congress: 0 };
    }),
    registrants: Array.from(registrantMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([id, amount]) => ({
        name: regNames.get(id) || "Unknown",
        amount,
      })),
    in_house_spent: inHouseSpent,
  });

  return { regIds: Array.from(registrantMap.keys()), build };
}

// ---------------------------------------------------------------------------
// Spending by year (for trend charts)
// ---------------------------------------------------------------------------

export async function getLobbyingByYear(): Promise<{ year: number; total: number; filings: number }[]> {
  const supabase = createServiceClient();

  // Aggregated in the database (migration 270) over the filings that count
  // toward client spending (394c).
  const { data, error } = await supabase.rpc("get_lobbying_by_year");
  if (error) throw new Error(`get_lobbying_by_year failed: ${error.message}`);

  return (data ?? []).map((r: { year: number; total: number; filings: number }) => ({
    year: Number(r.year),
    total: Number(r.total) || 0,
    filings: Number(r.filings) || 0,
  }));
}
