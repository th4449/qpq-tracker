// src/lib/ingest/propublica-990.ts
// Enriches think tank entities with IRS Form 990 data from ProPublica
// Nonprofit Explorer API. Cron-compatible version of scripts/ingest/propublica-990.js.
//
// Processes a batch of un-enriched think tanks per run to stay within
// the 60-second Vercel function timeout.
//
// ProPublica Nonprofit Explorer API:
//   https://projects.propublica.org/nonprofits/api/
//   Free, no API key required. Attribution to ProPublica required.

import {
  type SupabaseClient,
  sleep,
  upsertEntity,
  upsertRelationship,
  upsertSource,
} from "./db";

const PP_BASE = "https://projects.propublica.org/nonprofits/api/v2";
const BATCH_SIZE = 10; // think tanks per run (conservative — each needs 2+ API calls)
const MAX_API_CALLS = 40; // budget per run

let apiCalls = 0;

async function ppFetch(path: string): Promise<unknown> {
  const url = `${PP_BASE}${path}`;
  const r = await fetch(url, {
    headers: {
      "User-Agent":
        "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@anticorruptionaction.org)",
    },
  });
  apiCalls++;
  if (!r.ok) {
    if (r.status === 429) {
      await sleep(10000);
      return ppFetch(path); // retry once after 10s
    }
    throw new Error(`ProPublica ${r.status} for ${path}`);
  }
  await sleep(500); // polite pacing
  return r.json();
}

// Fetch organization summary from ProPublica
async function fetchOrg(ein: string) {
  try {
    const data = (await ppFetch(`/organizations/${ein}.json`)) as {
      organization?: Record<string, unknown>;
    };
    return data.organization ?? null;
  } catch {
    return null;
  }
}

// Fetch a specific 990 filing's XML-derived data
async function fetchFiling(ein: string, objectId: string) {
  try {
    const data = (await ppFetch(
      `/organizations/${ein}/${objectId}.json`,
    )) as { filing?: Record<string, unknown> };
    return data.filing ?? null;
  } catch {
    return null;
  }
}

interface OfficerRecord {
  name: string;
  title: string;
  compensation: number;
  hours_per_week: number | null;
}

// Extract top officers from 990 Part VII / Schedule J data
function extractOfficers(
  filing: Record<string, unknown>,
): OfficerRecord[] {
  const officers: OfficerRecord[] = [];
  const compensation = filing.compensation;
  if (Array.isArray(compensation)) {
    for (const comp of compensation) {
      const c = comp as Record<string, unknown>;
      if (!c.personNm && !c.name) continue;
      officers.push({
        name: (c.personNm || c.name || "") as string,
        title: (c.titleTxt || c.title || "") as string,
        compensation:
          (c.totalCompensation as number) ??
          (c.reportableCompFromOrg as number) ??
          (c.compensationAmount as number) ??
          0,
        hours_per_week:
          (c.avgHoursPerWkRt as number) ??
          (c.avgHoursPerWeek as number) ??
          null,
      });
    }
  }
  officers.sort((a, b) => (b.compensation || 0) - (a.compensation || 0));
  return officers.slice(0, 10);
}

// Extract key financials from a 990 filing
function extractFinancials(filing: Record<string, unknown>) {
  return {
    tax_year: (filing.tax_prd_yr ?? filing.taxPeriod) as string | undefined,
    total_revenue: (filing.totrevenue ?? filing.totalRevenue) as
      | number
      | undefined,
    total_expenses: (filing.totfuncexpns ?? filing.totalFunctionalExpenses) as
      | number
      | undefined,
    total_assets: (filing.totassetsend ?? filing.totalAssetsEOY) as
      | number
      | undefined,
    total_liabilities: (filing.totliabend ?? filing.totalLiabilitiesEOY) as
      | number
      | undefined,
    net_assets: (filing.netassetsend ?? filing.netAssetsEOY) as
      | number
      | undefined,
    contributions_and_grants: (filing.totcntrbgfts ??
      filing.totalContributions) as number | undefined,
    program_service_revenue: (filing.srvcsval509 ??
      filing.programServiceRevenue) as number | undefined,
    investment_income: (filing.invstmntinc ?? filing.investmentIncome) as
      | number
      | undefined,
    officer_compensation: (filing.compnsatncurrofcr ??
      filing.officerCompensation) as number | undefined,
  };
}

export async function runProPublica990(sb: SupabaseClient) {
  apiCalls = 0;

  // Fetch think tank entities that have an EIN but haven't been enriched yet
  const { data: entities, error } = await sb
    .from("entities")
    .select("id, name, type, metadata, external_ids")
    .eq("type", "think_tank")
    .or("metadata->pp_filing_enriched.is.null,metadata.is.null")
    .order("name")
    .limit(BATCH_SIZE);

  if (error) throw error;
  if (!entities || entities.length === 0) {
    return {
      enriched: 0,
      officersCreated: 0,
      skipped: 0,
      apiCalls: 0,
      message: "No un-enriched think tanks remaining",
    };
  }

  let enriched = 0;
  let officersCreated = 0;
  let skipped = 0;

  for (const entity of entities) {
    if (apiCalls >= MAX_API_CALLS) break;

    const meta = (entity.metadata ?? {}) as Record<string, unknown>;
    const ein = meta.ein as string | undefined;

    if (!ein) {
      skipped++;
      continue;
    }

    // Skip already enriched (shouldn't happen due to filter, but safety check)
    if (meta.pp_filing_enriched) {
      skipped++;
      continue;
    }

    // 1. Fetch org summary
    const org = (await fetchOrg(ein)) as Record<string, unknown> | null;
    if (!org) {
      skipped++;
      continue;
    }

    // 2. Get the most recent filing with data
    const filings = (org.filings_with_data ?? []) as Array<
      Record<string, unknown>
    >;

    if (filings.length === 0) {
      // Store basic org info even without filing details
      const basicMeta = {
        ...meta,
        pp_org_name: org.name,
        pp_state: org.state,
        pp_city: org.city,
        pp_ntee_code: org.ntee_code,
        pp_total_revenue: org.income_amount,
        pp_total_assets: org.asset_amount,
        pp_filing_enriched: true,
        pp_enriched_date: new Date().toISOString().slice(0, 10),
      };
      await sb
        .from("entities")
        .update({ metadata: basicMeta })
        .eq("id", entity.id);
      enriched++;
      continue;
    }

    const latestRef = filings[0];

    // 3. Fetch full filing details (if budget allows)
    let financials: Record<string, unknown> = {};
    let officers: OfficerRecord[] = [];

    if (apiCalls < MAX_API_CALLS) {
      const filing = await fetchFiling(
        ein,
        String(latestRef.object_id),
      );
      if (filing) {
        const f = filing as Record<string, unknown>;
        financials = extractFinancials(f);
        officers = extractOfficers(f);
      } else {
        // Fallback to summary-level data
        financials = {
          tax_year: latestRef.tax_prd_yr,
          total_revenue: latestRef.totrevenue,
          total_expenses: latestRef.totfuncexpns,
          total_assets: latestRef.totassetsend,
          officer_compensation: latestRef.compnsatncurrofcr,
        };
      }
    }

    // 4. Store enrichment metadata
    const ppFields = Object.fromEntries(
      Object.entries(financials)
        .filter(([, v]) => v != null)
        .map(([k, v]) => [`pp_${k}`, v]),
    );

    const enrichedMeta = {
      ...meta,
      pp_org_name: org.name,
      pp_state: org.state,
      pp_city: org.city,
      pp_ntee_code: org.ntee_code,
      pp_subsection: org.subsection_code,
      pp_ruling_date: org.ruling_date,
      ...ppFields,
      pp_top_officers: officers.slice(0, 5).map((o) => ({
        name: o.name,
        title: o.title,
        compensation: o.compensation,
      })),
      pp_filing_enriched: true,
      pp_enriched_date: new Date().toISOString().slice(0, 10),
    };

    await sb
      .from("entities")
      .update({ metadata: enrichedMeta })
      .eq("id", entity.id);

    // 5. Create person entities and relationships for top officers
    for (const officer of officers) {
      if (!officer.name || officer.name.length < 3) continue;

      const officerKey = `pp_officer_${ein}_${officer.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")}`;
      const comp = officer.compensation
        ? ` ($${Number(officer.compensation).toLocaleString()} total compensation)`
        : "";

      const officerId = await upsertEntity(sb, {
        name: officer.name,
        type: "person",
        description: `${officer.title || "Officer"} at ${entity.name}${comp}`,
        internal_key: officerKey,
        metadata: {
          pp_title: officer.title,
          pp_compensation: officer.compensation,
          pp_hours_per_week: officer.hours_per_week,
          pp_organization_ein: ein,
        },
      });

      await upsertRelationship(sb, {
        source_entity_id: officerId,
        target_entity_id: entity.id,
        relationship_type: "worked_for",
        description: officer.title
          ? `${officer.title}${comp}`
          : `Officer${comp}`,
        source_url: `https://projects.propublica.org/nonprofits/organizations/${ein}`,
      });

      officersCreated++;
    }

    // 6. Source citation
    const taxYear = (financials.tax_year as string) || "recent";
    await upsertSource(sb, {
      title: `IRS Form 990: ${entity.name} (${taxYear})`,
      url: `https://projects.propublica.org/nonprofits/organizations/${ein}`,
      publication: "ProPublica Nonprofit Explorer",
      date: financials.tax_year
        ? `${financials.tax_year}-12-31`
        : null,
      type: "filing",
    });

    enriched++;
  }

  return {
    enriched,
    officersCreated,
    skipped,
    apiCalls,
    batchSize: entities.length,
  };
}
