// src/lib/ingest/fec-crypto-pacs.ts
// Pulls top contributions and independent expenditures for the three
// crypto-aligned super PACs from the openFEC API. Ported from
// scripts/ingest/fec-crypto-pacs.js for use in Vercel cron routes.

import {
  type SupabaseClient,
  sleep,
  upsertEntity,
  findEntityIdByKey,
  upsertSource,
  upsertRelationship,
  classifyEntityByName,
  classifyContributor,
  contributorKey,
  contributorDisplayName,
  isConduitAggregateLine,
  conduitCommitteeId,
  conduitFallsBackToCommittee,
  donationAlreadyStored,
  fecLineId,
  isMemoLine,
  lineDetailsFor,
} from "./db";

const FEC_BASE = "https://api.open.fec.gov/v1";

const TARGET_PACS = [
  { name: "FAIRSHAKE", internal_key: "pac_fairshake" },
  { name: "DEFEND AMERICAN JOBS", internal_key: "pac_defend_american_jobs" },
  { name: "PROTECT PROGRESS", internal_key: "pac_protect_progress" },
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
    const body = await r.text().catch(() => "");
    throw new Error(`FEC ${r.status} for ${path}: ${body.slice(0, 200)}`);
  }
  await sleep(800);
  return r.json();
}

async function findCommitteeId(apiKey: string, name: string) {
  const data = await fec(apiKey, "/committees/", { q: name, sort: "-receipts" });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const match = (data.results || []).find((c: any) =>
    (c.name || "").toUpperCase().startsWith(name.toUpperCase()),
  );
  return match?.committee_id ?? null;
}

async function topContributors(
  apiKey: string,
  committeeId: string,
  cycle: number,
  minAmount: number,
  maxPages = 5,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: any[] = [];
  let last_index: string | undefined;
  let last_amount: number | undefined;
  for (let page = 0; page < maxPages; page++) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const params: Record<string, any> = {
      committee_id: committeeId,
      sort: "-contribution_receipt_amount",
      per_page: 100,
      min_amount: minAmount,
      two_year_transaction_period: cycle,
    };
    if (last_index) {
      params.last_index = last_index;
      params.last_contribution_receipt_amount = last_amount;
    }
    const data = await fec(apiKey, "/schedules/schedule_a/", params);
    const results = data.results || [];
    all.push(...results);
    if (results.length < 100) break;
    const lastRow = results[results.length - 1];
    last_index = lastRow.transaction_id;
    last_amount = lastRow.contribution_receipt_amount;
  }
  return all;
}

async function independentExpenditures(
  apiKey: string,
  committeeId: string,
  cycle: number,
  maxPages = 5,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: any[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await fec(apiKey, "/schedules/schedule_e/", {
      committee_id: committeeId,
      cycle,
      per_page: 100,
      page,
      sort: "-expenditure_amount",
    });
    const results = data.results || [];
    all.push(...results);
    if (results.length < 100) break;
  }
  return all;
}


export async function runFecCryptoPacs(sb: SupabaseClient, apiKey: string) {
  const log: string[] = [];
  const cycle = 2024;
  let totalDonations = 0;

  for (const pac of TARGET_PACS) {
    log.push(`Looking up ${pac.name} ...`);
    const committeeId = await findCommitteeId(apiKey, pac.name);
    if (!committeeId) {
      log.push(`  ${pac.name} not found, skipping`);
      continue;
    }

    const pacEntityId = await findEntityIdByKey(sb, pac.internal_key);
    if (pacEntityId) {
      await sb
        .from("entities")
        .update({
          external_ids: { internal_key: pac.internal_key, fec_committee_id: committeeId },
        })
        .eq("id", pacEntityId);
    }

    // Top contributors
    const contribs = await topContributors(apiKey, committeeId, cycle, 1000, 5);
    log.push(`  ${pac.name}: ${contribs.length} contributions`);

    for (const c of contribs) {
      // See fec-all-candidates.ts: on a conduit aggregate line the name is the
      // earmarking individual, not the committee the receipt belongs to.
      // A memo item restates money reported on another line. Which of the
      // two counts is decided by the main loader's rules, not here.
      if (isMemoLine(c)) continue;
      const conduit = isConduitAggregateLine(c);
      const donorName = contributorDisplayName(c);
      if (!donorName || !pacEntityId) continue;

      const donorId = await upsertEntity(sb, {
        name: donorName,
        preserveName: conduitFallsBackToCommittee(c),
        type: classifyContributor(c),
        description: c.contributor_employer
          ? `Employer at time of contribution, ${c.contributor_employer}`
          : null,
        internal_key: contributorKey(c),
        metadata: {
          city: c.contributor_city,
          state: c.contributor_state,
          zip: c.contributor_zip,
          employer: c.contributor_employer,
          // On a conduit line this holds the FEC's marker, not an occupation.
          occupation: conduit ? null : c.contributor_occupation,
        },
      });

      const sourceUrl =
        c.pdf_url ||
        `https://www.fec.gov/data/receipts/?committee_id=${committeeId}&two_year_transaction_period=${cycle}`;

      await upsertSource(sb, {
        title: `FEC contribution to ${pac.name}, ${donorName}`,
        url: `${sourceUrl}#${c.transaction_id || ""}`,
        publication: "Federal Election Commission",
        date: c.contribution_receipt_date?.slice(0, 10) ?? null,
        type: "filing",
      });

      // Asked by the line's own FEC id first. The same Fairshake lines were
      // once stored under COINBASE INC, COINBASE and Coinbase, Inc. because
      // the check looked only at one donor record.
      const existing = await donationAlreadyStored(sb, {
        lineId: fecLineId(c),
        donorId,
        recipientId: pacEntityId,
        date: c.contribution_receipt_date?.slice(0, 10) ?? null,
        amount: c.contribution_receipt_amount,
      });

      if (!existing) {
        const { error: insErr } = await sb.from("donations").insert({
          donor_id: donorId,
          recipient_id: pacEntityId,
          amount: c.contribution_receipt_amount,
          date: c.contribution_receipt_date?.slice(0, 10),
          cycle,
          type: c.entity_type === "IND" ? "individual" : "pac",
          source_url: sourceUrl,
          metadata: {
            fec_transaction_id: c.transaction_id,
            conduit_committee_id: conduitCommitteeId(c),
            ...lineDetailsFor(c),
          },
        });
        if (!insErr) totalDonations++;
      }
    }

    // Independent expenditures
    const ies = await independentExpenditures(apiKey, committeeId, cycle, 2);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const byCandidate = new Map<string, any>();
    for (const ie of ies) {
      if (!ie.candidate_name) continue;
      const key = `${ie.candidate_id || ie.candidate_name}|${ie.support_oppose_indicator}`;
      const cur = byCandidate.get(key) || {
        candidate_id: ie.candidate_id,
        candidate_name: ie.candidate_name,
        candidate_office: ie.candidate_office,
        candidate_state: ie.candidate_office_state,
        support_oppose: ie.support_oppose_indicator,
        total: 0,
        count: 0,
      };
      cur.total += Number(ie.expenditure_amount || 0);
      cur.count += 1;
      byCandidate.set(key, cur);
    }

    if (pacEntityId) {
      for (const agg of Array.from(byCandidate.values())) {
        const candidateKey = agg.candidate_id
          ? `fec_candidate:${agg.candidate_id}`
          : `fec_candidate:${agg.candidate_name.toUpperCase().replace(/\s+/g, "_")}`;
        const candidateId = await upsertEntity(sb, {
          name: agg.candidate_name,
          type: classifyEntityByName(agg.candidate_name, "person"),
          description: `Federal candidate, office ${agg.candidate_office || "?"}, state ${agg.candidate_state || "?"}`,
          internal_key: candidateKey,
          metadata: { fec_candidate_id: agg.candidate_id, office: agg.candidate_office },
        });
        await upsertRelationship(sb, {
          source_entity_id: pacEntityId,
          target_entity_id: candidateId,
          relationship_type: agg.support_oppose === "S" ? "advocated_for" : "opposed",
          description: `Independent expenditures totaling $${agg.total.toLocaleString()} across ${agg.count} filings`,
          source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${committeeId}`,
        });
      }
    }
    log.push(`  ${pac.name}: ${ies.length} independent expenditures`);
  }

  log.push(`Total new donations: ${totalDonations}`);
  return { success: true, donations: totalDonations, log };
}
