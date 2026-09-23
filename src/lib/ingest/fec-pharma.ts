// src/lib/ingest/fec-pharma.ts
// Refreshes FEC contribution data for pharmaceutical sector PACs.
// Cron-compatible version of the FEC portion of seed-pharmaceuticals.js.

import {
  type SupabaseClient,
  sleep,
  upsertEntity,
  findEntityIdByKey,
  upsertRelationship,
  classifyEntityByName,
} from "./db";

const FEC_BASE = "https://api.open.fec.gov/v1";

const PHARMA_PACS = [
  { internal_key: "pac_pfizer", committee_id: "C00016683", name: "Pfizer PAC" },
  { internal_key: "pac_jnj", committee_id: "C00110338", name: "Johnson & Johnson PAC" },
  { internal_key: "pac_merck", committee_id: "C00092718", name: "Merck PAC" },
  { internal_key: "pac_abbvie", committee_id: "C00554253", name: "AbbVie PAC" },
  { internal_key: "pac_lilly", committee_id: "C00082867", name: "Eli Lilly PAC" },
  { internal_key: "pac_amgen", committee_id: "C00317040", name: "Amgen PAC" },
  { internal_key: "pac_phrma", committee_id: "C00300376", name: "PhRMA PAC" },
  { internal_key: "pac_bms", committee_id: "C00103697", name: "Bristol-Myers Squibb PAC" },
  { internal_key: "pac_astrazeneca", committee_id: "C00367789", name: "AstraZeneca PAC" },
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

export async function runFecPharma(
  sb: SupabaseClient,
  fecKey: string,
) {
  const cycles = [2024, 2026];
  let totalCreated = 0;

  for (const pac of PHARMA_PACS) {
    const pacId = await findEntityIdByKey(sb, pac.internal_key);
    if (!pacId) continue;

    const allDisbursements: Array<Record<string, unknown>> = [];
    for (const cycle of cycles) {
      for (let page = 1; page <= 3; page++) {
        const data = await fec(fecKey, "/schedules/schedule_b/", {
          committee_id: pac.committee_id,
          two_year_transaction_period: cycle,
          // Only political giving. Without this filter every vendor payment on
          // Schedule B (merch, subscriptions, bank fees) became a donated_to edge.
          disbursement_purpose_category: "CONTRIBUTIONS",
          per_page: 100,
          page,
          sort: "-disbursement_amount",
        });
        const results = (data.results || []) as Array<Record<string, unknown>>;
        allDisbursements.push(...results);
        if (results.length < 100) break;
      }
    }

    const byRecipient = new Map<string, {
      recipient_name: string;
      recipient_committee_id: string;
      total: number;
      count: number;
    }>();

    for (const d of allDisbursements) {
      if (!d.recipient_name) continue;
      const k = (d.recipient_committee_id || d.recipient_name) as string;
      const cur = byRecipient.get(k) || {
        recipient_name: d.recipient_name as string,
        recipient_committee_id: (d.recipient_committee_id || "") as string,
        total: 0,
        count: 0,
      };
      cur.total += Number(d.disbursement_amount || 0);
      cur.count += 1;
      byRecipient.set(k, cur);
    }

    for (const agg of Array.from(byRecipient.values())) {
      if (agg.total < 1000) continue;

      const candidateKey = agg.recipient_committee_id
        ? `fec_candidate_cmte:${agg.recipient_committee_id}`
        : `fec_candidate:${agg.recipient_name.toUpperCase().replace(/\s+/g, "_")}`;

      const candidateId = await upsertEntity(sb, {
        name: agg.recipient_name,
        type: classifyEntityByName(agg.recipient_name, "person"),
        internal_key: candidateKey,
        metadata: { fec_committee_id: agg.recipient_committee_id },
        sectors: ["pharmaceuticals"],
      });

      const amt = agg.total.toLocaleString("en-US", { style: "currency", currency: "USD" });

      await upsertRelationship(sb, {
        source_entity_id: pacId,
        target_entity_id: candidateId,
        relationship_type: "donated_to",
        description: `${amt} across ${agg.count} contributions`,
        source_url: `https://www.fec.gov/data/disbursements/?committee_id=${pac.committee_id}`,
      });
      totalCreated++;
    }
  }

  return { candidateLinks: totalCreated, pacs: PHARMA_PACS.length };
}
