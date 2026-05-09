// src/lib/queries/featured-story.ts
//
// Server-side query for the homepage Featured Story (Phase 1 P1-T2).
//
// A featured story tells one entity's QPQ pattern in three acts:
//   Act 1 — who they were before the money
//   Act 2 — the money flow (in dollars and donors)
//   Act 3 — what they did with the office
//
// For now we ship Moreno hard-coded. Phase 4 (P4-T1/T2/T3) replaces
// the hard-coded body with a `featured_stories` table the homepage
// reads from.

import { createClient } from "@/lib/supabase/server";

export type FeaturedStory = {
  slug: string;
  subjectName: string;
  subjectId: string;
  hero: string;
  // Act 1 — career before
  act1Headline: string;
  act1Body: string;
  // Act 2 — the money
  act2Headline: string;
  act2Body: string;
  act2BigNumber: string; // e.g. "$40M"
  act2BigNumberLabel: string; // e.g. "from crypto super PACs"
  // Act 3 — what they did with the office
  act3Headline: string;
  act3Body: string;
  act3Bullets: string[];
};

// Bernie Moreno is the inaugural featured story. Hard-coded for now.
const MORENO: Omit<FeaturedStory, "act2BigNumber"> = {
  slug: "bernie-moreno-crypto",
  subjectName: "Bernie Moreno",
  subjectId: "22c4448a-da80-497d-9b61-eff27185b4a2",
  hero: "A Cleveland car dealer became the Senate's crypto referee.",
  act1Headline: "He sold cars. Then he sold blockchain.",
  act1Body:
    "Bernie Moreno built a network of more than a dozen Cleveland car dealerships starting in 2005. In 2018 he founded Champ Titles, a blockchain company that digitizes vehicle titles and registrations. He had no Washington record and no policy resume.",
  act2Headline: "$40 million in industry money buried Sherrod Brown.",
  act2Body:
    "Defend American Jobs, the Fairshake-affiliated super PAC funded by Coinbase, Ripple, and Andreessen Horowitz, spent roughly $40 million on independent expenditures supporting Moreno and attacking Senator Sherrod Brown — the chair of Senate Banking and the strongest crypto skeptic in the chamber. It was the most ever spent by a single industry on one Senate race.",
  act2BigNumberLabel: "from crypto super PACs supporting Moreno",
  act3Headline: "Now he writes their rules.",
  act3Body:
    "Moreno was sworn in January 2025 and assigned to the Senate Banking, Housing, and Urban Affairs Committee — including the new Subcommittee on Digital Assets, which directly oversees the cryptocurrency industry that funded his election.",
  act3Bullets: [
    "Senate Banking, Housing, and Urban Affairs Committee",
    "Banking Subcommittee on Digital Assets",
    "Supports GENIUS Act, CLARITY Act, anti-CBDC bill",
    "Backs the Trump administration's Crypto Strategic Reserve EO",
  ],
};

export async function getFeaturedStory(): Promise<FeaturedStory> {
  const supabase = await createClient();

  // Compute the Act 2 number from live data so it stays accurate.
  // Sum of donations from Defend American Jobs to Moreno (person + campaign cmte).
  const { data: rows } = await supabase
    .from("donations")
    .select("amount")
    .eq("donor_id", "36920a21-cc58-482a-825c-94872cd09538")
    .in("recipient_id", [
      "22c4448a-da80-497d-9b61-eff27185b4a2",
      "0c2c2e46-2f59-4edb-9a53-1702a77a3f0c",
    ]);

  const total = (rows ?? []).reduce(
    (s, r) => s + Number((r as { amount: number | string }).amount),
    0,
  );
  const millions = Math.round(total / 1_000_000);
  const big = millions >= 1 ? `$${millions}M` : `$${total.toLocaleString()}`;

  return {
    ...MORENO,
    act2BigNumber: big,
  };
}
