"use client";

// src/app/fara/FaraClient.tsx
// Client component for the FARA foreign influence page. Provides a
// country dropdown selector, summary stats, country detail view with
// principals and agents, and a grid of all countries as clickable cards.

import { useState, useMemo } from "react";
import Link from "next/link";
import type { CountryData, FaraPrincipal, FaraSummary } from "./page";
import { WorldMap } from "@/components/graph/WorldMap";

// Build a lookup from principal ID to principal name for agent detail display
function buildPrincipalNameMap(
  principals: FaraPrincipal[]
): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of principals) {
    map.set(p.id, p.name);
  }
  return map;
}

export function FaraClient({ countries, summary }: { countries: CountryData[]; summary: FaraSummary }) {
  const [selectedCountry, setSelectedCountry] = useState<string>(
    countries.length > 0 ? countries[0].country : ""
  );

  const selected = countries.find((c) => c.country === selectedCountry) ?? null;

  // Summary stats come from the page (distinct agents across countries, not
  // the per-country sum; countries exclude DOJ's non-country buckets).
  const totalCountries = summary.countries;
  const totalPrincipals = summary.principals;
  const totalAgents = summary.distinctAgents;
  const totalRegistrations = summary.registrations;

  // Build country → registration count map for the choropleth
  const countryValues = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of countries) {
      map.set(c.country, c.totalRegistrations);
    }
    return map;
  }, [countries]);

  // Principal name map for the selected country
  const principalNameMap = selected
    ? buildPrincipalNameMap(selected.principals)
    : new Map<string, string>();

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
          represent them, as filed with the Justice Department. Registrations
          are everything on record, not only current ones: the source carries
          no termination dates. Select a country to see its foreign principals
          and their registered agents.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">
            {totalCountries}
          </div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">
            Countries
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            {summary.jurisdictionsAsFiled} jurisdictions as filed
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
            {totalRegistrations}
          </div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">
            Registrations on record
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            all-time; no termination data
          </div>
        </div>
      </div>

      {summary.nonCountryJurisdictions.length > 0 && (
        <p className="text-[11px] text-[#64748B] -mt-5 mb-8">
          The country count leaves out {summary.nonCountryJurisdictions.length} non-country jurisdiction
          {summary.nonCountryJurisdictions.length === 1 ? "" : "s"} that appear in the filings as filed (
          {Array.from(new Set(summary.nonCountryJurisdictions)).join(", ")}); their principals and agents are still
          listed below.
        </p>
      )}

      {/* World map choropleth */}
      <div className="mb-8">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Foreign influence by country
        </h2>
        <WorldMap
          countryValues={countryValues}
          selectedCountry={selectedCountry}
          onCountryClick={(name) => {
            setSelectedCountry(name);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
        <p className="text-[11px] text-[#64748B] mt-2">
          Click any country to see its FARA-registered foreign principals and agents. Darker shading indicates more registrations on record.
        </p>
      </div>

      {/* Country selector dropdown */}
      <div className="mb-6">
        <label
          htmlFor="country-select"
          className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] block mb-2"
        >
          Select country
        </label>
        <select
          id="country-select"
          value={selectedCountry}
          onChange={(e) => setSelectedCountry(e.target.value)}
          className="w-full sm:w-auto text-[15px] border border-[#D9DEE4] rounded-lg px-4 py-2.5 bg-white text-[#10132A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
        >
          {countries.map((c) => (
            <option key={c.country} value={c.country}>
              {c.country} ({c.principals.length}{" "}
              {c.principals.length === 1 ? "principal" : "principals"},{" "}
              {c.agents.length} {c.agents.length === 1 ? "agent" : "agents"})
            </option>
          ))}
        </select>
      </div>

      {/* Selected country detail */}
      {selected && (
        <div className="border border-[#D9DEE4] rounded-lg overflow-hidden mb-10">
          {/* Country header */}
          <div className="bg-[#F5F7FA] px-6 py-5 border-b border-[#D9DEE4]">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-[18px] font-semibold text-[#10132A]">
                  {selected.country}
                </div>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <span className="text-[10px] font-medium text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  {selected.principals.length}{" "}
                  {selected.principals.length === 1
                    ? "principal"
                    : "principals"}
                </span>
                <span className="text-[10px] font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded border border-green-200">
                  {selected.agents.length}{" "}
                  {selected.agents.length === 1 ? "agent" : "agents"}
                </span>
                {selected.totalRegistrations > 0 && (
                  <span className="text-[10px] font-medium text-[#64748B] bg-[#F5F7FA] px-2 py-0.5 rounded border border-[#D9DEE4]">
                    {selected.totalRegistrations}{" "}
                    {selected.totalRegistrations === 1
                      ? "registration"
                      : "registrations"}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Foreign principals */}
            {selected.principals.length > 0 ? (
              <div>
                <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
                  Foreign principals
                </h3>
                <div className="space-y-2">
                  {selected.principals.map((p) => (
                    <div
                      key={p.id}
                      className="border border-[#E8ECF0] rounded-lg p-4 bg-[#FAFBFC]"
                    >
                      <Link
                        href={`/entity/${p.id}`}
                        className="text-[15px] font-medium text-[#10132A] hover:text-[#2563EB] transition-colors"
                      >
                        {p.name}
                      </Link>
                      {p.description && (
                        <p className="text-[12px] text-[#64748B] mt-1 leading-relaxed">
                          {p.description}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-center py-6 border border-dashed border-[#D9DEE4] rounded-lg">
                <p className="text-[13px] text-[#64748B]">
                  No foreign principals recorded for this country yet.
                </p>
              </div>
            )}

            {/* Registered agents */}
            {selected.agents.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
                  Registered agents
                </h3>
                <div className="space-y-3">
                  {selected.agents.map((agent) => (
                    <div
                      key={agent.id}
                      className="border border-[#E8ECF0] rounded-lg p-4 bg-[#FAFBFC]"
                    >
                      <div className="flex items-start justify-between mb-1">
                        <Link
                          href={`/entity/${agent.id}`}
                          className="text-[15px] font-medium text-[#10132A] hover:text-[#2563EB] transition-colors"
                        >
                          {agent.name}
                        </Link>
                        <span className="text-[10px] font-medium text-[#64748B] bg-[#F5F7FA] px-2 py-0.5 rounded border border-[#D9DEE4] flex-shrink-0">
                          {agent.principalIds.length}{" "}
                          {agent.principalIds.length === 1
                            ? "principal"
                            : "principals"}
                        </span>
                      </div>
                      {agent.description && (
                        <p className="text-[12px] text-[#64748B] mt-0.5 leading-relaxed">
                          {agent.description}
                        </p>
                      )}
                      {agent.principalIds.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {agent.principalIds.map((pid) => (
                            <Link
                              key={pid}
                              href={`/entity/${pid}`}
                              className="text-[10px] text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200 hover:bg-blue-100 transition-colors"
                            >
                              {principalNameMap.get(pid) ?? "Unknown principal"}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* All countries grid */}
      <section className="mb-10">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          All jurisdictions as filed
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {countries.map((c) => (
            <button
              key={c.country}
              onClick={() => {
                setSelectedCountry(c.country);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`text-left border rounded-lg p-3 transition-colors ${
                c.country === selectedCountry
                  ? "border-[#2563EB] bg-blue-50/50"
                  : "border-[#D9DEE4] bg-white hover:border-[#2563EB]/40"
              }`}
            >
              <div className="text-[13px] font-medium text-[#10132A]">
                {c.country}
              </div>
              <div className="text-[11px] text-[#64748B] mt-1">
                {c.principals.length}{" "}
                {c.principals.length === 1 ? "principal" : "principals"}
                <span className="mx-1">&middot;</span>
                {c.agents.length}{" "}
                {c.agents.length === 1 ? "agent" : "agents"}
                {c.totalRegistrations > 0 && (
                  <span className="text-[#2563EB]">
                    {" "}
                    &middot; {c.totalRegistrations}{" "}
                    {c.totalRegistrations === 1
                      ? "registration"
                      : "registrations"}
                  </span>
                )}
              </div>
            </button>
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
            enacted in 1938 that requires persons acting as agents of foreign
            principals in a political or quasi-political capacity to disclose
            their relationship with the foreign principal, as well as activities,
            receipts, and disbursements in support of those activities.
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
