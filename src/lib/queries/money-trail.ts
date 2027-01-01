// src/lib/queries/money-trail.ts
//
// Server-side query that builds the Money Trail for a single entity.
// The Money Trail is the entity-page replacement for the eight stat
// tiles we used to render — instead of disconnected numbers, it tells
// the QPQ story as a sequence of joined rows:
//
//   donor — gave $X — to recipient — who voted YES on outcome W
//   (which donor advocated for) → ✓ aligned
//
// For the entity passed in, we look at three legs:
//
//   1. Donations involving the entity (as donor or recipient).
//   2. For each counterparty, advocacy relationships pointing to a
//      policy_outcome (what the counterparty was lobbying for or
//      against).
//   3. The counterparty's vote on that outcome, if a vote exists.
//
// Trail rows are scored by a strength heuristic and the top N are
// returned. If the entity has no direct money flow (e.g. Champ Titles,
// a private company that doesn't appear in any donation), the function
// falls back to following one-hop relationships and showing the trail
// of related entities (e.g. the founder's trail).

import { createServiceClient } from "@/lib/supabase/server";
import { isInferredStanceEdge } from "@/lib/queries/policy-events";

// "named": an independent expenditure or electioneering ad that names the
// entity as the candidate. Outside groups pay that money to vendors; none of
// it reaches the candidate, so it is never "received". Until 2026-11-23 every
// row where the entity was the recipient counted as "received", and Kamala
// Harris's page read "How money flowed to Kamala Harris $203.7M" over fifteen
// MAGA Inc expenditures opposing her.
export type Direction = "given" | "received" | "named" | "via_relation";

// The entity page asks for this many trail rows. The header compares the rows
// it got with this number to know whether its figure is a slice.
export const MONEY_TRAIL_ROW_LIMIT = 15;

export type Alignment =
  | "aligned"          // recipient vote matched donor's advocacy position
  | "contradiction"    // recipient vote went against donor's advocacy
  | "no-vote"          // donor advocated but recipient never voted
  | "no-stated-position"; // donation exists but no advocacy/vote pair

// Order of the gift and the vote it is compared with. A gift that follows the
// vote cannot have preceded it, so the page must not call the pair "aligned"
// without saying so (audit finding 9).
export type GiftVoteTiming = "gift-before-vote" | "gift-after-vote" | "unknown";

// Step 1 reads the largest N donations touching the entity, by amount. The
// component labels its header as that slice, not as a total.
export const MONEY_TRAIL_DONATION_LIMIT = 150;

export type MoneyTrailRow = {
  // The two entities in the donation leg.
  donor: { id: string; name: string; type: string };
  recipient: { id: string; name: string; type: string };
  // Money leg.
  amount: number;
  donationDate: string | null;
  donationType: string | null; // 'pac' | 'individual' | 'independent_expenditure' | 'party'
  supportOppose: "S" | "O" | null; // FEC support/oppose indicator for independent expenditures
  direction: Direction;        // relative to the entity passed in
  // Outcome leg (optional).
  outcome?: { id: string; title: string; type: string; status: string };
  donorPosition?: "advocated_for" | "opposed" | null;
  recipientVotePosition?: string | null; // "YES" | "NO" | "PRESENT" | "NOT_VOTING"
  recipientVoteDate?: string | null;
  alignment: Alignment;
  timing: GiftVoteTiming;
  // For sorting.
  trailStrength: number;
};

const ALIGNMENT_WEIGHT: Record<Alignment, number> = {
  aligned: 1.0,
  contradiction: 0.7,        // contradictions are interesting too
  "no-vote": 0.3,
  "no-stated-position": 0.0,
};

const STATUS_WEIGHT: Record<string, number> = {
  enacted: 1.0,
  passed: 0.85,
  introduced: 0.5,
  proposed: 0.4,
  failed: 0.6,
  dismissed: 0.4,
  pending: 0.5,
};

// Normalise a vote position string from the votes table into
// YES/NO/etc. The schema uses text and contributors have used a few
// different conventions.
function normaliseVote(v: string | null | undefined): string | null {
  if (!v) return null;
  const u = v.trim().toUpperCase();
  if (u === "YEA" || u === "AYE" || u === "YES" || u === "Y") return "YES";
  if (u === "NAY" || u === "NO" || u === "N") return "NO";
  if (u === "PRESENT") return "PRESENT";
  if (u.includes("NOT")) return "NOT_VOTING";
  return u;
}

// First day of the two-year Congress (or biennial session) that contains a
// date: January 3 of the odd year on or before it. Federal bills die at the
// end of their Congress, so a gift dated before this day predates the bill.
export function bienniumStart(isoDate: string): string {
  const y = Number(isoDate.slice(0, 4));
  const start = y % 2 === 1 ? y : y - 1;
  return `${start}-01-03`;
}

// Given a donor's advocacy position and a recipient's vote, return the
// alignment classification.
function classifyAlignment(
  donorPosition: "advocated_for" | "opposed" | null,
  recipientVote: string | null,
): Alignment {
  if (!donorPosition) return "no-stated-position";
  if (!recipientVote) return "no-vote";
  if (donorPosition === "advocated_for" && recipientVote === "YES") return "aligned";
  if (donorPosition === "opposed" && recipientVote === "NO") return "aligned";
  return "contradiction";
}

// Did the gift precede the vote? Both are ISO dates; a missing date is
// "unknown", never assumed.
function classifyTiming(donationDate: string | null, voteDate: string | null): GiftVoteTiming {
  if (!donationDate || !voteDate) return "unknown";
  return donationDate <= voteDate ? "gift-before-vote" : "gift-after-vote";
}

// Compute a 0-100 strength score that combines money, alignment, and
// outcome status. Used to sort the top N rows.
function computeStrength(row: Omit<MoneyTrailRow, "trailStrength">): number {
  const moneyScore = Math.min(row.amount / 1_000_000, 50); // $50M caps to 50pts
  const alignmentScore = ALIGNMENT_WEIGHT[row.alignment] * 30;
  const statusScore = row.outcome
    ? (STATUS_WEIGHT[row.outcome.status] ?? 0.4) * 20
    : 0;
  return moneyScore + alignmentScore + statusScore;
}


// Public API. Returns up to `limit` trail rows for the given entity.
export async function getMoneyTrail(
  entityId: string,
  limit = 5,
  depth = 0,
): Promise<MoneyTrailRow[]> {
  const supabase = createServiceClient();

  // Step 1 — pull every donation that touches the entity.
  //
  // Flag guards, matching migration 145's aggregate guards: conduit memo
  // annotations are not gifts (134); a row whose GIVER is a bare name match
  // must not narrate a legislator directing money (144); a row whose
  // RECIPIENT is a bare name match must not narrate money flowing to a
  // private donor (150). PostgREST `neq` on an absent jsonb key evaluates
  // NULL and would drop every unflagged row, so each guard is an explicit
  // is-null-or-neq.
  const { data: rawDonations } = await supabase
    .from("donations")
    .select("id, donor_id, recipient_id, amount, date, type, metadata")
    .or(`donor_id.eq.${entityId},recipient_id.eq.${entityId}`)
    .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
    .or("metadata->>unverified_name_match.is.null,metadata->>unverified_name_match.neq.true")
    .or("metadata->>unverified_recipient_match.is.null,metadata->>unverified_recipient_match.neq.true")
    // Standard exclusions (COMMON-FIX-RULES): self-transfers, quarantined
    // rows and superseded filings are not gifts either.
    .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
    .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
    .is("metadata->>superseded_filing", null)
    .order("amount", { ascending: false })
    .limit(MONEY_TRAIL_DONATION_LIMIT);

  const donations = rawDonations ?? [];
  if (donations.length === 0) {
    // Fallback: this entity isn't in any donation. Try to follow one
    // hop through relationships and show the related entity's trail
    // in summary form. This is what makes Champ Titles' page useful
    // even though Champ Titles itself never donated.
    //
    // ONE hop only. A related entity that also has no donations must
    // return empty rather than fall back again: duplicate-entity pairs
    // linked to each other (e.g. two "American Cancer Society Cancer
    // Action Network" rows joined by employed_by) recursed A->B->A->...
    // forever, and because the repeated fetches resolve from the
    // per-render cache, the loop starves the event loop so not even
    // the caller's setTimeout guard fires — the whole page 504s.
    if (depth >= 1) return [];
    return getRelatedEntityTrail(entityId, limit);
  }

  // Build the set of counterparties so we can fetch their names + advocacy
  // positions in one round-trip.
  const counterpartyIds = new Set<string>();
  for (const d of donations) {
    counterpartyIds.add(d.donor_id);
    counterpartyIds.add(d.recipient_id);
  }
  const counterpartyArr = Array.from(counterpartyIds);

  const { data: entityRows } = await supabase
    .from("entities")
    .select("id, name, type")
    .in("id", counterpartyArr);

  const entityMap = new Map<string, { id: string; name: string; type: string }>();
  for (const e of entityRows ?? []) entityMap.set(e.id, e);

  // Step 2 — pull advocacy relationships for every counterparty.
  // We care about source_entity_id IN counterparties AND
  // target_outcome_id IS NOT NULL.
  //
  // lobbied_for is NOT a position: an LDA filing says the client lobbied ON
  // the bill, not which way, so it cannot make a vote "aligned". And edges
  // the ingest inferred from donations ("Inferred from PAC donations to
  // candidates who voted ...", 2,069 rows) are dropped: scoring a vote
  // against a position that was derived from the same donation is circular
  // (audit finding 7).
  const { data: rawAdvocacy } = await supabase
    .from("relationships")
    .select("source_entity_id, target_outcome_id, relationship_type, metadata, date")
    .in("source_entity_id", counterpartyArr)
    .not("target_outcome_id", "is", null)
    .in("relationship_type", ["advocated_for", "opposed", "advocated_against"]);

  // Normalise to { source -> [(outcome_id, position)] }.
  const advocacyMap = new Map<string, { outcomeId: string; position: "advocated_for" | "opposed"; date: string | null }[]>();
  for (const r of rawAdvocacy ?? []) {
    if (isInferredStanceEdge(r.metadata)) continue;
    const pos: "advocated_for" | "opposed" =
      r.relationship_type === "opposed" || r.relationship_type === "advocated_against"
        ? "opposed"
        : "advocated_for";
    if (!advocacyMap.has(r.source_entity_id)) advocacyMap.set(r.source_entity_id, []);
    advocacyMap.get(r.source_entity_id)!.push({ outcomeId: r.target_outcome_id, position: pos, date: r.date ?? null });
  }

  const allOutcomeIds = new Set<string>();
  advocacyMap.forEach((list) => {
    for (const a of list) allOutcomeIds.add(a.outcomeId);
  });

  // Step 3 — fetch outcomes (we need title + status).
  const { data: rawOutcomes } = allOutcomeIds.size > 0
    ? await supabase.from("policy_outcomes").select("id, title, type, status").in("id", Array.from(allOutcomeIds))
    : { data: [] };
  const outcomeMap = new Map<string, { id: string; title: string; type: string; status: string }>();
  for (const o of rawOutcomes ?? []) outcomeMap.set(o.id, o);

  // Step 4 — fetch votes by every counterparty on every outcome we
  // care about. The votes table joins members (legislators) to outcomes.
  const { data: rawVotes } = allOutcomeIds.size > 0
    ? await supabase
        .from("votes")
        .select("member_entity_id, outcome_id, vote_position, vote_date")
        .in("member_entity_id", counterpartyArr)
        .in("outcome_id", Array.from(allOutcomeIds))
    : { data: [] };
  // A member can vote on an outcome more than once (amendments, passage).
  // Keep the latest roll, which matches the bill page's decisive roll.
  const voteMap = new Map<string, { position: string; date: string | null }>();
  for (const v of rawVotes ?? []) {
    const key = `${v.member_entity_id}:${v.outcome_id}`;
    const cur = voteMap.get(key);
    if (!cur || (v.vote_date ?? "") > (cur.date ?? "")) {
      voteMap.set(key, { position: v.vote_position, date: v.vote_date ?? null });
    }
  }

  // Step 5 — assemble trail rows: ONE row per donation. For each donation,
  // look up the donor's advocacy positions and the recipient's vote on each;
  // keep the best-matching outcome (aligned > contradiction > no-vote). The
  // earlier version emitted one row per donation/outcome pair, so a donor
  // with two advocacy edges had every gift counted twice (Coinbase ->
  // Fairshake: 4 gifts of $68.5M rendered as $137.0M across 8; audit
  // finding 8).
  const rows: MoneyTrailRow[] = [];
  const ALIGNMENT_RANK: Record<Alignment, number> = {
    aligned: 4,
    contradiction: 3,
    "no-vote": 2,
    "no-stated-position": 1,
  };

  for (const d of donations) {
    const donor = entityMap.get(d.donor_id);
    const recipient = entityMap.get(d.recipient_id);
    if (!donor || !recipient) continue;

    const isOutsideSpending =
      d.type === "independent_expenditure" || d.type === "electioneering_communication";
    const direction: Direction =
      d.donor_id === entityId ? "given" : isOutsideSpending ? "named" : "received";

    const advocacyList = advocacyMap.get(d.donor_id) ?? [];

    if (advocacyList.length === 0) {
      // Donation exists but the donor has no recorded advocacy on any
      // outcome. Emit one row with no outcome leg.
      // Extract FEC support/oppose indicator from donation metadata.
      // Independent expenditures OPPOSING a candidate must not be
      // rendered as "supporting" — this is a credibility invariant.
      const meta = (d as Record<string, unknown>).metadata as Record<string, unknown> | null;
      const supOpp = (meta?.support_oppose === "S" || meta?.support_oppose === "O")
        ? (meta.support_oppose as "S" | "O")
        : null;

      const base = {
        donor,
        recipient,
        amount: Number(d.amount),
        donationDate: d.date,
        donationType: d.type,
        supportOppose: supOpp,
        direction,
        donorPosition: null,
        recipientVotePosition: null,
        alignment: "no-stated-position" as Alignment,
        timing: "unknown" as GiftVoteTiming,
      };
      rows.push({ ...base, trailStrength: computeStrength(base) });
      continue;
    }

    // Extract FEC support/oppose indicator from donation metadata.
    const meta = (d as Record<string, unknown>).metadata as Record<string, unknown> | null;
    const supOpp = (meta?.support_oppose === "S" || meta?.support_oppose === "O")
      ? (meta.support_oppose as "S" | "O")
      : null;

    let best: Omit<MoneyTrailRow, "trailStrength"> | null = null;
    // Only a person can cast a vote. A gift to a PAC, party or company is
    // never paired with a bill: "no recorded vote" beside a super PAC said
    // nothing, and it set a 2023 gift next to a 2025 bill (audit 2026-12-08,
    // Moreno -> MAGA Inc).
    const recipientCanVote = recipient.type === "person";
    for (const a of recipientCanVote ? advocacyList : []) {
      const outcome = outcomeMap.get(a.outcomeId);
      if (!outcome) continue;
      const vote = voteMap.get(`${d.recipient_id}:${a.outcomeId}`);
      // A gift made before the two-year Congress or session in which the
      // bill was voted on (or, with no vote, in which the position was
      // recorded) predates the bill, so it is not set beside it.
      const reference = vote?.date ?? a.date;
      if (d.date && reference && d.date < bienniumStart(reference)) continue;
      const recipientVote = normaliseVote(vote?.position ?? null);
      const alignment = classifyAlignment(a.position, recipientVote);
      const candidate = {
        donor,
        recipient,
        amount: Number(d.amount),
        donationDate: d.date,
        donationType: d.type,
        supportOppose: supOpp,
        direction,
        outcome,
        donorPosition: a.position,
        recipientVotePosition: recipientVote,
        recipientVoteDate: vote?.date ?? null,
        alignment,
        timing: recipientVote ? classifyTiming(d.date, vote?.date ?? null) : ("unknown" as GiftVoteTiming),
      };
      if (
        !best ||
        ALIGNMENT_RANK[candidate.alignment] > ALIGNMENT_RANK[best.alignment] ||
        (ALIGNMENT_RANK[candidate.alignment] === ALIGNMENT_RANK[best.alignment] &&
          (STATUS_WEIGHT[outcome.status] ?? 0.4) > (STATUS_WEIGHT[best.outcome?.status ?? ""] ?? 0.4))
      ) {
        best = candidate;
      }
    }
    if (!best) {
      // No pairing survived: the recipient cannot vote, the gift predates
      // the bill, or the advocacy edges point at outcomes that no longer exist.
      const base = {
        donor,
        recipient,
        amount: Number(d.amount),
        donationDate: d.date,
        donationType: d.type,
        supportOppose: supOpp,
        direction,
        donorPosition: null,
        recipientVotePosition: null,
        alignment: "no-stated-position" as Alignment,
        timing: "unknown" as GiftVoteTiming,
      };
      rows.push({ ...base, trailStrength: computeStrength(base) });
      continue;
    }
    rows.push({ ...best, trailStrength: computeStrength(best) });
  }

  // Each donation id now yields exactly one row, so no cross-row dedup is
  // needed; two genuinely separate gifts of the same amount both stay.
  rows.sort((a, b) => b.trailStrength - a.trailStrength);
  return rows.slice(0, limit);
}


// Fallback path for entities with no direct money flow. We follow one
// hop through relationships (e.g. Champ Titles → founded_by → Bernie
// Moreno) and return the related entity's trail. This makes profiles
// like Champ Titles useful even though the company itself isn't a donor.
//
// We restrict candidates to "strong" relationship types that indicate a
// genuine organisational or personal connection (founded, employed_by,
// subsidiary_of, etc.) rather than loose advocacy links that produce
// irrelevant trails (e.g. A16Z showing defense PAC money because a
// lobbying firm they share also lobbied for Boeing).
async function getRelatedEntityTrail(
  entityId: string,
  limit: number,
): Promise<MoneyTrailRow[]> {
  const supabase = createServiceClient();

  // Only follow strong ownership / employment / structural links, not
  // loose advocacy connections that produce misleading results.
  const strongRelTypes = [
    "founded",
    "co_founded",
    "employed_by",
    "subsidiary_of",
    "parent_of",
    "acquired",
    "merged_with",
    "board_member",
    "appointed",
    "controls",
    "affiliated_with",
  ];

  const { data: outRels } = await supabase
    .from("relationships")
    .select("target_entity_id, relationship_type")
    .eq("source_entity_id", entityId)
    .not("target_entity_id", "is", null)
    .in("relationship_type", strongRelTypes)
    .limit(10);

  const { data: inRels } = await supabase
    .from("relationships")
    .select("source_entity_id, relationship_type")
    .eq("target_entity_id", entityId)
    .in("relationship_type", strongRelTypes)
    .limit(10);

  // Candidate related entity IDs.
  const candidates = new Set<string>();
  for (const r of outRels ?? []) if (r.target_entity_id) candidates.add(r.target_entity_id);
  for (const r of inRels ?? []) if (r.source_entity_id) candidates.add(r.source_entity_id);
  candidates.delete(entityId);

  if (candidates.size === 0) return [];

  // Compute money trails for each candidate and pick the strongest.
  // Mark them as via_relation so the UI can label them as indirect.
  const results: MoneyTrailRow[] = [];
  for (const candidateId of Array.from(candidates).slice(0, 5)) {
    const trail = await getMoneyTrail(candidateId, 2, 1);
    // Mark direction as via_relation so the component knows these are
    // indirect trails reached through a relationship hop.
    for (const row of trail) {
      row.direction = "via_relation";
    }
    results.push(...trail);
    if (results.length >= limit) break;
  }

  // Each related entity's trail already holds one row per donation; two
  // related entities can share a donation (donor and recipient both related),
  // so dedup by donor, recipient, amount and date.
  const seen = new Set<string>();
  const deduped = results.filter((r) => {
    const key = `${r.donor.id}:${r.recipient.id}:${r.amount}:${r.donationDate ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  deduped.sort((a, b) => b.trailStrength - a.trailStrength);
  return deduped.slice(0, limit);
}
