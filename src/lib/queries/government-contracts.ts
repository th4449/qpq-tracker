// src/lib/queries/government-contracts.ts
//
// Server-side queries for fetching government contract data linked to
// entities. Used on entity profile pages to show the connection between
// a politician's stock holdings or donation sources and the government
// contracts those companies received.

import { createServiceClient } from "@/lib/supabase/server";

// A single contract row summarized for display
export interface ContractSummary {
  id: string;
  amount: number;
  award_date: string | null;
  award_type: string | null;
  description: string | null;
  agency_name: string | null;
  agency_id: string | null;
  source_url: string | null;
}

// A company with its government contracts summarized
export interface CompanyContractBundle {
  company_id: string;
  company_name: string;
  connection_type: "stock_holding" | "donation" | "employment" | "contract_recipient";
  connection_detail: string | null;
  total_contract_value: number;
  contract_count: number;
  contracts: ContractSummary[];
  agencies: { name: string; total: number }[];
}

// Get government contracts directly received by this entity (for company profiles)
export async function getDirectContracts(entityId: string): Promise<ContractSummary[]> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from("government_contracts")
    .select("id, amount, award_date, award_type, description, agency_id, source_url")
    .eq("recipient_id", entityId)
    .order("amount", { ascending: false })
    .limit(50);

  if (error || !data) return [];

  // Look up agency names
  const agencyIdSet = new Set<string>();
  for (const c of data) { if (c.agency_id) agencyIdSet.add(c.agency_id); }
  const agencyIds = Array.from(agencyIdSet);
  const agencyNames = new Map<string, string>();

  if (agencyIds.length > 0) {
    const { data: agencies } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", agencyIds);
    for (const a of agencies || []) agencyNames.set(a.id, a.name);
  }

  return data.map((c) => ({
    id: c.id,
    amount: Number(c.amount) || 0,
    award_date: c.award_date,
    award_type: c.award_type,
    description: c.description,
    agency_name: c.agency_id ? (agencyNames.get(c.agency_id) || null) : null,
    agency_id: c.agency_id,
    source_url: c.source_url,
  }));
}

// Get government contracts for companies connected to a politician via
// stock holdings, donations from related entities, or employment.
// Returns a list of CompanyContractBundle objects.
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

  // 3. Donations received from company-related PACs/orgs
  // Find entities that donated to this politician, then check if those
  // donors are instruments_of or affiliated_with a company that has contracts.
  const { data: donations } = await supabase
    .from("donations")
    .select("donor_id, amount")
    .eq("recipient_id", entityId)
    .order("amount", { ascending: false })
    .limit(50);

  const donorIdSet = new Set<string>();
  for (const d of donations || []) { if (d.donor_id) donorIdSet.add(d.donor_id); }
  const donorIds = Array.from(donorIdSet);

  if (donorIds.length > 0) {
    // Find which donors are instruments of or affiliated with companies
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
          `Received donations from affiliated PAC/entity`,
        );
        if (bundle) bundles.push(bundle);
      }
    }
  }

  // Sort bundles by total contract value descending
  bundles.sort((a, b) => b.total_contract_value - a.total_contract_value);

  return bundles;
}

// Build a contract bundle for a single company
async function buildContractBundle(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  companyEntityId: string,
  connectionType: CompanyContractBundle["connection_type"],
  connectionDetail: string | null,
): Promise<CompanyContractBundle | null> {
  // Fetch the company name
  const { data: company } = await supabase
    .from("entities")
    .select("id, name")
    .eq("id", companyEntityId)
    .maybeSingle();

  if (!company) return null;

  // Fetch contracts for this company
  const { data: contracts } = await supabase
    .from("government_contracts")
    .select("id, amount, award_date, award_type, description, agency_id, source_url")
    .eq("recipient_id", companyEntityId)
    .order("amount", { ascending: false })
    .limit(20);

  const contractRows = contracts || [];

  // Look up agency names
  const agencyIdSet2 = new Set<string>();
  for (const c of contractRows) { if ((c as { agency_id: string | null }).agency_id) agencyIdSet2.add((c as { agency_id: string | null }).agency_id as string); }
  const agencyIds = Array.from(agencyIdSet2);
  const agencyNames = new Map<string, string>();

  if (agencyIds.length > 0) {
    const { data: agencies } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", agencyIds);
    for (const a of agencies || []) agencyNames.set(a.id, a.name);
  }

  const summaries: ContractSummary[] = contractRows.map((c: {
    id: string;
    amount: number | string;
    award_date: string | null;
    award_type: string | null;
    description: string | null;
    agency_id: string | null;
    source_url: string | null;
  }) => ({
    id: c.id,
    amount: Number(c.amount) || 0,
    award_date: c.award_date,
    award_type: c.award_type,
    description: c.description,
    agency_name: c.agency_id ? (agencyNames.get(c.agency_id) || null) : null,
    agency_id: c.agency_id,
    source_url: c.source_url,
  }));

  const totalValue = summaries.reduce((s, c) => s + c.amount, 0);

  // Aggregate by agency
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
    contract_count: summaries.length,
    contracts: summaries.slice(0, 10), // Top 10 for the hover card
    agencies,
  };
}
