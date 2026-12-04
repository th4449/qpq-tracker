// src/lib/ingest/fec-all-candidates.ts
// Pulls top contributions for all members of Congress from the openFEC API.
// Ported from scripts/ingest/fec-all-candidates.js for use in Vercel cron.
// Processes members in batches to stay within Vercel's execution time limit
// and the FEC rate limit (1,000 requests per hour).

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
  fecLineId,
  isMemoLine,
  lineDetailsFor,
} from "./db";

const FEC_BASE = "https://api.open.fec.gov/v1";

// Process at most this many members per cron invocation to stay under
// Vercel's 60-second timeout on Hobby or 300-second on Pro.
const BATCH_SIZE = 20;
const MIN_AMOUNT = 1_000;
const CYCLE = 2024;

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

async function findCandidateId(apiKey: string, name: string, state: string | null) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params: Record<string, any> = { q: name, sort: "-receipts" };
  if (state) params.state = state;
  const data = await fec(apiKey, "/candidates/search/", params);
  const results = data.results || [];
  const nameParts = name.toUpperCase().split(/[\s,]+/).filter(Boolean);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const match = results.find((c: any) => {
    const cParts = (c.name || "").toUpperCase().split(/[\s,]+/).filter(Boolean);
    const overlap = nameParts.filter((p: string) => cParts.includes(p));
    return overlap.length >= 2;
  });
  return match?.candidate_id ?? (results[0]?.candidate_id ?? null);
}

async function findPrincipalCommittee(apiKey: string, candidateId: string) {
  const data = await fec(apiKey, `/candidate/${candidateId}/committees/`, {
    designation: "P",
  });
  const results = data.results || [];
  return results[0]?.committee_id ?? null;
}

async function topContributions(
  apiKey: string,
  committeeId: string,
  minAmount: number,
  maxPages = 3,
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
      two_year_transaction_period: CYCLE,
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

export async function runFecAllCandidates(sb: SupabaseClient, apiKey: string) {
  const log: string[] = [];
  const cursor = await loadCursor(sb);
  let totalDonations = 0;
  let membersProcessed = 0;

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

  log.push(`Processing batch of ${members.length} members (offset ${cursor.offset})`);

  for (const member of members) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bioguide = (member.external_ids as any)?.bioguide;
    if (!bioguide) continue;
    if (cursor.processed[bioguide]) continue;

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const state = (member.metadata as any)?.state || null;
      const candidateId = await findCandidateId(apiKey, member.name, state);
      if (!candidateId) {
        cursor.processed[bioguide] = "no_match";
        continue;
      }

      // Update entity with FEC ID
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const extIds = { ...(member.external_ids as any), fec_candidate_id: candidateId };
      await sb.from("entities").update({ external_ids: extIds }).eq("id", member.id);

      const committeeId = await findPrincipalCommittee(apiKey, candidateId);
      if (!committeeId) {
        cursor.processed[bioguide] = "no_committee";
        continue;
      }

      const contribs = await topContributions(apiKey, committeeId, MIN_AMOUNT);
      for (const c of contribs) {
        // On a conduit aggregate line contributor_name is the individual who
        // earmarked the gift while contributor_id is the conduit, so
        // contributorName() returns the committee placeholder and preserveName
        // stops an existing, better-named committee row being renamed to it.
        // A memo item restates money reported on another line. Which of the
        // two counts is decided by the main loader's rules, not here.
        if (isMemoLine(c)) continue;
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

        const sourceUrl =
          c.pdf_url ||
          `https://www.fec.gov/data/receipts/?committee_id=${committeeId}&two_year_transaction_period=${CYCLE}`;

        // Asked by the line's own FEC id first, so a line stored under another
        // record, or on the campaign committee, is not stored again here.
        const existing = await donationAlreadyStored(sb, {
          lineId: fecLineId(c),
          donorId,
          recipientId: member.id,
          date: c.contribution_receipt_date?.slice(0, 10) ?? null,
          amount: c.contribution_receipt_amount,
        });

        if (!existing) {
          const { error: insErr } = await sb.from("donations").insert({
            donor_id: donorId,
            recipient_id: member.id,
            amount: c.contribution_receipt_amount,
            date: c.contribution_receipt_date?.slice(0, 10),
            cycle: CYCLE,
            type: c.entity_type === "IND" ? "individual" : "pac",
            source_url: sourceUrl,
            metadata: {
              fec_transaction_id: c.transaction_id,
              fec_committee_id: committeeId,
              // The conduit belongs on the transaction, not the donor's identity.
              conduit_committee_id: conduitCommitteeId(c),
              ...lineDetailsFor(c),
            },
          });
          if (!insErr) totalDonations++;
        }
      }

      cursor.processed[bioguide] = "done";
      membersProcessed++;
      log.push(`  ${member.name}: ${contribs.length} contributions`);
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

  log.push(`Batch complete: ${membersProcessed} members, ${totalDonations} new donations`);
  return { success: true, donations: totalDonations, membersProcessed, log };
}
