// src/lib/queries/government-contracts.ts
//
// Server-side queries for government contract data linked to entities.
//
// Two generations of data live side by side:
//
//   government_contract_years / government_contract_actions (migration 149)
//     Per-fiscal-year obligation totals straight from USASpending, plus the
//     largest individual contract actions of each year with their dates,
//     award ids and the generated award id the site uses to pull the full
//     record from the USASpending API on demand. Populated by
//     scripts/ingest/usa-spending-actions.js for the fiscal years the
//     tracker holds FEC data for.
//
//   government_contracts (migration 013)
//     The older award-level pull: one row per base award carrying its
//     lifetime obligation total. Kept as a labeled fallback for companies
//     the new ingest has not covered.
//
// Company profiles get the year/action view. Politician profiles get a
// bundle per connected company (stock holding, employer, donor PAC's
// sponsor) summarising that company's obligations over the window.

import { createServiceClient } from "@/lib/supabase/server";

// A single legacy award row summarized for display
export interface ContractSummary {
  id: string;
  amount: number;
  award_date: string | null;
  award_type: string | null;
  description: string | null;
  agency_name: string | null;
  agency_id: string | null;
  source_url: string | null;
  award_id?: string | null;
  generated_internal_id?: string | null;
}

export interface ContractYear {
  fiscal_year: number;
  total_obligations: number;
  contract_obligations: number;
  grant_obligations: number;
  other_obligations: number;
  listed_action_count: number;
  listed_action_total: number;
  min_action_amount: number | null;
  top_agencies: { name: string; code: string | null; amount: number }[];
  source_url: string | null;
  usaspending_recipient_name: string | null;
  usaspending_recipient_id: string | null;
}

export interface ContractAction {
  id: string;
  fiscal_year: number;
  action_date: string;
  amount: number;
  award_id: string;
  generated_internal_id: string | null;
  modification_number: string | null;
  award_type: string | null;
  award_category: string;
  description: string | null;
  awarding_agency: string | null;
  awarding_sub_agency: string | null;
  agency_id: string | null;
  naics_description: string | null;
  psc_description: string | null;
  place_of_performance_state: string | null;
  source_url: string | null;
}

export interface CompanyContractProfile {
  years: ContractYear[];
  actionsByYear: Record<number, ContractAction[]>;
  legacyAwards: ContractSummary[];
  window: { start: number; end: number } | null;
  recipientName: string | null;
  recipientUrl: string | null;
}

// A company with its government contracts summarized (politician profiles)
export interface CompanyContractBundle {
  company_id: string;
  company_name: string;
  connection_type: "stock_holding" | "donation" | "employment" | "contract_recipient";
  connection_detail: string | null;
  total_contract_value: number;
  // Human label for what total_contract_value measures.
  total_label: string;
  contract_count: number;
  contracts: ContractSummary[];
  agencies: { name: string; total: number }[];
  window: { start: number; end: number } | null;
}

const ACTION_COLUMNS =
  "id, fiscal_year, action_date, amount, award_id, generated_internal_id, modification_number, award_type, award_category, description, awarding_agency, awarding_sub_agency, agency_id, naics_description, psc_description, place_of_performance_state, source_url";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any;

function toYear(r: Record<string, unknown>): ContractYear {
  return {
    fiscal_year: Number(r.fiscal_year),
    total_obligations: Number(r.total_obligations) || 0,
    contract_obligations: Number(r.contract_obligations) || 0,
    grant_obligations: Number(r.grant_obligations) || 0,
    other_obligations: Number(r.other_obligations) || 0,
    listed_action_count: Number(r.listed_action_count) || 0,
    listed_action_total: Number(r.listed_action_total) || 0,
    min_action_amount: r.min_action_amount == null ? null : Number(r.min_action_amount),
    top_agencies: Array.isArray(r.top_agencies)
      ? (r.top_agencies as ContractYear["top_agencies"]).map((a) => ({
          name: String(a.name),
          code: a.code ?? null,
          amount: Number(a.amount) || 0,
        }))
      : [],
    source_url: (r.source_url as string | null) ?? null,
    usaspending_recipient_name: (r.usaspending_recipient_name as string | null) ?? null,
    usaspending_recipient_id: (r.usaspending_recipient_id as string | null) ?? null,
  };
}

function toAction(r: Record<string, unknown>): ContractAction {
  return {
    id: String(r.id),
    fiscal_year: Number(r.fiscal_year),
    action_date: String(r.action_date),
    amount: Number(r.amount) || 0,
    award_id: String(r.award_id),
    generated_internal_id: (r.generated_internal_id as string | null) ?? null,
    modification_number: (r.modification_number as string | null) ?? null,
    award_type: (r.award_type as string | null) ?? null,
    award_category: String(r.award_category ?? "contract"),
    description: (r.description as string | null) ?? null,
    awarding_agency: (r.awarding_agency as string | null) ?? null,
    awarding_sub_agency: (r.awarding_sub_agency as string | null) ?? null,
    agency_id: (r.agency_id as string | null) ?? null,
    naics_description: (r.naics_description as string | null) ?? null,
    psc_description: (r.psc_description as string | null) ?? null,
    place_of_performance_state: (r.place_of_performance_state as string | null) ?? null,
    source_url: (r.source_url as string | null) ?? null,
  };
}

async function fetchYears(supabase: AnyClient, entityId: string): Promise<ContractYear[]> {
  const { data, error } = await supabase
    .from("government_contract_years")
    .select("*")
    .eq("recipient_id", entityId)
    .order("fiscal_year", { ascending: false });
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map(toYear);
}

// The largest actions of one fiscal year.
async function fetchActionsForYear(
  supabase: AnyClient,
  entityId: string,
  fiscalYear: number,
  limit: number,
): Promise<ContractAction[]> {
  const { data, error } = await supabase
    .from("government_contract_actions")
    .select(ACTION_COLUMNS)
    .eq("recipient_id", entityId)
    .eq("fiscal_year", fiscalYear)
    .order("amount", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map(toAction);
}

// Legacy award-level rows (lifetime obligation totals).
export async function getDirectContracts(entityId: string): Promise<ContractSummary[]> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from("government_contracts")
    .select("id, amount, award_date, award_type, description, agency_id, source_url, award_id, generated_internal_id")
    .eq("recipient_id", entityId)
    .order("amount", { ascending: false })
    .limit(50);

  if (error || !data) return [];

  const agencyIdSet = new Set<string>();
  for (const c of data) { if (c.agency_id) agencyIdSet.add(c.agency_id); }
  const agencyNames = await fetchEntityNames(supabase, Array.from(agencyIdSet));

  return data.map((c) => ({
    id: c.id,
    amount: Number(c.amount) || 0,
    award_date: c.award_date,
    award_type: c.award_type,
    description: c.description,
    agency_name: c.agency_id ? (agencyNames.get(c.agency_id) || null) : null,
    agency_id: c.agency_id,
    source_url: c.source_url,
    award_id: c.award_id ?? null,
    generated_internal_id: c.generated_internal_id ?? null,
  }));
}

// Everything a company profile needs: year totals, the largest actions of
// each year, and the legacy award rows as a fallback.
export async function getCompanyContractProfile(
  entityId: string,
  actionsPerYear = 25,
): Promise<CompanyContractProfile> {
  const supabase = createServiceClient();
  const [years, legacyAwards] = await Promise.all([
    fetchYears(supabase, entityId),
    getDirectContracts(entityId),
  ]);

  const actionLists = await Promise.all(
    years.map((y) => fetchActionsForYear(supabase, entityId, y.fiscal_year, actionsPerYear)),
  );
  const actionsByYear: Record<number, ContractAction[]> = {};
  years.forEach((y, i) => { actionsByYear[y.fiscal_year] = actionLists[i]; });

  const fys = years.map((y) => y.fiscal_year);
  const first = years[0];
  return {
    years,
    actionsByYear,
    legacyAwards,
    window: fys.length ? { start: Math.min(...fys), end: Math.max(...fys) } : null,
    recipientName: first?.usaspending_recipient_name ?? null,
    recipientUrl: first?.usaspending_recipient_id
      ? `https://www.usaspending.gov/recipient/${encodeURIComponent(first.usaspending_recipient_id)}/latest`
      : null,
  };
}

async function fetchEntityNames(supabase: AnyClient, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 50) {
    const { data } = await supabase.from("entities").select("id, name").in("id", ids.slice(i, i + 50));
    for (const a of data || []) names.set(a.id, a.name);
  }
  return names;
}

// Get government contracts for companies connected to a politician via
// stock holdings, donations from related entities, or employment.
export async function getConnectedCompanyContracts(
  entityId: string,
): Promise<CompanyContractBundle[]> {
  const supabase = createServiceClient();
  const bundles: CompanyContractBundle[] = [];
  const seenCompanyIds = new Set<string>();

  // 1. Stock holdings — politician owns stock in company
  const { data: holdings } = await supabase
    .from("stock_holdings")
    .select("company_entity_id, ticker, asset_name, estimated_value_low, estimated_value_high, net_position")
    .eq("member_entity_id", entityId)
    .neq("net_position", "closed");

  for (const h of holdings || []) {
    if (!h.company_entity_id || seenCompanyIds.has(h.company_entity_id)) continue;
    seenCompanyIds.add(h.company_entity_id);

    const valRange = h.estimated_value_low && h.estimated_value_high
      ? `$${Number(h.estimated_value_low).toLocaleString()} - $${Number(h.estimated_value_high).toLocaleString()}`
      : null;

    const bundle = await buildContractBundle(
      supabase,
      h.company_entity_id,
      "stock_holding",
      `Holds ${h.ticker || h.asset_name} stock${valRange ? ` (${valRange})` : ""}`,
    );
    if (bundle) bundles.push(bundle);
  }

  // 2. Relationships — owns_stock_in, invested_in, employed_by, worked_for
  const { data: rels } = await supabase
    .from("relationships")
    .select("target_entity_id, relationship_type, description")
    .eq("source_entity_id", entityId)
    .in("relationship_type", ["owns_stock_in", "invested_in", "employed_by", "worked_for"]);

  for (const r of rels || []) {
    if (!r.target_entity_id || seenCompanyIds.has(r.target_entity_id)) continue;
    seenCompanyIds.add(r.target_entity_id);

    const connType = r.relationship_type === "employed_by" || r.relationship_type === "worked_for"
      ? "employment" as const
      : "stock_holding" as const;

    const bundle = await buildContractBundle(
      supabase,
      r.target_entity_id,
      connType,
      r.description || r.relationship_type.replace(/_/g, " "),
    );
    if (bundle) bundles.push(bundle);
  }

  // 3. Donations received from company-related PACs: walk donor PAC ->
  // instrument_of / affiliated_with / subsidiary_of -> company.
  // Direct contributions only: an independent expenditure "to" this entity
  // was spent for or against them by the PAC, not given (Fairshake's
  // $10.1M against Katie Porter would otherwise read as a donation). Flagged
  // rows are excluded as everywhere else.
  const { data: donations } = await supabase
    .from("donations")
    .select("donor_id, amount")
    .eq("recipient_id", entityId)
    .or("type.is.null,type.not.in.(independent_expenditure,electioneering_communication)")
    .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
    .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
    .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
    .or("metadata->>unverified_recipient_match.is.null,metadata->>unverified_recipient_match.neq.true")
    .order("amount", { ascending: false })
    .limit(50);

  const donorIdSet = new Set<string>();
  for (const d of donations || []) { if (d.donor_id) donorIdSet.add(d.donor_id); }
  const donorIds = Array.from(donorIdSet);

  for (let i = 0; i < donorIds.length; i += 50) {
    const chunk = donorIds.slice(i, i + 50);
    const { data: donorRels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_entity_id, relationship_type")
      .in("source_entity_id", chunk)
      .in("relationship_type", ["instrument_of", "affiliated_with", "subsidiary_of"]);

    for (const dr of donorRels || []) {
      if (!dr.target_entity_id || seenCompanyIds.has(dr.target_entity_id)) continue;
      seenCompanyIds.add(dr.target_entity_id);

      const bundle = await buildContractBundle(
        supabase,
        dr.target_entity_id,
        "donation",
        "Received direct contributions from a PAC affiliated with this company",
      );
      if (bundle) bundles.push(bundle);
    }
  }

  // Only companies that actually have federal awards are informative here.
  return bundles
    .filter((b) => b.contract_count > 0)
    .sort((a, b) => b.total_contract_value - a.total_contract_value);
}

// Build a contract bundle for a single company. Prefers the per-year data;
// falls back to the legacy award rows.
async function buildContractBundle(
  supabase: AnyClient,
  companyEntityId: string,
  connectionType: CompanyContractBundle["connection_type"],
  connectionDetail: string | null,
): Promise<CompanyContractBundle | null> {
  const { data: company } = await supabase
    .from("entities")
    .select("id, name")
    .eq("id", companyEntityId)
    .maybeSingle();
  if (!company) return null;

  const years = await fetchYears(supabase, companyEntityId);

  if (years.length > 0) {
    const fys = years.map((y) => y.fiscal_year);
    const window = { start: Math.min(...fys), end: Math.max(...fys) };
    const total = years.reduce((s, y) => s + y.total_obligations, 0);
    const listed = years.reduce((s, y) => s + y.listed_action_count, 0);

    // Top actions across the window for the hover card.
    const { data: top } = await supabase
      .from("government_contract_actions")
      .select(ACTION_COLUMNS)
      .eq("recipient_id", companyEntityId)
      .order("amount", { ascending: false })
      .limit(10);
    const contracts: ContractSummary[] = ((top || []) as Record<string, unknown>[]).map(toAction).map((a) => ({
      id: a.id,
      amount: a.amount,
      award_date: a.action_date,
      award_type: a.award_type,
      description: a.description,
      agency_name: a.awarding_agency,
      agency_id: a.agency_id,
      source_url: a.source_url,
      award_id: a.award_id,
      generated_internal_id: a.generated_internal_id,
    }));

    const agencyTotals = new Map<string, number>();
    for (const y of years) {
      for (const a of y.top_agencies) agencyTotals.set(a.name, (agencyTotals.get(a.name) || 0) + a.amount);
    }
    const agencies = Array.from(agencyTotals.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);

    return {
      company_id: companyEntityId,
      company_name: company.name,
      connection_type: connectionType,
      connection_detail: connectionDetail,
      total_contract_value: total,
      total_label: `federal obligations FY${window.start}–FY${window.end}`,
      contract_count: listed,
      contracts,
      agencies,
      window,
    };
  }

  // Legacy fallback: award-level rows with lifetime totals.
  const { data: contractRows } = await supabase
    .from("government_contracts")
    .select("id, amount, award_date, award_type, description, agency_id, source_url, award_id, generated_internal_id")
    .eq("recipient_id", companyEntityId)
    .order("amount", { ascending: false })
    .limit(20);
  const rows = (contractRows || []) as Record<string, unknown>[];
  const agencyIds = Array.from(new Set(rows.map((c) => c.agency_id as string | null).filter(Boolean))) as string[];
  const agencyNames = await fetchEntityNames(supabase, agencyIds);

  const summaries: ContractSummary[] = rows.map((c) => ({
    id: String(c.id),
    amount: Number(c.amount) || 0,
    award_date: (c.award_date as string | null) ?? null,
    award_type: (c.award_type as string | null) ?? null,
    description: (c.description as string | null) ?? null,
    agency_name: c.agency_id ? (agencyNames.get(c.agency_id as string) || null) : null,
    agency_id: (c.agency_id as string | null) ?? null,
    source_url: (c.source_url as string | null) ?? null,
    award_id: (c.award_id as string | null) ?? null,
    generated_internal_id: (c.generated_internal_id as string | null) ?? null,
  }));

  const totalValue = summaries.reduce((s, c) => s + c.amount, 0);
  const agencyTotals = new Map<string, number>();
  for (const c of summaries) {
    const name = c.agency_name || "Unknown Agency";
    agencyTotals.set(name, (agencyTotals.get(name) || 0) + c.amount);
  }
  const agencies = Array.from(agencyTotals.entries())
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);

  return {
    company_id: companyEntityId,
    company_name: company.name,
    connection_type: connectionType,
    connection_detail: connectionDetail,
    total_contract_value: totalValue,
    total_label: "tracked awards, lifetime obligation totals",
    contract_count: summaries.length,
    contracts: summaries.slice(0, 10),
    agencies,
    window: null,
  };
}
