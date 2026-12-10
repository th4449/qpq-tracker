// src/lib/ingest/fec-crypto-pacs.ts
// Pulls top contributions and independent expenditures for the three
// crypto-aligned super PACs from the openFEC API. Ported from
// scripts/ingest/fec-crypto-pacs.js for use in Vercel cron routes.
//
// 2026-12-05. The loader now
//   * reads the current two-year period (it read 2024 only), and the one
//     just closed through 31 March of an odd year;
//   * judges each line by the main loader's rules (receipt-rules.ts): refunds,
//     interest, the proceeds of assets sold and restated lines are not stored;
//   * stores a partnership's gift on the partners' memo lines and leaves the
//     firm's own line out, as the main loader does;
//   * asks whether a line is stored before it looks up or makes a donor
//     record;
//   * keeps the committee id a record already carries instead of replacing
//     the record's ids from a name search;
//   * pages with the FEC's own keys.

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
  lineIdStored,
  fecLineId,
  lineDetailsFor,
  fecCommitteeIdFrom,
  mergeExternalIds,
} from "./db";
import {
  auditFieldsFor,
  donationTypeFor,
  loaderCycles,
  partnerLinesFor,
  verdictFor,
} from "./receipt-rules";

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
  let last_amount: number | string | undefined;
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
    // The next page is asked for with the keys the FEC returns. The loader
    // used to send the last row's transaction id, which is not that key.
    const next = data.pagination?.last_indexes;
    if (results.length < 100 || !next?.last_index) break;
    last_index = String(next.last_index);
    last_amount = next.last_contribution_receipt_amount;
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

export async function runFecCryptoPacs(
  sb: SupabaseClient,
  apiKey: string,
  today: Date = new Date(),
) {
  const log: string[] = [];
  const cycles = loaderCycles(today);
  let totalDonations = 0;

  for (const pac of TARGET_PACS) {
    const pacEntityId = await findEntityIdByKey(sb, pac.internal_key);

    // The committee id the record already carries is used as it stands. A
    // name search is made only when the record has none, and then the id is
    // added to the record's ids, not written over them.
    let committeeId: string | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let storedIds: Record<string, any> | null = null;
    if (pacEntityId) {
      const { data: row } = await sb
        .from("entities")
        .select("external_ids")
        .eq("id", pacEntityId)
        .maybeSingle();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      storedIds = (row?.external_ids as Record<string, any>) ?? null;
      committeeId = storedIds?.fec_committee_id ? String(storedIds.fec_committee_id) : fecCommitteeIdFrom(storedIds);
    }
    if (!committeeId) {
      log.push(`Looking up ${pac.name} ...`);
      committeeId = await findCommitteeId(apiKey, pac.name);
      if (committeeId && pacEntityId) {
        await sb
          .from("entities")
          .update({
            external_ids: mergeExternalIds(storedIds, {
              internal_key: pac.internal_key,
              fec_committee_id: committeeId,
            }),
          })
          .eq("id", pacEntityId);
      }
    }
    if (!committeeId) {
      log.push(`  ${pac.name} not found, skipping`);
      continue;
    }

    for (const cycle of cycles) {
      const contribs = await topContributors(apiKey, committeeId, cycle, 1000, 5);
      const batch = partnerLinesFor(contribs);
      const skipped: Record<string, number> = {};
      let stored = 0;

      for (const c of contribs) {
        const verdict = verdictFor(c, batch);
        if (!verdict.keep) {
          skipped[verdict.reason] = (skipped[verdict.reason] || 0) + 1;
          continue;
        }
        if (!pacEntityId) continue;

        // Asked by the line's own FEC id before anything is looked up or
        // made. The same Fairshake lines were once stored under COINBASE INC,
        // COINBASE and Coinbase, Inc. because the check looked only at one
        // donor record, and a second record was made for a contributor whose
        // line was already stored.
        const lineId = fecLineId(c);
        if (await lineIdStored(sb, lineId)) {
          skipped.already_stored = (skipped.already_stored || 0) + 1;
          continue;
        }

        // See fec-all-candidates.ts: on a conduit aggregate line the name is
        // the earmarking individual, not the committee the receipt belongs to.
        const conduit = isConduitAggregateLine(c);
        const donorName = contributorDisplayName(c);
        if (!donorName) continue;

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
        if (donorId === pacEntityId) continue;

        const sourceUrl =
          c.pdf_url ||
          `https://www.fec.gov/data/receipts/?committee_id=${committeeId}&two_year_transaction_period=${cycle}`;

        const existing = await donationAlreadyStored(sb, {
          lineId,
          donorId,
          recipientId: pacEntityId,
          // An amended report re-files a gift under a new line id. The
          // transaction id is what ties it to the row already stored.
          transactionId: c.transaction_id ? String(c.transaction_id) : null,
          date: c.contribution_receipt_date?.slice(0, 10) ?? null,
          amount: c.contribution_receipt_amount,
        });
        if (existing) {
          skipped.already_stored = (skipped.already_stored || 0) + 1;
          continue;
        }

        await upsertSource(sb, {
          title: `FEC contribution to ${pac.name}, ${donorName}`,
          url: `${sourceUrl}#${c.transaction_id || ""}`,
          publication: "Federal Election Commission",
          date: c.contribution_receipt_date?.slice(0, 10) ?? null,
          type: "filing",
        });

        const { error: insErr } = await sb.from("donations").insert({
          donor_id: donorId,
          recipient_id: pacEntityId,
          amount: c.contribution_receipt_amount,
          date: c.contribution_receipt_date?.slice(0, 10),
          cycle,
          type: donationTypeFor(c),
          source_url: sourceUrl,
          metadata: {
            fec_transaction_id: c.transaction_id,
            conduit_committee_id: conduitCommitteeId(c),
            ...lineDetailsFor(c),
            ...auditFieldsFor(c),
            weekly_loader_stored_as: verdict.as,
          },
        });
        if (!insErr) {
          totalDonations++;
          stored++;
        }
      }

      const skippedText = Object.entries(skipped)
        .map(([k, n]) => `${n} ${k}`)
        .join(", ");
      log.push(
        `  ${pac.name} ${cycle}: ${contribs.length} lines read, ${stored} stored${skippedText ? `, not stored: ${skippedText}` : ""}`,
      );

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
        };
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
          // The text names the period and carries no dollar figure. It used
          // to state a total taken from the two largest pages read that
          // week, which was a part of the spending and went stale. An
          // existing row is left as it is (upsertRelationship does not
          // change one).
          const side = agg.support_oppose === "S" ? "in support of" : "against";
          await upsertRelationship(sb, {
            source_entity_id: pacEntityId,
            target_entity_id: candidateId,
            relationship_type: agg.support_oppose === "S" ? "advocated_for" : "opposed",
            description: `Independent expenditures ${side} this candidate, reported to the FEC on Schedule E in the ${cycle} election cycle. The amounts are on the FEC page linked here.`,
            source_url: `https://www.fec.gov/data/independent-expenditures/?committee_id=${committeeId}&two_year_transaction_period=${cycle}${agg.candidate_id ? `&candidate_id=${agg.candidate_id}` : ""}`,
          });
        }
      }
      log.push(`  ${pac.name} ${cycle}: ${ies.length} independent expenditure lines read`);
    }
  }

  log.push(`Total new donations: ${totalDonations}`);
  return { success: true, donations: totalDonations, log };
}
