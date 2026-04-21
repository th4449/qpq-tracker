// src/lib/ingest/opensanctions.ts
// Screens entities against the OpenSanctions API for sanctions, PEP status,
// and enforcement records. Cron-compatible version with batching and
// exponential backoff.

import { type SupabaseClient, sleep } from "./db";

const OS_BASE = "https://api.opensanctions.org";
const BATCH_SIZE = 50; // entities per run
const MAX_API_CALLS = 80; // budget per run (conservative for trial key)

let apiCalls = 0;
let consecutiveRateLimits = 0;

const matchCache = new Map<string, unknown[] | null>();

async function osMatch(
  apiKey: string,
  entityName: string,
  entityType: string,
) {
  const cacheKey = `${entityType}:${entityName.toUpperCase().trim()}`;
  if (matchCache.has(cacheKey)) return matchCache.get(cacheKey) ?? [];

  const schema = entityType === "person" ? "Person" : "Company";
  const body = {
    queries: {
      q: { schema, properties: { name: [entityName] } },
    },
  };

  apiCalls++;
  if (apiCalls > MAX_API_CALLS) { matchCache.set(cacheKey, null); return []; }

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(`${OS_BASE}/match/default`, {
        method: "POST",
        headers: {
          "Authorization": `ApiKey ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      if (r.status === 429) {
        consecutiveRateLimits++;
        const wait = Math.min(5000 * Math.pow(2, consecutiveRateLimits - 1), 30000);
        await sleep(wait);
        continue;
      }

      if (!r.ok) throw new Error(`OpenSanctions ${r.status}`);

      consecutiveRateLimits = 0;
      await sleep(500);
      const data = await r.json();
      const results = data?.responses?.q?.results ?? [];
      matchCache.set(cacheKey, results);
      return results;
    } catch {
      if (attempt === 3) { matchCache.set(cacheKey, null); return []; }
      await sleep(2000 * attempt);
    }
  }
  return [];
}

function classifyDatasets(datasets: string[]) {
  const categories = new Set<string>();
  for (const ds of datasets) {
    if (/sanction|ofac|sdn|eu_fsf|un_sc/i.test(ds)) categories.add("sanctioned");
    if (/pep|politically.exposed/i.test(ds)) categories.add("pep");
    if (/crime|enforcement|debarment|interpol/i.test(ds)) categories.add("enforcement");
  }
  return Array.from(categories);
}

export async function runOpenSanctions(
  sb: SupabaseClient,
  osKey: string,
) {
  apiCalls = 0;
  consecutiveRateLimits = 0;
  matchCache.clear();

  // Fetch un-screened entities
  const { data: entities, error } = await sb
    .from("entities")
    .select("id, name, type, metadata, sectors")
    .or("metadata->os_screened.is.null,metadata.is.null")
    .order("name")
    .limit(BATCH_SIZE);

  if (error) throw error;
  if (!entities || entities.length === 0) {
    return { matched: 0, screened: 0, apiCalls: 0, message: "No un-screened entities remaining" };
  }

  let matched = 0;
  let screened = 0;

  for (const entity of entities) {
    if (apiCalls >= MAX_API_CALLS) break;

    const existingMeta = (entity.metadata ?? {}) as Record<string, unknown>;
    if (existingMeta.os_screened) continue;

    const osType = entity.type === "person" ? "person" : "organization";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const matches = await osMatch(osKey, entity.name, osType) as any[];

    const baseMeta = {
      ...existingMeta,
      os_screened: true,
      os_screened_date: new Date().toISOString().slice(0, 10),
    };

    if (matches.length === 0) {
      await sb.from("entities").update({ metadata: baseMeta }).eq("id", entity.id);
      screened++;
      continue;
    }

    // Best match above 0.7 threshold
    const best = matches.reduce(
      (a, b) => ((b.score ?? 0) > (a.score ?? 0) ? b : a),
      matches[0],
    );

    if ((best.score ?? 0) < 0.7) {
      await sb.from("entities").update({
        metadata: { ...baseMeta, os_low_confidence_match: best.caption, os_low_confidence_score: best.score },
      }).eq("id", entity.id);
      screened++;
      continue;
    }

    // High-confidence match
    const categories = classifyDatasets(best.datasets ?? []);
    const enrichedMeta = {
      ...baseMeta,
      os_id: best.id,
      os_score: best.score,
      os_datasets: best.datasets ?? [],
      os_caption: best.caption,
    };

    const existingSectors = (entity.sectors ?? []) as string[];
    const newSectors = Array.from(new Set([...existingSectors, ...categories]));

    await sb.from("entities").update({ metadata: enrichedMeta, sectors: newSectors }).eq("id", entity.id);
    matched++;
    screened++;
  }

  return { matched, screened, apiCalls, batchSize: entities.length };
}
