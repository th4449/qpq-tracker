"use client";

// src/app/fara/FaraClient.tsx
// Client component for the FARA country index: summary stats, a world map
// and a country picker. Choosing a country opens /fara/[country].

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CountryCounts, FaraSummary } from "@/lib/queries/fara";
import { faraCountryHref, isCountry } from "@/lib/queries/fara";
import { WorldMap } from "@/components/graph/WorldMap";

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function FaraClient({ countries, summary }: { countries: CountryCounts[]; summary: FaraSummary }) {
  const router = useRouter();

  // Summary stats come from the page (distinct agents across countries, not
  // the per-country sum). The first tile counts entries after the database
  // merges DOJ's variant labels for one country (Germany has two).
  const totalCountries = summary.countries;
  const totalPrincipals = summary.principals;
  const totalAgents = summary.distinctAgents;
  const totalRegistrations = summary.registrations;

  const merged = countries.filter((c) => c.labels > 1);
  const mergedLabels = merged.reduce((n, c) => n + c.labels, 0);

  const countryValues = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of countries) map.set(c.country, c.totalRegistrations);
    return map;
  }, [countries]);

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">
          Foreign Influence Map
        </h1>
        <p className="text-[15px] text-[#64748B] leading-relaxed max-w-3xl">
          Country-by-country view of foreign principals registered under the
          Foreign Agents Registration Act and the U.S.-based agents who
          represent them, as filed with the Justice Department. The counts
          include every registration on record, current and ended. The Justice
          Department&rsquo;s file records a termination date for each ended
          registration, and all but about 770 of the{" "}
          {totalRegistrations.toLocaleString()} here have ended. But this
          database does not yet store those dates. Pick a country to see its
          foreign principals and their registered agents.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">
            {totalCountries}
          </div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">
            Countries and territories
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            {summary.labelsAsFiled} labels as filed
          </div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">
            {totalPrincipals}
          </div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">
            Foreign principals
          </div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">
            {totalAgents}
          </div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">
            Registered agents
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            distinct; {summary.agentCountryPairs.toLocaleString()} agent-country pairs
          </div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#2563EB]">
            {totalRegistrations.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">
            Registrations on record
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            all-time, current and ended
          </div>
        </div>
      </div>

      <p className="text-[11px] text-[#64748B] -mt-5 mb-8 max-w-3xl">
        The Justice Department files some countries under more than one label.
        {merged.length > 0 && (
          <>
            {" "}
            This page puts {mergedLabels} of those labels under {merged.length}{" "}
            {merged.length === 1 ? "entry" : "entries"}. Germany&rsquo;s two labels are one entry.
          </>
        )}{" "}
        Former states and territories keep their own entries.
        {summary.nonCountryJurisdictions.length > 0 && (
          <>
            {" "}
            The first figure leaves out {summary.nonCountryJurisdictions.length} label
            {summary.nonCountryJurisdictions.length === 1 ? "" : "s"} that{" "}
            {summary.nonCountryJurisdictions.length === 1 ? "names" : "name"} no foreign country (
            {Array.from(new Set(summary.nonCountryJurisdictions)).join(", ")}). Their principals and agents are
            still listed below.
          </>
        )}
      </p>

      {/* World map choropleth */}
      <div className="mb-8">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Foreign influence by country
        </h2>
        <WorldMap
          countryValues={countryValues}
          onCountryClick={(name) => router.push(faraCountryHref(name))}
        />
        <p className="text-[11px] text-[#64748B] mt-2">
          Click any country to see its FARA-registered foreign principals and agents. Darker shading indicates more registrations on record.
        </p>
      </div>

      {/* Country selector dropdown */}
      <div className="mb-10">
        <label
          htmlFor="country-select"
          className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] block mb-2"
        >
          Go to a country
        </label>
        <select
          id="country-select"
          defaultValue=""
          onChange={(e) => e.target.value && router.push(faraCountryHref(e.target.value))}
          className="w-full sm:w-auto text-[15px] border border-[#D9DEE4] rounded-lg px-4 py-2.5 bg-white text-[#10132A] focus:outline-hidden focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
        >
          <option value="" disabled>
            Choose a country
          </option>
          {countries.filter((c) => isCountry(c.country)).map((c) => (
            <option key={c.country} value={c.country}>
              {c.country} ({plural(c.principals, "principal", "principals")}, {plural(c.agents, "agent", "agents")})
            </option>
          ))}
        </select>
      </div>

      {/* All countries grid */}
      <section className="mb-10">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          All countries, territories and other labels
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {countries.map((c) => (
            <Link
              key={c.country}
              href={faraCountryHref(c.country)}
              prefetch={false}
              className="text-left border rounded-lg p-3 transition-colors border-[#D9DEE4] bg-white hover:border-[#2563EB]/40"
            >
              <div className="text-[13px] font-medium text-[#10132A]">
                {c.country}
              </div>
              <div className="text-[11px] text-[#64748B] mt-1">
                {c.labels > 1 && (
                  <>
                    {c.labels} labels as filed
                    <span className="mx-1">&middot;</span>
                  </>
                )}
                {plural(c.principals, "principal", "principals")}
                <span className="mx-1">&middot;</span>
                {plural(c.agents, "agent", "agents")}
                {c.totalRegistrations > 0 && (
                  <span className="text-[#2563EB]">
                    {" "}
                    &middot; {plural(c.totalRegistrations, "registration", "registrations")}
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* What is FARA */}
      <section className="mb-10 border-l-2 border-[#D9DEE4] pl-5">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          What is FARA
        </h2>
        <div className="text-[14px] text-[#10132A] leading-relaxed space-y-3">
          <p>
            The Foreign Agents Registration Act (FARA) is a United States law
            enacted in 1938. It requires persons acting as agents of foreign
            principals in a political or quasi-political capacity to disclose
            their relationship with the foreign principal. They must also
            disclose their activities, and the receipts and disbursements in
            support of those activities.
          </p>
          <p>
            A &ldquo;foreign principal&rdquo; can be a foreign government, a
            foreign political party, a person outside the United States, or an
            entity organized under the laws of a foreign country. A
            &ldquo;foreign agent&rdquo; is anyone who acts at the order,
            request, or under the direction or control of a foreign principal
            and engages in political activities, public relations, political
            consulting, fundraising, or lobbying for that principal.
          </p>
          <p>
            FARA is administered by the Counterintelligence and Export Control
            Section (CES) within the National Security Division of the U.S.
            Department of Justice. Registrations, supplemental statements, and
            informational materials are filed with the FARA Registration Unit
            and made publicly available.
          </p>
        </div>
      </section>

      {/* Key terms */}
      <section className="pt-6 border-t border-[#D9DEE4]">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Key terms
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">
              Foreign principal
            </div>
            <div className="text-xs text-[#64748B]">
              A foreign government, political party, or entity on whose behalf
              an agent acts within the United States
            </div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">
              Registered agent
            </div>
            <div className="text-xs text-[#64748B]">
              A U.S.-based person or firm that lobbies, does public relations,
              or engages in political activity on behalf of a foreign principal
            </div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">
              Registration
            </div>
            <div className="text-xs text-[#64748B]">
              A formal filing with the DOJ disclosing the agent-principal
              relationship, activities, and financial arrangements
            </div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">
              Supplemental statement
            </div>
            <div className="text-xs text-[#64748B]">
              A periodic update filed every six months detailing activities and
              financial transactions during the reporting period
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
