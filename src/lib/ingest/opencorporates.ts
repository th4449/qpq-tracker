// src/lib/ingest/opencorporates.ts
// Enriches organization entities with OpenCorporates corporate registration
// data. Cron-compatible version of scripts/ingest/opencorporates.js.
//
// Processes a batch of un-enriched organizations per run to stay within
// the 60-second Vercel function timeout and OpenCorporates API limits.

import { type SupabaseClient, sleep } from "./db";

const OC_BASE = "https://api.opencorporates.com/v0.4";
const BATCH_SIZE = 25; // entities per run (conservative for 60s timeout)
const MAX_API_CALLS = 100; // budget per run

let apiCalls = 0;

async function oc(
  token: string,
  path: string,
  params: Record<string, string | number> = {},
) {
  const url = new URL(`${OC_BASE}${path}`);
  url.searchParams.set("api_token", token);
  for (const [k, v] of Object.entries(params)) {
    if (v != null) url.searchParams.set(k, String(v));
  }
  apiCalls++;
  const r = await fetch(url);
  if (r.status === 429) {
    await sleep(10000);
    return oc(token, path, params); // retry once
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`OpenCorporates ${r.status}: ${body.slice(0, 200)}`);
  }
  await sleep(250); // polite pacing
  return r.json();
}

// Search cache for duplicate names within the same run
const searchCache = new Map<string, unknown>();

async function searchCompany(token: string, name: string) {
  const cacheKey = name.toUpperCase().trim();
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

  try {
    const data = await oc(token, "/companies/search", { q: name, per_page: 3, jurisdiction_code: "us" });
    const companies = data?.results?.companies ?? [];
    if (companies.length === 0) {
      // try global
      const globalData = await oc(token, "/companies/search", { q: name, per_page: 3 });
      const globalCompanies = globalData?.results?.companies ?? [];
      const result = globalCompanies[0]?.company ?? null;
      searchCache.set(cacheKey, result);
      return result;
    }
    const exact = companies.find(
      (c: { company?: { name?: string } }) => c.company?.name?.toUpperCase() === name.toUpperCase()
    );
    const result = exact?.company ?? companies[0]?.company ?? null;
    searchCache.set(cacheKey, result);
    return result;
  } catch {
    searchCache.set(cacheKey, null);
    return null;
  }
}

async function getCompanyDetails(token: string, jurisdiction: string, number: string) {
  try {
    const data = await oc(token, `/companies/${jurisdiction}/${number}`);
    return data?.results?.company ?? null;
  } catch {
    return null;
  }
}

export async function runOpenCorporates(
  sb: SupabaseClient,
  ocToken: string,
) {
  apiCalls = 0;
  searchCache.clear();

  // Fetch un-enriched organization entities
  const { data: entities, error } = await sb
    .from("entities")
    .select("id, name, type, metadata")
    .eq("type", "organization")
    .or("metadata->opencorporates_url.is.null,metadata.is.null")
    .order("name")
    .limit(BATCH_SIZE);

  if (error) throw error;
  if (!entities || entities.length === 0) {
    return { enriched: 0, skipped: 0, apiCalls: 0, message: "No un-enriched organizations remaining" };
  }

  let enriched = 0;
  let skipped = 0;

  for (const entity of entities) {
    if (apiCalls >= MAX_API_CALLS) break;

    const existingMeta = (entity.metadata ?? {}) as Record<string, unknown>;
    if (existingMeta.opencorporates_url) { skipped++; continue; }

    const company = await searchCompany(ocToken, entity.name);
    if (!company) { skipped++; continue; }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = company as any;
    const full = await getCompanyDetails(ocToken, c.jurisdiction_code, c.company_number);
    if (!full) { skipped++; continue; }

    const enrichment = {
      ...existingMeta,
      opencorporates_url: full.opencorporates_url,
      oc_company_number: full.company_number,
      oc_jurisdiction: full.jurisdiction_code,
      oc_incorporation_date: full.incorporation_date,
      oc_dissolution_date: full.dissolution_date,
      oc_company_type: full.company_type,
      oc_status: full.current_status,
      oc_registered_address: full.registered_address_in_full,
    };

    const { error: updateErr } = await sb
      .from("entities")
      .update({ metadata: enrichment })
      .eq("id", entity.id);

    if (!updateErr) enriched++;
    else skipped++;
  }

  return { enriched, skipped, apiCalls, batchSize: entities.length };
}
