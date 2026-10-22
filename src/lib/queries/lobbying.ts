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

import { createServiceClient } from "@/lib/supabase/server";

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
// Issue code labels (LDA/LobbyView general issue codes)
// ---------------------------------------------------------------------------

const ISSUE_LABELS: Record<string, string> = {
  HCR: "Health Issues",
  DEF: "Defense",
  TAX: "Taxation/Internal Revenue Code",
  TRD: "Trade",
  FIN: "Financial Institutions/Investments",
  ENE: "Energy/Nuclear",
  ENV: "Environment/Superfund",
  TEC: "Science/Technology",
  TRA: "Transportation",
  AGR: "Agriculture",
  EDU: "Education",
  LAB: "Labor Issues",
  BUD: "Budget/Appropriations",
  IMM: "Immigration",
  COM: "Communications/Broadcasting",
  HOM: "Housing",
  GOV: "Government Issues",
  CPT: "Copyright/Patent/Trademark",
  FOR: "Foreign Relations",
  BNK: "Banking",
  MED: "Medical/Disease Research",
  INS: "Insurance",
  LBR: "Labor/Employment",
  MMM: "Medicare/Medicaid",
  CAW: "Clean Air/Water/Soil",
  UTI: "Utilities",
  ROD: "Roads/Highways",
  FIR: "Firearms/Guns/Ammunition",
  TOB: "Tobacco",
  GAM: "Gaming/Gambling",
  FOO: "Food Industry",
  RET: "Retirement",
  CPI: "Computer Industry",
  SMB: "Small Business",
  PHA: "Pharmacy",
  TEL: "Telecommunications",
  AER: "Aerospace",
  DIS: "Disaster/Emergency Planning",
  INT: "Intelligence",
  NAT: "Natural Resources",
  REL: "Religion",
  SPO: "Sports/Athletics",
  TOX: "Hazardous Waste",
  ALC: "Alcohol/Drug Abuse",
  ANI: "Animals",
  ART: "Arts/Entertainment",
  AVI: "Aviation",
  CHM: "Chemicals/Chemical Industry",
  CIV: "Civil Rights",
  CON: "Consumer Issues",
  CSP: "Consumer Protection",
  DOC: "District of Columbia",
  ECN: "Economics/Econ Development",
  FAM: "Family/Marriage Issues",
  FUE: "Fuel/Gas/Oil",
  IND: "Indian/Native American Affairs",
  LAW: "Law Enforcement/Crime",
  MAN: "Manufacturing",
  MAR: "Marine/Maritime/Boating",
  MIN: "Mining/Minerals",
  MON: "Money/Gold Standard",
  POS: "Postal",
  RES: "Real Estate/Land Use",
  SCI: "Science",
  TAR: "Tariff",
  TRU: "Trucking/Shipping",
  URB: "Urban Development",
  VET: "Veterans",
  WAS: "Waste",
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

  // Stats from lobbying_filings (entity-linked data)
  const { count: totalFilings } = await supabase
    .from("lobbying_filings")
    .select("*", { count: "exact", head: true })
    .is("metadata->>superseded_by_amendment", null); // migration 268: skip reports an amendment replaces

  const { data: spendRow } = await supabase
    .from("lobbying_filings")
    .select("amount")
    .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
    .not("amount", "is", null);

  const totalSpent = (spendRow ?? []).reduce(
    (s, r) => s + (Number(r.amount) || 0), 0
  );

  // Count unique clients and registrants
  const { data: clientIds } = await supabase
    .from("lobbying_filings")
    .select("client_entity_id")
    .not("client_entity_id", "is", null);
  const uniqueClients = new Set((clientIds ?? []).map(r => r.client_entity_id)).size;

  const { data: regIds } = await supabase
    .from("lobbying_filings")
    .select("registrant_entity_id")
    .not("registrant_entity_id", "is", null);
  const uniqueRegistrants = new Set((regIds ?? []).map(r => r.registrant_entity_id)).size;

  // Revolving door count: the same cached figure the Explorer shows, from
  // lda_lobbyist_positions. This card used to count lobbyview_lobbyists,
  // which is always empty, so it read 0 even after migration 155 filled
  // the Explorer.
  const revolving = await getRevolvingDoorStats();

  // Year range
  const { data: yearData } = await supabase
    .from("lobbying_filings")
    .select("filing_year")
    .not("filing_year", "is", null)
    .order("filing_year", { ascending: true })
    .limit(1);

  const { data: yearDataMax } = await supabase
    .from("lobbying_filings")
    .select("filing_year")
    .not("filing_year", "is", null)
    .order("filing_year", { ascending: false })
    .limit(1);

  return {
    total_filings: totalFilings || 0,
    total_spent: totalSpent,
    unique_clients: uniqueClients,
    unique_registrants: uniqueRegistrants,
    revolving_door_count: revolving?.former_officials ?? 0,
    year_range: {
      min: yearData?.[0]?.filing_year || 0,
      max: yearDataMax?.[0]?.filing_year || 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Top Spenders Leaderboard
// ---------------------------------------------------------------------------

export async function getTopSpenders(limit = 25): Promise<LobbyingSpender[]> {
  const supabase = createServiceClient();

  // Get all filings with entity info
  const { data: filings } = await supabase
    .from("lobbying_filings")
    .select("client_entity_id, amount, filing_year, issue_area_codes")
    .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
    .not("client_entity_id", "is", null)
    .not("amount", "is", null);

  if (!filings || filings.length === 0) return [];

  // Aggregate by client entity
  const byEntity = new Map<string, {
    total: number;
    recent: number;
    count: number;
    issues: Map<string, number>;
  }>();

  const currentYear = new Date().getFullYear();

  for (const f of filings) {
    const eid = f.client_entity_id;
    const amt = Number(f.amount) || 0;
    const year = Number(f.filing_year) || 0;

    if (!byEntity.has(eid)) {
      byEntity.set(eid, { total: 0, recent: 0, count: 0, issues: new Map() });
    }
    const entry = byEntity.get(eid)!;
    entry.total += amt;
    entry.count += 1;
    if (year >= currentYear - 1) entry.recent += amt;

    for (const code of f.issue_area_codes || []) {
      entry.issues.set(code, (entry.issues.get(code) || 0) + amt);
    }
  }

  // Sort by total spend
  const sorted = Array.from(byEntity.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, limit);

  // Fetch entity names
  const entityIds = sorted.map(([id]) => id);
  const BATCH = 200;
  const entities = new Map<string, { name: string; type: string }>();

  for (let i = 0; i < entityIds.length; i += BATCH) {
    const batch = entityIds.slice(i, i + BATCH);
    const { data } = await supabase
      .from("entities")
      .select("id, name, type")
      .in("id", batch);
    for (const e of data ?? []) {
      entities.set(e.id, { name: e.name, type: e.type });
    }
  }

  return sorted.map(([id, stats]) => {
    const entity = entities.get(id);
    const topIssues = Array.from(stats.issues.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([code]) => getIssueLabel(code));

    return {
      entity_id: id,
      entity_name: entity?.name || "Unknown",
      entity_type: entity?.type || "organization",
      total_spent: stats.total,
      filing_count: stats.count,
      recent_spent: stats.recent,
      top_issues: topIssues,
    };
  });
}

// ---------------------------------------------------------------------------
// Top Lobbying Firms (registrants)
// ---------------------------------------------------------------------------

export async function getTopFirms(limit = 25): Promise<LobbyingFirm[]> {
  const supabase = createServiceClient();

  const { data: filings } = await supabase
    .from("lobbying_filings")
    .select("registrant_entity_id, client_entity_id, amount")
    .is("metadata->>superseded_by_amendment", null); // migration 268: skip reports an amendment replaces

  if (!filings || filings.length === 0) return [];

  const byReg = new Map<string, { income: number; clients: Set<string>; count: number }>();

  for (const f of filings) {
    const rid = f.registrant_entity_id || "__self";
    if (!byReg.has(rid)) {
      byReg.set(rid, { income: 0, clients: new Set(), count: 0 });
    }
    const entry = byReg.get(rid)!;
    entry.income += Number(f.amount) || 0;
    entry.count += 1;
    if (f.client_entity_id) entry.clients.add(f.client_entity_id);
  }

  const sorted = Array.from(byReg.entries())
    .filter(([id]) => id !== "__self")
    .sort((a, b) => b[1].income - a[1].income)
    .slice(0, limit);

  // Fetch registrant names
  const regIds = sorted.map(([id]) => id);
  const entities = new Map<string, string>();

  for (let i = 0; i < regIds.length; i += 200) {
    const batch = regIds.slice(i, i + 200);
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", batch);
    for (const e of data ?? []) entities.set(e.id, e.name);
  }

  return sorted.map(([id, stats]) => ({
    entity_id: id,
    registrant_name: entities.get(id) || "Unknown Firm",
    total_income: stats.income,
    client_count: stats.clients.size,
    filing_count: stats.count,
  }));
}

// ---------------------------------------------------------------------------
// Issue Breakdown
// ---------------------------------------------------------------------------

export async function getIssueBreakdown(limit = 20): Promise<LobbyingIssueBreakdown[]> {
  const supabase = createServiceClient();

  const { data: filings } = await supabase
    .from("lobbying_filings")
    .select("issue_area_codes, amount, client_entity_id")
    .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
    .not("amount", "is", null);

  if (!filings || filings.length === 0) return [];

  const byIssue = new Map<string, { spent: number; count: number; clients: Set<string> }>();

  for (const f of filings) {
    const amt = Number(f.amount) || 0;
    for (const code of f.issue_area_codes || []) {
      if (!byIssue.has(code)) {
        byIssue.set(code, { spent: 0, count: 0, clients: new Set() });
      }
      const entry = byIssue.get(code)!;
      entry.spent += amt;
      entry.count += 1;
      if (f.client_entity_id) entry.clients.add(f.client_entity_id);
    }
  }

  // Get client names for top clients
  const allClientIds = new Set<string>();
  for (const [, stats] of Array.from(byIssue)) {
    for (const cid of Array.from(stats.clients)) allClientIds.add(cid);
  }

  const clientNames = new Map<string, string>();
  const clientArr = Array.from(allClientIds);
  for (let i = 0; i < clientArr.length; i += 200) {
    const batch = clientArr.slice(i, i + 200);
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", batch);
    for (const e of data ?? []) clientNames.set(e.id, e.name);
  }

  return Array.from(byIssue.entries())
    .sort((a, b) => b[1].spent - a[1].spent)
    .slice(0, limit)
    .map(([code, stats]) => {
      // Get top 3 clients for this issue by frequency
      const topClients = Array.from(stats.clients)
        .slice(0, 3)
        .map(id => clientNames.get(id) || "Unknown");

      return {
        issue_code: code,
        issue_label: getIssueLabel(code),
        total_spent: stats.spent,
        filing_count: stats.count,
        top_clients: topClients,
      };
    });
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
  if (error) {
    console.error("get_revolving_door RPC error:", error);
    return [];
  }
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
  if (error || !data) return null;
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

  let query = supabase
    .from("lobbyview_bills")
    .select("bill_number, congress_number, client_name, registrant_name")
    .limit(50000);

  if (congressNumber) {
    query = query.eq("congress_number", congressNumber);
  }

  const { data: bills } = await query;
  if (!bills || bills.length === 0) return [];

  // Aggregate by bill
  const byBill = new Map<string, {
    congress: number;
    clients: Set<string>;
    registrants: Set<string>;
  }>();

  for (const b of bills) {
    const key = `${b.bill_number}_${b.congress_number}`;
    if (!byBill.has(key)) {
      byBill.set(key, {
        congress: b.congress_number,
        clients: new Set(),
        registrants: new Set(),
      });
    }
    const entry = byBill.get(key)!;
    if (b.client_name) entry.clients.add(b.client_name);
    if (b.registrant_name) entry.registrants.add(b.registrant_name);
  }

  return Array.from(byBill.entries())
    .sort((a, b) => b[1].clients.size - a[1].clients.size)
    .slice(0, limit)
    .map(([key, stats]) => {
      const parts = key.split("_");
      return {
        bill_number: parts[0],
        congress_number: stats.congress,
        client_count: stats.clients.size,
        top_clients: Array.from(stats.clients).slice(0, 5),
        registrant_count: stats.registrants.size,
      };
    });
}

// ---------------------------------------------------------------------------
// Entity-specific lobbying profile
// ---------------------------------------------------------------------------

export async function getEntityLobbyingProfile(
  entityId: string,
): Promise<EntityLobbyingProfile | null> {
  const supabase = createServiceClient();

  // Get filings where this entity is the client
  const { data: filings } = await supabase
    .from("lobbying_filings")
    .select("amount, filing_year, issue_area_codes, registrant_entity_id, bills_referenced, lobbyists")
    .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
    .eq("client_entity_id", entityId)
    .order("filing_year", { ascending: false });

  if (!filings || filings.length === 0) return null;

  const currentYear = new Date().getFullYear();
  let totalSpent = 0;
  let recentSpent = 0;
  const yearMap = new Map<number, number>();
  const issueMap = new Map<string, number>();
  const lobbyistSet = new Map<string, { former: boolean; position: string | null }>();
  const billSet = new Set<string>();
  const registrantMap = new Map<string, number>();

  for (const f of filings) {
    const amt = Number(f.amount) || 0;
    const year = Number(f.filing_year) || 0;

    totalSpent += amt;
    if (year >= currentYear - 1) recentSpent += amt;

    if (year > 0) {
      yearMap.set(year, (yearMap.get(year) || 0) + amt);
    }

    for (const code of f.issue_area_codes || []) {
      issueMap.set(code, (issueMap.get(code) || 0) + amt);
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

    if (f.registrant_entity_id) {
      registrantMap.set(
        f.registrant_entity_id,
        (registrantMap.get(f.registrant_entity_id) || 0) + amt,
      );
    }
  }

  // Fetch registrant names
  const regNames = new Map<string, string>();
  const regIds = Array.from(registrantMap.keys());
  for (let i = 0; i < regIds.length; i += 200) {
    const batch = regIds.slice(i, i + 200);
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", batch);
    for (const e of data ?? []) regNames.set(e.id, e.name);
  }

  return {
    total_spent: totalSpent,
    recent_spent: recentSpent,
    filing_count: filings.length,
    by_year: Array.from(yearMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, amount]) => ({ year, amount })),
    top_issues: Array.from(issueMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([code, amount]) => ({ code, label: getIssueLabel(code), amount })),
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
  };
}

// ---------------------------------------------------------------------------
// Spending by year (for trend charts)
// ---------------------------------------------------------------------------

export async function getLobbyingByYear(): Promise<{ year: number; total: number; filings: number }[]> {
  const supabase = createServiceClient();

  const { data: filings } = await supabase
    .from("lobbying_filings")
    .select("filing_year, amount")
    .is("metadata->>superseded_by_amendment", null) // migration 268: skip reports an amendment replaces
    .not("filing_year", "is", null)
    .not("amount", "is", null);

  if (!filings || filings.length === 0) return [];

  const byYear = new Map<number, { total: number; count: number }>();
  for (const f of filings) {
    const year = Number(f.filing_year);
    if (!year) continue;
    if (!byYear.has(year)) byYear.set(year, { total: 0, count: 0 });
    const entry = byYear.get(year)!;
    entry.total += Number(f.amount) || 0;
    entry.count += 1;
  }

  return Array.from(byYear.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, stats]) => ({
      year,
      total: stats.total,
      filings: stats.count,
    }));
}
