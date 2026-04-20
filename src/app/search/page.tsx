// src/app/search/page.tsx
// Full-text search across entities and policy outcomes.
// Uses the pg_trgm trigram index on entities.name for fuzzy matching.
// Search query comes from URL params so results are server-rendered.

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SearchInput } from "@/components/search/SearchInput";

const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
};

const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government Body",
  legislative_body: "Legislative Body",
  think_tank: "Think Tank",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const query = (q ?? "").trim();
  const supabase = await createClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let entities: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let outcomes: any[] = [];

  if (query.length >= 2) {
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
      .ilike("title", `%${query}%`)
      .order("title")
      .limit(20);
    outcomes = outcomeResults ?? [];
  }

  const totalResults = entities.length + outcomes.length;

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold mb-2">Search</h1>
      <p className="text-slate-600 mb-6">
        Find entities, bills, and policy outcomes in the QPQ Tracker database.
      </p>

      <SearchInput initialQuery={query} />

      {query.length >= 2 && (
        <div className="mt-6">
          <p className="text-sm text-slate-500 mb-4">
            {totalResults} result{totalResults !== 1 ? "s" : ""} for &ldquo;{query}&rdquo;
          </p>

          {entities.length > 0 && (
            <section className="mb-8">
              <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">
                Entities ({entities.length})
              </h2>
              <div className="space-y-2">
                {entities.map((e) => (
                  <Link
                    key={e.id}
                    href={`/entity/${e.id}`}
                    className="block bg-white border border-slate-200 rounded-lg px-4 py-3 hover:border-slate-400 transition-colors"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-slate-900">{e.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_COLORS[e.type] || "bg-slate-100 text-slate-700"}`}>
                        {TYPE_LABELS[e.type] || e.type}
                      </span>
                      {((e.sectors as string[]) ?? []).map((s: string) => (
                        <span key={s} className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded">
                          {s}
                        </span>
                      ))}
                    </div>
                    {e.description && (
                      <p className="text-sm text-slate-500 truncate">{e.description}</p>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {outcomes.length > 0 && (
            <section className="mb-8">
              <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wide mb-3">
                Bills and Policy Outcomes ({outcomes.length})
              </h2>
              <div className="space-y-2">
                {outcomes.map((o) => (
                  <div
                    key={o.id}
                    className="bg-white border border-slate-200 rounded-lg px-4 py-3"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium text-slate-900">{o.title}</span>
                      {o.status && (
                        <span className="text-xs bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full font-medium">
                          {o.status}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-500">
                      {o.type ?? ""}
                      {o.date ? ` \u00B7 ${new Date(o.date).toLocaleDateString("en-US", { year: "numeric", month: "short" })}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {totalResults === 0 && (
            <div className="text-center py-12 text-slate-500 border border-dashed border-slate-300 rounded-lg">
              <p>No results found for &ldquo;{query}&rdquo;</p>
              <p className="text-xs mt-2">Try a different spelling or a shorter search term.</p>
            </div>
          )}
        </div>
      )}

      {query.length > 0 && query.length < 2 && (
        <p className="text-sm text-slate-500 mt-4">Type at least 2 characters to search.</p>
      )}
    </div>
  );
}
