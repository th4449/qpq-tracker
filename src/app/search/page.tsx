// src/app/search/page.tsx
// Full-text search across entities and policy outcomes.
// Uses the pg_trgm trigram index on entities.name for fuzzy matching.
// Search query comes from URL params so results are server-rendered.

import { TYPE_LABELS as OUTCOME_TYPE_LABELS, statusLabel } from "@/lib/outcome-labels";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { SearchInput } from "@/components/search/SearchInput";
import { TYPE_COLORS, TYPE_LABELS } from "@/lib/entity-display";
import { faraCountryHref, getFaraCountry } from "@/lib/queries/fara";

// Human-readable sector names (matches slugs used in entities.sectors)
const SECTOR_LABELS: Record<string, string> = {
  crypto: "Crypto / Digital Assets",
  israel_lobby: "Israel Lobby",
  energy_fossil_fuels: "Energy / Fossil Fuels",
  defense: "Defense / Military-Industrial",
  pharmaceuticals: "Pharmaceuticals",
  insider_trading: "Stock Trading / Insider",
  fara: "Foreign Influence (FARA)",
  tech_ai: "Tech / AI",
  finance_banking: "Finance / Banking",
  sugar: "Sugar",
  corn: "Corn / Ethanol",
  utilities: "Electric Utilities",
  insurance: "Insurance / Health Plans",
};

export const metadata = {
  title: "Look up political donors, PACs and candidates",
  description:
    "Look up political donors, PACs, candidates, bills and policy outcomes in the free, nonpartisan QPQ Tracker database.",
};

// Shown under an empty search box so a first-time visitor has somewhere to
// start. Each name returns results in the live database.
const EXAMPLE_SEARCHES = ["Pfizer", "Lockheed Martin", "Fairshake"];

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sector?: string; type?: string }>;
}) {
  const { q, sector, type } = await searchParams;
  const query = (q ?? "").trim();
  const sectorFilter = sector && SECTOR_LABELS[sector] ? sector : null;
  const supabase = createServiceClient();

  // The leaderboard once linked each FARA country here as
  // /search?q=GERMANY, FEDERAL REPUBLIC OF&type=fara. That searched entity
  // names for a country label and found nothing. Those addresses are still
  // in search engines and crawlers, so send them to the country's page,
  // which also resolves a variant label to its country (Germany).
  if (type === "fara" && query.length >= 2) {
    const country = await getFaraCountry(supabase, query.toUpperCase()).catch(() => null);
    if (country) permanentRedirect(faraCountryHref(country.country));
  }

  // PostgREST .or() uses commas and parens as syntax, so strip them from
  // user input before embedding it in the filter expression.
  const likeQuery = `%${query.replace(/[,()]/g, " ")}%`;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let entities: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let outcomes: any[] = [];

  // When a sector filter is active, show all entities in that sector
  // (no text query required). When only a text query is provided,
  // search across all entities by name.
  if (sectorFilter) {
    // Supabase .contains checks if the sectors JSONB array includes the slug
    let entityQuery = supabase
      .from("entities")
      .select("id, name, type, description, sectors")
      .contains("sectors", [sectorFilter])
      .order("name")
      .limit(200);

    // Optionally narrow by text search within the sector
    if (query.length >= 2) {
      entityQuery = entityQuery.ilike("name", `%${query}%`);
    }

    const { data: entityResults } = await entityQuery;
    entities = entityResults ?? [];

    let outcomeQuery = supabase
      .from("policy_outcomes")
      .select("id, title, type, status, date")
      .contains("sectors", [sectorFilter])
      .order("title")
      .limit(50);

    if (query.length >= 2) {
      outcomeQuery = outcomeQuery.or(`title.ilike.${likeQuery},description.ilike.${likeQuery}`);
    }

    const { data: outcomeResults } = await outcomeQuery;
    outcomes = outcomeResults ?? [];
  } else if (query.length >= 2) {
    const { data: entityResults } = await supabase
      .from("entities")
      .select("id, name, type, description, sectors")
      .ilike("name", `%${query}%`)
      .order("name")
      .limit(50);
    entities = entityResults ?? [];

    const { data: outcomeResults } = await supabase
      .from("policy_outcomes")
      .select("id, title, type, status, date")
      .or(`title.ilike.${likeQuery},description.ilike.${likeQuery}`)
      .order("title")
      .limit(20);
    outcomes = outcomeResults ?? [];
  }

  const totalResults = entities.length + outcomes.length;

  // Log the search server-side for the daily traffic report (migration
  // 148). No user identifiers — term, sector, counts, timestamp only.
  // Fire-and-forget: a logging failure must never break search.
  if (query.length >= 2 || sectorFilter) {
    supabase
      .from("search_queries")
      .insert({
        query: query || null,
        sector: sectorFilter,
        entity_results: entities.length,
        outcome_results: outcomes.length,
      })
      .then(() => {}, () => {});
  }

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
        {sectorFilter ? `${SECTOR_LABELS[sectorFilter]}` : "Look up political donors, PACs and candidates"}
      </h1>
      <p className="text-[14px] text-[#64748B] mb-6">
        {sectorFilter
          ? `All entities and policy outcomes in the ${SECTOR_LABELS[sectorFilter]} sector.`
          : "Find entities, bills, and policy outcomes in the QPQ Tracker database."}
      </p>

      {/* Sector back-link when browsing a sector */}
      {sectorFilter && (
        <Link
          href="/sectors"
          className="inline-block text-sm text-[#2563EB] hover:text-[#1A3656] mb-4"
        >
          &larr; Back to all sectors
        </Link>
      )}

      <SearchInput initialQuery={query} examples={sectorFilter ? undefined : EXAMPLE_SEARCHES} />

      {/* Says in plain words what a lookup returns. The page was otherwise a
          heading and a box, too little text for a first-time visitor or for
          an ad reviewer's language check. */}
      {!sectorFilter && query.length < 2 && (
        <p className="mt-6 text-[14px] leading-[1.6] text-[#64748B] max-w-2xl">
          Type a name to see what the tracker holds on a donor, a company, a
          PAC, a candidate or a bill. Profiles show tracked political
          contributions, lobbying and the votes and rules that followed, with
          links to the public filings.
        </p>
      )}

      {(sectorFilter || query.length >= 2) && (
        <div className="mt-6">
          <p className="text-[13px] text-[#64748B] mb-4">
            {totalResults} result{totalResults !== 1 ? "s" : ""}
            {query.length >= 2 ? ` for \u201C${query}\u201D` : ""}
            {sectorFilter ? ` in ${SECTOR_LABELS[sectorFilter]}` : ""}
          </p>

          {entities.length > 0 && (
            <section className="mb-8">
              <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3 pb-2 border-b border-[#D9DEE4]">
                Entities ({entities.length})
              </h2>
              <div className="space-y-2">
                {entities.map((e) => (
                  <Link
                    key={e.id}
                    href={`/entity/${e.id}`}
                    prefetch={false}
                    className="block bg-white border border-[#D9DEE4] rounded px-4 py-3 hover:border-[#1A3656]/40 transition-colors shadow-sm"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-[#10132A]">{e.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_COLORS[e.type] || "bg-[#F5F7FA] text-[#10132A]"}`}>
                        {TYPE_LABELS[e.type] || e.type}
                      </span>
                      {((e.sectors as string[]) ?? []).map((s: string) => (
                        <span key={s} className="text-[10px] bg-[#F5F7FA] text-[#64748B] px-1.5 py-0.5 rounded">
                          {s}
                        </span>
                      ))}
                    </div>
                    {e.description && (
                      <p className="text-[13px] text-[#64748B] truncate">{e.description}</p>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {outcomes.length > 0 && (
            <section className="mb-8">
              <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3 pb-2 border-b border-[#D9DEE4]">
                Bills and Policy Outcomes ({outcomes.length})
              </h2>
              <div className="space-y-2">
                {outcomes.map((o) => (
                  <Link
                    key={o.id}
                    href={`/bill/${o.id}`}
                    prefetch={false}
                    className="block bg-white border border-[#D9DEE4] rounded px-4 py-3 shadow-sm hover:border-[#1A3656]/40 transition-colors"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-[#10132A]">{o.title}</span>
                      {o.status && (
                        <span className="text-xs bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full font-medium">
                          {statusLabel(o.status, o.type)}
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-[#64748B]">
                      {o.type ? (OUTCOME_TYPE_LABELS[o.type] ?? o.type) : ""}
                      {o.date ? ` \u00B7 ${new Date(o.date).toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" })}` : ""}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {totalResults === 0 && (
            <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded bg-white">
              <p>
                No results found
                {query.length >= 2 ? <> for &ldquo;{query}&rdquo;</> : ""}
                {sectorFilter ? ` in ${SECTOR_LABELS[sectorFilter]}` : ""}
              </p>
              <p className="text-[11px] mt-2 text-[#64748B]">
                {sectorFilter
                  ? "Try running the seed script for this sector, or search by name above."
                  : "Try a different spelling or a shorter search term."}
              </p>
            </div>
          )}
        </div>
      )}

      {!sectorFilter && query.length > 0 && query.length < 2 && (
        <p className="text-[13px] text-[#64748B] mt-4">Type at least 2 characters to search.</p>
      )}
    </div>
  );
}
