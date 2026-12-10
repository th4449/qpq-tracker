// src/lib/ingest/fec-all-candidates.ts
// Pulls top contributions for all members of Congress from the openFEC API.
// Ported from scripts/ingest/fec-all-candidates.js for use in Vercel cron.
// Processes members in batches to stay within Vercel's execution time limit
// and the FEC rate limit (1,000 requests per hour).
//
// 2026-12-05. The loader now
//   * stores a gift on the record of the campaign committee that received it,
//     where the main loader puts the same line. It used to store it on the
//     member's own record. The member's page adds the committee's money in
//     through the link between the two records (migration 359);
//   * uses the principal campaign committees the tracker already links to
//     the member, and searches the FEC by name only for a member with none;
//   * accepts a name search only when the FEC's candidate shares two parts of
//     the member's name. It used to fall back to the first result;
//   * reads the current two-year period (it read 2024 only);
//   * judges each line by the main loader's rules (receipt-rules.ts).
//
// 2026-12-08. A transfer into the member's committee from another of the
// member's own committees (a campaign committee, or a joint fundraising
// committee whose only candidate is the member) is stored tagged
// self_transfer, so it is left out of every total. It is the rule migration
// 384 applied to the stored rows (own-committee.ts).

import {
  type SupabaseClient,
  sleep,
  upsertEntity,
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
} from "./db";
import {
  auditFieldsFor,
  donationTypeFor,
  loaderCycles,
  partnerLinesFor,
  verdictFor,
} from "./receipt-rules";
import {
  OwnCommitteeChecker,
  isCommitteeTransfer,
  memberCandidateIds,
  ownCommitteeFields,
} from "./own-committee";

const FEC_BASE = "https://api.open.fec.gov/v1";

// Process at most this many members per cron invocation to stay under
// Vercel's 60-second timeout on Hobby or 300-second on Pro.
const BATCH_SIZE = 20;
const MIN_AMOUNT = 1_000;
// The FEC accepts several committee ids in one request; a member with more
// linked committees than this has the rest read on a later pass.
const MAX_COMMITTEES_PER_MEMBER = 10;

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

/** Name parts in capitals with accents removed, so "García" meets "GARCIA". */
export function nameParts(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/[\s,.]+/)
    .filter((p) => p.length > 1);
}

/**
 * The FEC candidate for a member, by name. Accepted only when the FEC's name
 * shares at least two parts with the member's. The loader used to take the
 * first result when nothing matched, which could tie a member to another
 * candidate's committee.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function pickCandidate(results: any[], memberName: string): any | null {
  const want = nameParts(memberName);
  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    results.find((c: any) => {
      const have = nameParts(String(c.name || ""));
      return want.filter((p) => have.includes(p)).length >= 2;
    }) ?? null
  );
}

async function findCandidateId(apiKey: string, name: string, state: string | null) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: Record<string, any> = { q: name, sort: "-receipts" };
  if (state) params.state = state;
  const data = await fec(apiKey, "/candidates/search/", params);
  return pickCandidate(data.results || [], name)?.candidate_id ?? null;
}

async function findPrincipalCommittee(apiKey: string, candidateId: string) {
  const data = await fec(apiKey, `/candidate/${candidateId}/committees/`, {
    designation: "P",
  });
  const first = (data.results || [])[0];
  if (!first?.committee_id) return null;
  return { committeeId: String(first.committee_id), name: String(first.name || "") };
}

async function topContributions(
  apiKey: string,
  committeeIds: string[],
  cycle: number,
  minAmount: number,
  maxPages = 3,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: any[] = [];
  let last_index: string | undefined;
  let last_amount: number | string | undefined;
  for (let page = 0; page < maxPages; page++) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const params: Record<string, any> = {
      committee_id: committeeIds,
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
    // The next page is asked for with the keys the FEC returns.
    const next = data.pagination?.last_indexes;
    if (results.length < 100 || !next?.last_index) break;
    last_index = String(next.last_index);
    last_amount = next.last_contribution_receipt_amount;
  }
  return all;
}

/**
 * The principal campaign committees the tracker links to a member, as a map
 * from FEC committee id to the committee's record. The link is the
 * relationship row migration 300 wrote (link_kind principal_campaign_committee).
 */
async function linkedCommittees(sb: SupabaseClient, memberId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const { data: links, error } = await sb
    .from("relationships")
    .select("source_entity_id")
    .eq("target_entity_id", memberId)
    .eq("relationship_type", "affiliated_with")
    .eq("metadata->>link_kind", "principal_campaign_committee");
  if (error || !links || links.length === 0) return out;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ids = Array.from(new Set(links.map((l: any) => l.source_entity_id as string)));
  const { data: committees } = await sb.from("entities").select("id, external_ids").in("id", ids);
  for (const c of committees || []) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fecId = (c.external_ids as any)?.fec_committee_id;
    if (fecId && !out.has(String(fecId))) out.set(String(fecId), c.id as string);
  }
  return out;
}

/** Writes the link between a committee's record and the member's, once. */
async function linkCommitteeToMember(
  sb: SupabaseClient,
  opts: {
    committeeRecordId: string;
    committeeName: string;
    committeeId: string;
    memberId: string;
    memberName: string;
    candidateId: string;
  },
) {
  const { data: have, error } = await sb
    .from("relationships")
    .select("id")
    .eq("source_entity_id", opts.committeeRecordId)
    .eq("target_entity_id", opts.memberId)
    .eq("relationship_type", "affiliated_with")
    .limit(1);
  if (error || (have && have.length > 0)) return;
  await sb.from("relationships").insert({
    source_entity_id: opts.committeeRecordId,
    target_entity_id: opts.memberId,
    relationship_type: "affiliated_with",
    description: `${opts.committeeName} is the principal campaign committee of ${opts.memberName} (FEC committee ${opts.committeeId}, designation P; candidate ${opts.candidateId}).`,
    source_url: `https://www.fec.gov/data/committee/${opts.committeeId}/`,
    metadata: {
      link_kind: "principal_campaign_committee",
      link_basis: "fec_candidate_id",
      fec_candidate_id: opts.candidateId,
      fec_committee_id: opts.committeeId,
      fec_committee_designation: "P",
      added_by: "weekly member loader",
      added_on: new Date().toISOString().slice(0, 10),
      designation_source: "api.open.fec.gov/v1/candidate/{id}/committees/ (designation P)",
    },
  });
}

// We store the cursor offset in a Supabase table so it persists across
// cron invocations. The table is called cron_cursors with columns
// (pipeline TEXT PRIMARY KEY, cursor_data JSONB, updated_at TIMESTAMPTZ).
async function loadCursor(sb: SupabaseClient) {
  const { data } = await sb
    .from("cron_cursors")
    .select("cursor_data")
    .eq("pipeline", "fec_all_candidates")
    .maybeSingle();
  return (data?.cursor_data as { offset: number; processed: Record<string, string> }) ?? {
    offset: 0,
    processed: {},
  };
}

async function saveCursor(
  sb: SupabaseClient,
  cursor: { offset: number; processed: Record<string, string> },
) {
  await sb.from("cron_cursors").upsert(
    {
      pipeline: "fec_all_candidates",
      cursor_data: cursor,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "pipeline" },
  );
}

export async function runFecAllCandidates(
  sb: SupabaseClient,
  apiKey: string,
  today: Date = new Date(),
) {
  const log: string[] = [];
  const cursor = await loadCursor(sb);
  const cycles = loaderCycles(today);
  let totalDonations = 0;
  let membersProcessed = 0;
  // FEC committee records for the own-committee check, read once per run.
  const own = new OwnCommitteeChecker((path) => fec(apiKey, path));
  const todayIso = today.toISOString().slice(0, 10);
  let selfTransfers = 0;

  // Fetch a batch of members
  const { data: members, error: fetchErr } = await sb
    .from("entities")
    .select("id, name, external_ids, metadata")
    .eq("type", "person")
    .not("external_ids->>bioguide", "is", null)
    .order("name")
    .range(cursor.offset, cursor.offset + BATCH_SIZE - 1);

  if (fetchErr) throw fetchErr;
  if (!members || members.length === 0) {
    // All members processed; reset cursor for next full cycle
    await saveCursor(sb, { offset: 0, processed: {} });
    log.push("All members processed. Cursor reset for next cycle.");
    return { success: true, donations: 0, membersProcessed: 0, log };
  }

  log.push(`Processing batch of ${members.length} members (offset ${cursor.offset}), cycle ${cycles.join(" and ")}`);

  for (const member of members) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bioguide = (member.external_ids as any)?.bioguide;
    if (!bioguide) continue;
    if (cursor.processed[bioguide]) continue;

    try {
      // The committees whose lines are read, by FEC id, and the record each
      // one's gifts are stored on.
      let committees = await linkedCommittees(sb, member.id);

      if (committees.size === 0) {
        // No committee is linked to this member yet. Find one through the FEC.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ext = (member.external_ids as any) || {};
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const state = (member.metadata as any)?.state || null;
        let candidateId: string | null = ext.fec_candidate_id ? String(ext.fec_candidate_id) : null;
        if (!candidateId) {
          candidateId = await findCandidateId(apiKey, member.name, state);
          if (candidateId) {
            await sb
              .from("entities")
              .update({ external_ids: { ...ext, fec_candidate_id: candidateId } })
              .eq("id", member.id);
          }
        }
        if (!candidateId) {
          cursor.processed[bioguide] = "no_match";
          await saveCursor(sb, cursor);
          continue;
        }

        const principal = await findPrincipalCommittee(apiKey, candidateId);
        if (!principal) {
          cursor.processed[bioguide] = "no_committee";
          await saveCursor(sb, cursor);
          continue;
        }

        // The committee's own record: found by its FEC id and left as it
        // is, or made when the tracker has none.
        const { data: foundCommittee } = await sb
          .from("entities")
          .select("id")
          .or(
            `external_ids->>fec_committee_id.eq.${principal.committeeId},external_ids->>internal_key.eq.fec_committee:${principal.committeeId}`,
          )
          .limit(1);
        const committeeRecordId: string =
          foundCommittee && foundCommittee.length > 0
            ? (foundCommittee[0].id as string)
            : await upsertEntity(sb, {
                name: principal.name || `Committee ${principal.committeeId}`,
                type: "pac",
                description: `Principal campaign committee of ${member.name}`,
                internal_key: `fec_committee:${principal.committeeId}`,
                external_ids: { fec_committee_id: principal.committeeId, fec_candidate_id: candidateId },
                metadata: { source: "fec_all_candidates_weekly", fec_committee_designation: "P" },
                preserveName: true,
              });
        await linkCommitteeToMember(sb, {
          committeeRecordId,
          committeeName: principal.name || `Committee ${principal.committeeId}`,
          committeeId: principal.committeeId,
          memberId: member.id,
          memberName: member.name,
          candidateId,
        });
        committees = new Map([[principal.committeeId, committeeRecordId]]);
      }

      const committeeIds = Array.from(committees.keys()).slice(0, MAX_COMMITTEES_PER_MEMBER);
      let read = 0;
      let stored = 0;

      for (const cycle of cycles) {
        const contribs = await topContributions(apiKey, committeeIds, cycle, MIN_AMOUNT);
        read += contribs.length;
        const batch = partnerLinesFor(contribs);

        for (const c of contribs) {
          const verdict = verdictFor(c, batch);
          if (!verdict.keep) continue;

          // The record of the committee that filed the line.
          const committeeId = String(c.committee_id || committeeIds[0]);
          const recipientId = committees.get(committeeId);
          if (!recipientId) continue;

          // Asked by the line's own FEC id before a donor record is looked up
          // or made, so a line already stored under any record, the member's
          // own included, is left alone.
          const lineId = fecLineId(c);
          if (await lineIdStored(sb, lineId)) continue;

          // On a conduit aggregate line contributor_name is the individual who
          // earmarked the gift while contributor_id is the conduit, so
          // contributorName() returns the committee placeholder and preserveName
          // stops an existing, better-named committee row being renamed to it.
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
          if (donorId === recipientId) continue;

          const sourceUrl =
            c.pdf_url ||
            `https://www.fec.gov/data/receipts/?committee_id=${committeeId}&two_year_transaction_period=${cycle}`;

          // The early loaders put a committee's gifts on the member's own
          // record, so that record is checked as well as the committee's.
          const existing = await donationAlreadyStored(sb, {
            lineId,
            donorId,
            recipientId,
            otherRecipientIds: [member.id],
            transactionId: c.transaction_id ? String(c.transaction_id) : null,
            date: c.contribution_receipt_date?.slice(0, 10) ?? null,
            amount: c.contribution_receipt_amount,
          });
          if (existing) continue;

          // A transfer from another of the member's own committees is stored
          // but left out of totals.
          let ownFields: Record<string, unknown> = {};
          if (isCommitteeTransfer(c)) {
            const ownVerdict = await own.verdict(
              String(c.contributor_id).trim().toUpperCase(),
              committeeId,
              memberCandidateIds(member.external_ids),
            );
            ownFields = ownCommitteeFields(ownVerdict, todayIso);
          }

          const { error: insErr } = await sb.from("donations").insert({
            donor_id: donorId,
            recipient_id: recipientId,
            amount: c.contribution_receipt_amount,
            date: c.contribution_receipt_date?.slice(0, 10),
            cycle,
            type: donationTypeFor(c),
            source_url: sourceUrl,
            metadata: {
              fec_transaction_id: c.transaction_id,
              fec_committee_id: committeeId,
              // The conduit belongs on the transaction, not the donor's identity.
              conduit_committee_id: conduitCommitteeId(c),
              ...lineDetailsFor(c),
              ...auditFieldsFor(c),
              weekly_loader_stored_as: verdict.as,
              read_for_member: member.id,
              ...ownFields,
            },
          });
          if (!insErr) {
            totalDonations++;
            stored++;
            if (ownFields.self_transfer === true) selfTransfers++;
          }
        }
      }

      cursor.processed[bioguide] = "done";
      membersProcessed++;
      log.push(`  ${member.name}: ${read} lines read on ${committeeIds.length} committee${committeeIds.length === 1 ? "" : "s"}, ${stored} stored`);
    } catch (e) {
      cursor.processed[bioguide] = "error";
      log.push(`  ${member.name}: error - ${(e as Error).message}`);
    }
    // Saved after every member. The function can be stopped at its time limit
    // part way through a batch, and without this the same members were read
    // again the next week.
    await saveCursor(sb, cursor);
  }

  // Advance cursor for next batch
  cursor.offset += BATCH_SIZE;
  await saveCursor(sb, cursor);

  log.push(`Batch complete: ${membersProcessed} members, ${totalDonations} new donations (${selfTransfers} transfers between a member's own committees, stored but not counted; ${own.requests} FEC requests for that check)`);
  return { success: true, donations: totalDonations, membersProcessed, log };
}
