// src/lib/queries/ie-cycles.ts
// Names the election cycles an independent-expenditure total covers.
//
// IE tiles sum every IE row on file for a set of PACs. The table holds the
// whole 2024 cycle and part of 2026, so a bare "IE supporting candidates"
// figure reads as all-time when it is one cycle, or two cycles added
// together. Pages put this label beside the figure.
//
// Throws on a query error, like the other ISR queries: a thrown error keeps
// the last good page instead of caching a wrong label.

import type { SupabaseClient } from "@supabase/supabase-js";

export function formatIeCycles(cycles: number[]): string | null {
  const sorted = [...new Set(cycles)].sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return `${sorted[0]} cycle only`;
  return `${sorted.slice(0, -1).join(", ")} and ${sorted[sorted.length - 1]} cycles combined`;
}

type Scope = { donorIds: string[] } | { sector: string };

// Cycles present among IE rows spent by the given PACs, or by donors tagged
// with the given sector.
export async function getIeCycleLabel(
  supabase: SupabaseClient,
  scope: Scope,
): Promise<string | null> {
  if ("donorIds" in scope && scope.donorIds.length === 0) return null;

  const cycles: number[] = [];
  // Walk the distinct cycles from the bottom: each query asks for the lowest
  // cycle above the last one found. There are only a handful of cycles.
  let floor = 0;
  for (let i = 0; i < 20; i++) {
    const { data, error } =
      "donorIds" in scope
        ? await supabase
            .from("donations")
            .select("cycle")
            .in("donor_id", scope.donorIds)
            .eq("type", "independent_expenditure")
            .gt("cycle", floor)
            .order("cycle", { ascending: true })
            .limit(1)
        : await supabase
            .from("donations")
            .select("cycle, donor:entities!donations_donor_id_fkey!inner(sectors)")
            .contains("donor.sectors", [scope.sector])
            .eq("type", "independent_expenditure")
            .gt("cycle", floor)
            .order("cycle", { ascending: true })
            .limit(1);
    if (error) throw new Error(`IE cycle lookup failed: ${error.message}`);
    const next = (data?.[0] as { cycle: number | null } | undefined)?.cycle;
    if (!next) break;
    cycles.push(next);
    floor = next;
  }
  return formatIeCycles(cycles);
}
