// src/lib/qpq-score.ts
// Donor-position vote alignment — how often a legislator's recorded votes
// went the same way as the cited advocacy positions of entities that gave
// to them. (Formerly "QPQ Score"; renamed in the 2026-10-22 audit because
// the old name read as a finding of quid pro quo, which this is not.)
//
// Methodology:
//   1. Find every entity that made a DIRECT contribution to the legislator.
//      Independent expenditures are excluded: an IE is money spent for or
//      against a candidate, not given to them, and the oppose rows in
//      particular made 88 legislators' "donors" include the groups that
//      spent $683.7M against them.
//   2. Find the policy outcomes those donors advocated_for or
//      advocated_against with a CITED edge. Edges the ingest inferred from
//      donations ("Inferred from PAC donations to candidates who voted on
//      or advocated for this outcome", 2,069 rows) are excluded: scoring a
//      vote against a position derived from the same donation is circular.
//   3. Check the legislator's yea/nay votes on those outcomes.
//   4. Alignment = votes in the donors' direction / votes with a donor
//      position on record.
//
// Structural caveat: the advocacy data is almost entirely "for" positions
// (2,697 advocated_for rows against 9 advocated_against on 2026-10-22), so
// the figure mostly measures how often a legislator voted YES on bills a
// donor backed. It cannot measure the opposite case, and a legislator who
// votes NO against donor opposition rarely gets credit. The caveat text is
// exported so the entity profile renders it next to the number.
//
// IMPORTANT: this is correlation, not causation. Legislators may agree with
// their donors for their own reasons.

import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isSupersededFiling } from "@/lib/queries/donations";
import { isInferredStanceEdge } from "@/lib/queries/policy-events";

// Label and caveat for every rendering of the metric. The entity profile
// (another package) imports these rather than keeping its own copy.
export const DONOR_ALIGNMENT_LABEL = "Donor-position vote alignment";

export const DONOR_ALIGNMENT_CAVEAT =
  "Share of this legislator's yea/nay votes that went the same way as a cited advocacy position " +
  "held by an entity that made a direct contribution to them. Independent expenditures and " +
  "positions inferred from donations are excluded. Advocacy coverage in this database is almost " +
  "entirely \"for\" positions, so the figure mostly reflects yes votes on bills a donor supported " +
  "and says little about opposition. Correlation, not causation.";

export type QPQResult = {
  score: number | null;
  alignedVotes: number;
  totalTrackable: number;
  donorCount: number;
  // How many donor positions on the scored outcomes were "for" vs
  // "against" — makes the structural bias visible to the reader.
  forPositions: number;
  againstPositions: number;
  // Breakdown of each trackable vote
  details: {
    outcomeId: string;
    outcomeTitle: string;
    votePosition: string;
    donorAdvocacy: "for" | "against";
    donorName: string;
    aligned: boolean;
  }[];
};

const EMPTY = (donorCount: number): QPQResult => ({
  score: null,
  alignedVotes: 0,
  totalTrackable: 0,
  donorCount,
  forPositions: 0,
  againstPositions: 0,
  details: [],
});

const CHUNK = 50;

export async function computeQPQScore(entityId: string): Promise<QPQResult> {
  const supabase = createServiceClient();

  // Step 1: direct contributors. PostgREST caps a single read at 1,000 rows
  // whatever .limit() says, so page by keyset on id. IE rows are excluded
  // at the query (type) and, for the 35 IE rows with no support/oppose
  // flag or any other oppose-flagged row, again below.
  const { data: donations } = await fetchAll<{ id: string; donor_id: string; type: string | null; metadata: Record<string, unknown> | null }>(
    supabase
      .from("donations")
      .select("id, donor_id, type, metadata")
      .eq("recipient_id", entityId)
      .or("type.is.null,type.neq.independent_expenditure")
      .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
      .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
      .or("metadata->>unverified_name_match.is.null,metadata->>unverified_name_match.neq.true")
      // unverified_name_match flags the giver; on this recipient-side read
      // the recipient flag matters too.
      .or("metadata->>unverified_recipient_match.is.null,metadata->>unverified_recipient_match.neq.true")
      .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true"),
    { idColumn: "id" },
  );

  const donorIds = Array.from(
    new Set(
      donations
        // superseded_filing is '' on 40 live rows that are not superseded, so
        // a PostgREST is-null test would drop them; test in JS instead.
        .filter((d) => !isSupersededFiling(d.metadata))
        .filter((d) => d.metadata?.support_oppose !== "O")
        .map((d) => d.donor_id)
        .filter(Boolean),
    ),
  );
  if (donorIds.length === 0) return EMPTY(0);

  // Step 2: cited positions those donors hold on outcomes.
  const advocacyMap = new Map<string, { type: "for" | "against"; donorId: string }[]>();
  for (let i = 0; i < donorIds.length; i += CHUNK) {
    const chunk = donorIds.slice(i, i + CHUNK);
    const { data: rels } = await supabase
      .from("relationships")
      .select("source_entity_id, target_outcome_id, relationship_type, metadata")
      .in("source_entity_id", chunk)
      .in("relationship_type", ["advocated_for", "advocated_against"])
      .not("target_outcome_id", "is", null)
      .limit(1000);

    for (const r of rels ?? []) {
      if (!r.target_outcome_id) continue;
      if (isInferredStanceEdge(r.metadata)) continue;
      const existing = advocacyMap.get(r.target_outcome_id) || [];
      existing.push({
        type: r.relationship_type === "advocated_for" ? "for" : "against",
        donorId: r.source_entity_id,
      });
      advocacyMap.set(r.target_outcome_id, existing);
    }
  }

  if (advocacyMap.size === 0) return EMPTY(donorIds.length);

  // Step 3: the legislator's votes on those outcomes. Chunked over every
  // outcome id, not the first 100 (the old .slice(0, 100) silently dropped
  // the rest). A member can vote on an outcome more than once (amendments,
  // passage); keep the latest roll per outcome.
  const outcomeIds = Array.from(advocacyMap.keys());
  const latestVote = new Map<string, { vote_position: string; vote_date: string | null }>();
  for (let i = 0; i < outcomeIds.length; i += CHUNK) {
    const chunk = outcomeIds.slice(i, i + CHUNK);
    const { data: votes } = await supabase
      .from("votes")
      .select("outcome_id, vote_position, vote_date")
      .eq("member_entity_id", entityId)
      .in("outcome_id", chunk)
      .limit(1000);
    for (const v of votes ?? []) {
      if (!v.outcome_id) continue;
      const cur = latestVote.get(v.outcome_id);
      if (!cur || (v.vote_date ?? "") > (cur.vote_date ?? "")) {
        latestVote.set(v.outcome_id, { vote_position: v.vote_position, vote_date: v.vote_date ?? null });
      }
    }
  }

  if (latestVote.size === 0) return EMPTY(donorIds.length);

  // Step 4: names for the details list, chunked.
  const votedOutcomeIds = Array.from(latestVote.keys());
  const relevantDonorIds = new Set<string>();
  for (const oid of votedOutcomeIds) {
    for (const e of advocacyMap.get(oid) ?? []) relevantDonorIds.add(e.donorId);
  }

  const donorNameMap = new Map<string, string>();
  const donorArr = Array.from(relevantDonorIds);
  for (let i = 0; i < donorArr.length; i += CHUNK) {
    const { data } = await supabase.from("entities").select("id, name").in("id", donorArr.slice(i, i + CHUNK));
    for (const e of data ?? []) donorNameMap.set(e.id, e.name);
  }
  const outcomeTitleMap = new Map<string, string>();
  for (let i = 0; i < votedOutcomeIds.length; i += CHUNK) {
    const { data } = await supabase.from("policy_outcomes").select("id, title").in("id", votedOutcomeIds.slice(i, i + CHUNK));
    for (const o of data ?? []) outcomeTitleMap.set(o.id, o.title);
  }

  // Step 5: alignment.
  let aligned = 0;
  let total = 0;
  let forPositions = 0;
  let againstPositions = 0;
  const details: QPQResult["details"] = [];

  for (const [outcomeId, vote] of Array.from(latestVote.entries())) {
    // Skip abstentions
    if (vote.vote_position !== "yea" && vote.vote_position !== "nay") continue;

    const advocacy = advocacyMap.get(outcomeId);
    if (!advocacy) continue;

    // Use the most common advocacy position from donors
    // (if multiple donors advocated both for and against, take the majority)
    const forCount = advocacy.filter((a) => a.type === "for").length;
    const againstCount = advocacy.filter((a) => a.type === "against").length;
    forPositions += forCount;
    againstPositions += againstCount;
    const dominantPosition = forCount >= againstCount ? "for" : "against";
    const representativeDonor = advocacy.find((a) => a.type === dominantPosition);

    const isAligned =
      (dominantPosition === "for" && vote.vote_position === "yea") ||
      (dominantPosition === "against" && vote.vote_position === "nay");

    if (isAligned) aligned++;
    total++;

    details.push({
      outcomeId,
      outcomeTitle: outcomeTitleMap.get(outcomeId) || outcomeId,
      votePosition: vote.vote_position,
      donorAdvocacy: dominantPosition,
      donorName: donorNameMap.get(representativeDonor?.donorId || "") || "Unknown donor",
      aligned: isAligned,
    });
  }

  return {
    score: total > 0 ? aligned / total : null,
    alignedVotes: aligned,
    totalTrackable: total,
    donorCount: donorIds.length,
    forPositions,
    againstPositions,
    details,
  };
}
