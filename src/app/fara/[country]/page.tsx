// src/app/fara/[country]/page.tsx
// One FARA jurisdiction: its foreign principals and the registered agents
// who represent them. Split out of /fara so the index stays small.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { faraCountryHref, getFaraCountry } from "@/lib/queries/fara";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

// No build-time renders: each page renders on first request, then is cached.
export async function generateStaticParams(): Promise<{ country: string }[]> {
  return [];
}

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ country: string }>;
}): Promise<Metadata> {
  const country = decodeURIComponent((await params).country);
  return {
    title: `FARA registrations: ${country}`,
    description: `Foreign principals in ${country} registered under the Foreign Agents Registration Act, and the U.S. agents who represent them.`,
  };
}

export default async function FaraCountryPage({
  params,
}: {
  params: Promise<{ country: string }>;
}) {
  const name = decodeURIComponent((await params).country);
  // Throws on a database error, so an outage is never cached as a 404.
  const selected = await getFaraCountry(createServiceClient(), name);
  if (!selected) notFound();
  // A variant label (GREAT BRITAIN) lives on its country's page (UNITED KINGDOM).
  if (selected.country !== name) permanentRedirect(faraCountryHref(selected.country));

  const otherLabels = selected.labels.filter((l) => l !== selected.country);

  const principalName = new Map(selected.principals.map((p) => [p.id, p.name]));

  return (
    <div className="max-w-5xl mx-auto">
      <Link href="/fara" className="text-[12px] text-[#64748B] hover:text-[#2563EB]">
        &larr; All countries
      </Link>

      <div className="mt-3 mb-6">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">
          {selected.country}
        </h1>
        <p className="text-[15px] text-[#64748B] leading-relaxed max-w-3xl">
          Foreign principals in {selected.country} registered under the Foreign
          Agents Registration Act, and the U.S.-based agents who represent them,
          as filed with the Justice Department. The list includes current and
          ended registrations. This database does not yet store the termination
          dates the Justice Department records.
          {otherLabels.length > 0 && (
            <> The list includes principals the Justice Department filed as {otherLabels.join("; ")}.</>
          )}
        </p>
        <div className="flex flex-wrap gap-2 mt-4">
          <span className="text-[11px] font-medium text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
            {plural(selected.principals.length, "principal", "principals")}
          </span>
          <span className="text-[11px] font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded border border-green-200">
            {plural(selected.agents.length, "agent", "agents")}
          </span>
          {selected.totalRegistrations > 0 && (
            <span className="text-[11px] font-medium text-[#64748B] bg-[#F5F7FA] px-2 py-0.5 rounded border border-[#D9DEE4]">
              {plural(selected.totalRegistrations, "registration", "registrations")}
            </span>
          )}
        </div>
      </div>

      <section className="mb-10">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Foreign principals
        </h2>
        {selected.principals.length > 0 ? (
          <div className="space-y-2">
            {selected.principals.map((p) => (
              <div key={p.id} className="border border-[#E8ECF0] rounded-lg p-4 bg-[#FAFBFC]">
                <Link
                  href={`/entity/${p.id}`}
                  prefetch={false}
                  className="text-[15px] font-medium text-[#10132A] hover:text-[#2563EB] transition-colors"
                >
                  {p.name}
                </Link>
                {p.description && (
                  <p className="text-[12px] text-[#64748B] mt-1 leading-relaxed">{p.description}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-[#64748B]">No foreign principals recorded for this country.</p>
        )}
      </section>

      {selected.agents.length > 0 && (
        <section className="mb-10">
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Registered agents
          </h2>
          <div className="space-y-3">
            {selected.agents.map((agent) => (
              <div key={agent.id} className="border border-[#E8ECF0] rounded-lg p-4 bg-[#FAFBFC]">
                <div className="flex items-start justify-between gap-3 mb-1">
                  <Link
                    href={`/entity/${agent.id}`}
                    prefetch={false}
                    className="text-[15px] font-medium text-[#10132A] hover:text-[#2563EB] transition-colors"
                  >
                    {agent.name}
                  </Link>
                  <span className="text-[10px] font-medium text-[#64748B] bg-[#F5F7FA] px-2 py-0.5 rounded border border-[#D9DEE4] flex-shrink-0">
                    {plural(agent.principalIds.length, "principal", "principals")}
                  </span>
                </div>
                {agent.description && (
                  <p className="text-[12px] text-[#64748B] mt-0.5 leading-relaxed">{agent.description}</p>
                )}
                {agent.principalIds.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {agent.principalIds.map((pid) => (
                      <Link
                        key={pid}
                        href={`/entity/${pid}`}
                        prefetch={false}
                        className="text-[10px] text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200 hover:bg-blue-100 transition-colors"
                      >
                        {principalName.get(pid) ?? "Unknown principal"}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
