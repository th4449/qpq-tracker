// src/lib/ingest/usa-spending.ts
// Ingests federal contract and grant data from the USASpending.gov API.
// Cron-compatible version of scripts/ingest/usa-spending.js.
//
// Processes a batch of tracked organizations per run, fetching their
// top federal contracts and grants. The USASpending API is keyless
// (no authentication required). Each run stays within the 60-second
// Vercel function timeout by processing a limited batch.
//
// Data source: https://api.usaspending.gov

import { type SupabaseClient, sleep, upsertEntity } from "./db";

const API_BASE = "https://api.usaspending.gov/api/v2";
const BATCH_SIZE = 15; // organizations per run
const MAX_AWARDS_PER_ORG = 10;

// Award type codes for the USASpending API
// The API requires award_type_codes from only ONE group per request.
const AWARD_TYPE_GROUPS: Record<string, string[]> = {
  contracts: ["A", "B", "C", "D"],
  grants: ["02", "03", "04", "05"],
};

// Common words to skip when fuzzy-matching recipient names
const SKIP_WORDS = new Set([
  "the", "inc", "llc", "corp", "corporation", "company", "companies",
  "group", "technologies", "services", "systems", "industries",
]);

// Fetch awards for one award type group
async function fetchAwardGroup(
  recipientName: string,
  awardTypeCodes: string[],
  fiscalYear?: number,
): Promise<Record<string, unknown>[]> {
  const body = {
    subawards: false,
    limit: MAX_AWARDS_PER_ORG,
    page: 1,
    sort: "Award Amount",
    order: "desc",
    filters: {
      award_type_codes: awardTypeCodes,
      recipient_search_text: [recipientName],
      ...(fiscalYear
        ? {
            time_period: [
              {
                start_date: `${fiscalYear - 1}-10-01`,
                end_date: `${fiscalYear}-09-30`,
              },
            ],
          }
        : {}),
    },
    fields: [
      "Award ID",
      "Recipient Name",
      "Award Amount",
      "Description",
      "Start Date",
      "End Date",
      "Awarding Agency",
      "Awarding Sub Agency",
      "Award Type",
      "Funding Agency",
    ],
  };

  try {
    const res = await fetch(`${API_BASE}/search/spending_by_award/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []) as Record<string, unknown>[];
  } catch {
    return [];
  }
}

// Search for awards by recipient name across contracts and grants
async function searchAwards(
  recipientName: string,
  fiscalYear?: number,
): Promise<Record<string, unknown>[]> {
  let allResults: Record<string, unknown>[] = [];

  for (const [, codes] of Object.entries(AWARD_TYPE_GROUPS)) {
    const results = await fetchAwardGroup(recipientName, codes, fiscalYear);
    allResults = allResults.concat(results);
    if (results.length > 0) await sleep(300);
  }

  // Filter to only results where the recipient name actually contains
  // a distinctive word from our search (API does fuzzy matching)
  const distinctWords = recipientName
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !SKIP_WORDS.has(w));

  allResults = allResults.filter((r) => {
    const rName = (String(r["Recipient Name"] || "")).toLowerCase();
    return distinctWords.some((w) => rName.includes(w));
  });

  // Sort by amount descending
  allResults.sort(
    (a, b) =>
      Math.abs(Number(b["Award Amount"] || 0)) -
      Math.abs(Number(a["Award Amount"] || 0)),
  );

  return allResults.slice(0, MAX_AWARDS_PER_ORG);
}

// Find or create a government agency entity
async function findOrCreateAgency(
  sb: SupabaseClient,
  agencyName: string,
): Promise<string> {
  const { data: existing } = await sb
    .from("entities")
    .select("id")
    .ilike("name", `%${agencyName}%`)
    .eq("type", "government_body")
    .limit(1);

  if (existing && existing.length > 0) return existing[0].id as string;

  return upsertEntity(sb, {
    name: agencyName,
    type: "government_body",
    description: "Federal agency. Data from USASpending.gov.",
    internal_key: `agency_${agencyName.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
    sectors: [],
  });
}

// Insert a single award into government_contracts
async function insertAward(
  sb: SupabaseClient,
  recipientEntityId: string,
  agencyEntityId: string | null,
  award: Record<string, unknown>,
): Promise<boolean> {
  const amount = Math.abs(Number(award["Award Amount"] || 0));
  if (amount <= 0) return false;

  const description = String(award["Description"] || "").slice(0, 500);
  const awardId = award["Award ID"] ? String(award["Award ID"]) : null;
  const sourceUrl = awardId
    ? `https://www.usaspending.gov/award/${encodeURIComponent(awardId)}`
    : "https://www.usaspending.gov";

  const row: Record<string, unknown> = {
    agency_id: agencyEntityId,
    recipient_id: recipientEntityId,
    amount,
    award_date: award["Start Date"] || null,
    end_date: award["End Date"] || null,
    award_id: awardId,
    award_type: award["Award Type"] || null,
    description,
    funding_agency: award["Funding Agency"] || null,
    source_url: sourceUrl,
    metadata: { source: "usaspending" },
  };

  const { error } = await sb.from("government_contracts").insert(row);

  // Duplicates are expected and silently ignored
  if (error && !error.message.includes("duplicate")) {
    return false;
  }

  return !error;
}

// Main entry point for the cron pipeline
export async function runUsaSpending(
  sb: SupabaseClient,
): Promise<{
  orgs_processed: number;
  awards_found: number;
  awards_inserted: number;
}> {
  // Fetch a batch of tracked organizations that haven't been checked recently.
  // Use metadata->>'usaspending_checked_at' to avoid re-checking the same
  // entities every run.
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: orgs } = await sb
    .from("entities")
    .select("id, name, sectors")
    .eq("type", "organization")
    .or(
      `metadata->>usaspending_checked_at.is.null,metadata->>usaspending_checked_at.lt.${cutoff}`,
    )
    .limit(BATCH_SIZE);

  const orgList = orgs || [];
  let totalFound = 0;
  let totalInserted = 0;

  // Agency cache to avoid repeated lookups
  const agencyCache = new Map<string, string>();

  for (const org of orgList) {
    const awards = await searchAwards(org.name);
    totalFound += awards.length;

    for (const award of awards) {
      const agencyName = String(award["Awarding Agency"] || "");
      let agencyId: string | null = null;

      if (agencyName) {
        if (agencyCache.has(agencyName)) {
          agencyId = agencyCache.get(agencyName)!;
        } else {
          agencyId = await findOrCreateAgency(sb, agencyName);
          agencyCache.set(agencyName, agencyId);
        }
      }

      const inserted = await insertAward(sb, org.id, agencyId, award);
      if (inserted) totalInserted++;
    }

    // Mark entity as checked so we don't re-process next run
    await sb
      .from("entities")
      .update({
        metadata: {
          ...(typeof org.sectors === "object" ? {} : {}),
          usaspending_checked_at: new Date().toISOString(),
        },
      })
      .eq("id", org.id);

    await sleep(500); // Polite pacing between organizations
  }

  return {
    orgs_processed: orgList.length,
    awards_found: totalFound,
    awards_inserted: totalInserted,
  };
}
