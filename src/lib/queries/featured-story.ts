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
// active, nothing is rendered. (Until 2026-10-23 it fell back to the
// most recent expired row, which put the unreviewed Koch story, with its
// unsourced "$50 million" and its 2025 CRA repeal dated "2024", on the
// homepage after its window closed.)
//
// The Act 2 number is computed live from itemized donations whenever
// `act2_donor_entity_id` is set on the row, so the headline figure
// stays accurate as ingestion runs. There is deliberately NO fallback to
// the seeded `act2_big_number_amount` (2026-10-23 accuracy audit): a
// dollar figure the homepage shows must be a sum of itemized records the
// reader can click through to, not a number typed into a row. When no
// donor entity is set, or nothing matches, the callout is not rendered.

import { createPublicClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";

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

type DonationRow = {
  id: string;
  amount: number | string;
  type: string;
  metadata: Record<string, unknown> | null;
};

function flagged(m: Record<string, unknown>, key: string): boolean {
  const v = m[key];
  return v === true || v === "true";
}

// Compute the Act 2 number live: sum itemized donations whose donor is
// `donorId` and whose recipient is the case-study entity. Applies the
// site's standard exclusions (conduit memos, self-transfers, unverified
// name matches, quarantined and superseded rows) and never counts an
// independent expenditure made AGAINST the entity (support_oppose = 'O')
// as support for it. Reads through fetchAll so a donor with more than
// 1,000 rows is not silently truncated by PostgREST. Returns 0 when
// nothing matches; the caller then renders no callout.
async function computeAct2Number(
  supabase: ReturnType<typeof createPublicClient>,
  caseStudyEntityId: string,
  donorEntityId: string,
  relationshipFilter: string | null,
): Promise<number> {
  let q = supabase
    .from("donations")
    .select("id, amount, type, metadata")
    .eq("donor_id", donorEntityId)
    .eq("recipient_id", caseStudyEntityId);

  if (relationshipFilter === "independent_expenditure") {
    q = q.eq("type", "independent_expenditure");
  }

  let rows: DonationRow[];
  try {
    ({ data: rows } = await fetchAll<DonationRow>(q, { idColumn: "id" }));
  } catch {
    // A short or failed read must not surface a partial sum as a headline.
    return 0;
  }

  return rows.reduce((sum, r) => {
    const m = r.metadata ?? {};
    if (flagged(m, "is_conduit_memo")) return sum;
    if (flagged(m, "self_transfer")) return sum;
    if (flagged(m, "unverified_name_match")) return sum;
    if (flagged(m, "quarantined")) return sum;
    if (m.superseded_filing != null) return sum;
    if (r.type === "independent_expenditure" && m.support_oppose === "O") return sum;
    return sum + Number(r.amount);
  }, 0);
}

export async function getFeaturedStory(): Promise<FeaturedStory | null> {
  const supabase = createPublicClient();

  // Pick the active row.
  const today = new Date().toISOString().slice(0, 10);
  const { data: activeRows } = await supabase
    .from("featured_stories")
    .select("*")
    .lte("active_from", today)
    .gte("active_until", today)
    .order("priority", { ascending: true })
    .limit(1);

  // No active story: render nothing rather than an expired, unreviewed one.
  if (!activeRows || activeRows.length === 0) return null;

  const row = activeRows[0] as StoryRow;

  // Look up the case-study entity name.
  const { data: subjectRows } = await supabase
    .from("entities")
    .select("id, name")
    .eq("id", row.case_study_entity_id)
    .maybeSingle();
  const subjectName = subjectRows?.name ?? "";

  // Compute the Act 2 number live from itemized rows. No fallback to the
  // seeded `act2_big_number_amount` (see header): the rows seeded with
  // $25,000,000 (Adelson) and $50,000,000 (Koch) have no donor entity and
  // no itemized basis, so their callouts stay hidden until they do.
  const act2Amount = row.act2_donor_entity_id
    ? await computeAct2Number(
        supabase,
        row.case_study_entity_id,
        row.act2_donor_entity_id,
        row.act2_donor_relationship_filter,
      )
    : 0;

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
