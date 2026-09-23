// src/lib/ingest/fec-utilities.ts
// Refreshes FEC contribution data for utilities sector PACs.
// Cron-compatible version of the FEC portion of seed-utilities.js.

import {
  type SupabaseClient,
  sleep,
  upsertEntity,
  findEntityIdByKey,
  upsertRelationship,
  classifyEntityByName,
} from "./db";

const FEC_BASE = "https://api.open.fec.gov/v1";

const UTILITIES_PACS = [
  { internal_key: "pac_duke", committee_id: "C00365536", name: "Duke Energy PAC" },
  { internal_key: "pac_southern", committee_id: "C00109546", name: "Southern Company PAC" },
  { internal_key: "pac_nextera", committee_id: "C00350793", name: "NextEra Energy PAC" },
  { internal_key: "pac_dominion", committee_id: "C00063875", name: "Dominion Energy PAC" },
  { internal_key: "pac_exelon", committee_id: "C00224642", name: "Exelon Corporation PAC" },
  { internal_key: "pac_aep", committee_id: "C00110056", name: "AEP PAC" },
  { internal_key: "pac_edison_intl", committee_id: "C00146464", name: "Edison International PAC" },
  { internal_key: "pac_eei", committee_id: "C00042283", name: "EEI PAC" },
  { internal_key: "pac_nreca", committee_id: "C00040253", name: "NRECA-ACRE" },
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

export async function runFecUtilities(
  sb: SupabaseClient,
  fecKey: string,
) {
  const cycles = [2024, 2026];
  let totalCreated = 0;

  for (const pac of UTILITIES_PACS) {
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
        sectors: ["utilities"],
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

  return { candidateLinks: totalCreated, pacs: UTILITIES_PACS.length };
}
