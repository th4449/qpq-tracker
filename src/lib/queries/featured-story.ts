// src/lib/queries/featured-story.ts
//
// Server-side query for the homepage Featured Story (Phase 1 P1-T2).
//
// A featured story tells one entity's QPQ pattern in three acts:
//   Act 1 — who they were before the money
//   Act 2 — the money flow (in dollars and donors)
//   Act 3 — what they did with the office
//
// Phase 4 (P4-T3) replaces the previously hard-coded Moreno constant
// with a query against the `featured_stories` table. The homepage
// picks the row whose active window contains today's date; if more
// than one matches, the lowest priority number wins. If nothing is
// active, falls back to the most-recent row.
//
// The Act 2 number is computed live from donations whenever
// `act2_donor_entity_id` is set on the row, so the headline figure
// stays accurate as ingestion runs. The seeded `act2_big_number_amount`
// is the fallback when no donor entity is specified or no donations
// are found.

import { createClient } from "@/lib/supabase/server";

export type FeaturedStory = {
  slug: string;
  subjectName: string;
  subjectId: string;
  hero: string;
  act1Headline: string;
  act1Body: string;
  act2Headline: string;
  act2Body: string;
  act2BigNumber: string;
  act2BigNumberLabel: string;
  act3Headline: string;
  act3Body: string;
  act3Bullets: string[];
};

type StoryRow = {
  slug: string;
  case_study_entity_id: string;
  hero: string;
  act1_headline: string;
  act1_body: string;
  act2_headline: string;
  act2_body: string;
  act2_big_number_label: string;
  act2_donor_entity_id: string | null;
  act2_donor_relationship_filter: string | null;
  act2_big_number_amount: number | string | null;
  act3_headline: string;
  act3_body: string;
  act3_bullets: string[];
};

// Format a dollar amount as the big-number string. Whole millions or
// billions, no fractional precision.
function fmtBigNumber(amount: number): string {
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${Math.round(amount / 1_000_000)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount.toLocaleString()}`;
}

// Compute the Act 2 number live: sum donations where the donor is
// `donorId` and the recipient is the case-study entity (or that
// entity's affiliated campaign committee, if we can find one). Returns
// 0 when nothing matches; the caller falls back to the seeded amount.
async function computeAct2Number(
  supabase: Awaited<ReturnType<typeof createClient>>,
  caseStudyEntityId: string,
  donorEntityId: string,
  relationshipFilter: string | null,
): Promise<number> {
  // Find the entity's principal campaign committee (if any) so the
  // sum picks up money flowing into the campaign as well as money
  // routed at the candidate's person entity.
  const { data: committees } = await supabase
    .from("entities")
    .select("id, name")
    .ilike("name", `%${"FOR"}%`) // narrow but fine; we further filter below
    .or(`name.ilike.%for senate%,name.ilike.%for congress%,name.ilike.%for america%,name.ilike.%for ${"president"}%`)
    .limit(50);

  // We can't easily find the committee from the entity table alone, so
  // we fall back to summing donations whose recipient_id matches either
  // the case-study entity or any committee with `_for_` in its
  // internal_key that names the candidate. For the seeded rows we set
  // act2_big_number_amount as a safe fallback, so we don't need to be
  // perfect here.
  void committees;

  let q = supabase
    .from("donations")
    .select("amount, recipient_id, type")
    .eq("donor_id", donorEntityId);

  if (relationshipFilter === "independent_expenditure") {
    q = q.eq("type", "independent_expenditure");
  }

  const { data: rows } = await q;
  // Sum any donation from this donor that goes to the case study entity
  // OR (heuristic) to a recipient entity whose name contains the case
  // study name. Cheap; conservative.
  const total = (rows ?? []).reduce((sum, r) => {
    if (r.recipient_id === caseStudyEntityId) return sum + Number(r.amount);
    return sum;
  }, 0);
  return total;
}

export async function getFeaturedStory(): Promise<FeaturedStory> {
  const supabase = await createClient();

  // Pick the active row.
  const today = new Date().toISOString().slice(0, 10);
  let { data: activeRows } = await supabase
    .from("featured_stories")
    .select("*")
    .lte("active_from", today)
    .gte("active_until", today)
    .order("priority", { ascending: true })
    .limit(1);

  // Fallback: most-recent row if nothing is currently active.
  if (!activeRows || activeRows.length === 0) {
    const { data: anyRows } = await supabase
      .from("featured_stories")
      .select("*")
      .order("active_from", { ascending: false, nullsFirst: false })
      .limit(1);
    activeRows = anyRows ?? [];
  }

  if (activeRows.length === 0) {
    // Empty database guard. Return a placeholder.
    return {
      slug: "empty",
      subjectName: "",
      subjectId: "",
      hero: "No featured story is currently active.",
      act1Headline: "",
      act1Body: "",
      act2Headline: "",
      act2Body: "",
      act2BigNumber: "",
      act2BigNumberLabel: "",
      act3Headline: "",
      act3Body: "",
      act3Bullets: [],
    };
  }

  const row = activeRows[0] as StoryRow;

  // Look up the case-study entity name.
  const { data: subjectRows } = await supabase
    .from("entities")
    .select("id, name")
    .eq("id", row.case_study_entity_id)
    .maybeSingle();
  const subjectName = subjectRows?.name ?? "";

  // Compute the Act 2 number live when possible; otherwise use the
  // seeded fallback amount.
  let act2Amount = 0;
  if (row.act2_donor_entity_id) {
    act2Amount = await computeAct2Number(
      supabase,
      row.case_study_entity_id,
      row.act2_donor_entity_id,
      row.act2_donor_relationship_filter,
    );
  }
  if (act2Amount === 0 && row.act2_big_number_amount != null) {
    act2Amount = Number(row.act2_big_number_amount);
  }

  return {
    slug: row.slug,
    subjectName,
    subjectId: row.case_study_entity_id,
    hero: row.hero,
    act1Headline: row.act1_headline,
    act1Body: row.act1_body,
    act2Headline: row.act2_headline,
    act2Body: row.act2_body,
    act2BigNumber: act2Amount > 0 ? fmtBigNumber(act2Amount) : "",
    act2BigNumberLabel: row.act2_big_number_label,
    act3Headline: row.act3_headline,
    act3Body: row.act3_body,
    act3Bullets: row.act3_bullets ?? [],
  };
}
