// src/lib/ingest/fec-israel-lobby.ts
// Refreshes FEC independent expenditure data for Israel lobby super PACs.
// Cron-compatible version of the FEC portion of seed-israel-lobby.js.

import {
  type SupabaseClient,
  sleep,
  upsertEntity,
  findEntityIdByKey,
  upsertRelationship,
  classifyEntityByName,
} from "./db";

const FEC_BASE = "https://api.open.fec.gov/v1";

const ISRAEL_SUPER_PACS = [
  { internal_key: "pac_udp", committee_id: "C00798231", name: "United Democracy Project" },
  { internal_key: "pac_dmfi", committee_id: "C00744946", name: "DMFI PAC" },
];

async function fec(
  apiKey: string,
  path: string,
  params: Record<string, string | number | string[]> = {},
) {
  const url = new URL(`${FEC_BASE}${path}`);
  url.searchParams.set("api_key", apiKey);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
    else if (v != null) url.searchParams.set(k, String(v));
  }
  const r = await fetch(url);
  if (!r.ok) {
    if (r.status === 429) {
      await sleep(60_000);
      return fec(apiKey, path, params);
    }
    throw new Error(`FEC ${r.status} for ${path}`);
  }
  await sleep(500);
  return r.json();
}

export async function runFecIsraelLobby(
  sb: SupabaseClient,
  fecKey: string,
) {
  const cycles = [2024, 2026];
  let totalCreated = 0;

  for (const pac of ISRAEL_SUPER_PACS) {
    const pacId = await findEntityIdByKey(sb, pac.internal_key);
    if (!pacId) continue;

    // Fetch independent expenditures
    const allExpenditures = [];
    for (const cycle of cycles) {
      for (let page = 1; page <= 5; page++) {
        const data = await fec(fecKey, "/schedules/schedule_e/", {
          committee_id: pac.committee_id,
          cycle,
          per_page: 100,
          page,
          sort: "-expenditure_amount",
        });
        const results = data.results || [];
        allExpenditures.push(...results);
        if (results.length < 100) break;
      }
    }

    // Aggregate by candidate
    const byCandidate = new Map<string, {
      candidate_id: string;
      candidate_name: string;
      candidate_office: string;
      support_oppose: string;
      total: number;
      count: number;
    }>();

    for (const ie of allExpenditures) {
      if (!ie.candidate_name) continue;
      const k = `${ie.candidate_id || ie.candidate_name}|${ie.support_oppose_indicator}`;
      const cur = byCandidate.get(k) || {
        candidate_id: ie.candidate_id,
        candidate_name: ie.candidate_name,
        candidate_office: ie.candidate_office,
        support_oppose: ie.support_oppose_indicator,
        total: 0,
        count: 0,
      };
      cur.total += Number(ie.expenditure_amount || 0);
      cur.count += 1;
      byCandidate.set(k, cur);
    }

    for (const agg of Array.from(byCandidate.values())) {
      const candidateKey = agg.candidate_id
        ? `fec_candidate:${agg.candidate_id}`
        : `fec_candidate:${agg.candidate_name.toUpperCase().replace(/\s+/g, "_")}`;

      const candidateId = await upsertEntity(sb, {
        name: agg.candidate_name,
        type: classifyEntityByName(agg.candidate_name, "person"),
        internal_key: candidateKey,
        metadata: { fec_candidate_id: agg.candidate_id, office: agg.candidate_office },
      });

      const relType = agg.support_oppose === "S" ? "advocated_for" : "opposed";
      const amt = agg.total.toLocaleString("en-US", { style: "currency", currency: "USD" });

      await upsertRelationship(sb, {
        source_entity_id: pacId,
        target_entity_id: candidateId,
        relationship_type: relType,
        description: `${amt} in independent expenditures across ${agg.count} filings`,
        source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${pac.committee_id}`,
      });
      totalCreated++;
    }
  }

  return { candidateLinks: totalCreated, pacs: ISRAEL_SUPER_PACS.length };
}
