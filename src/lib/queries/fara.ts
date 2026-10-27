// src/lib/queries/fara.ts
// FARA data for /fara (country index) and /fara/[country] (one country's
// principals and agents). Both read the get_fara_data() RPC; the index
// keeps only counts, because shipping every principal and agent to the
// browser made /fara a 5.7 MB page.

import type { createServiceClient } from "@/lib/supabase/server";

type ServiceClient = ReturnType<typeof createServiceClient>;

export type FaraPrincipal = {
  id: string;
  name: string;
  description: string | null;
  country: string;
};

export type FaraAgent = {
  id: string;
  name: string;
  description: string | null;
  principalIds: string[];
};

export type CountryData = {
  country: string;
  principals: FaraPrincipal[];
  agents: FaraAgent[];
  totalRegistrations: number;
};

export type CountryCounts = {
  country: string;
  principals: number;
  agents: number;
  totalRegistrations: number;
};

// Headline counts computed over the whole payload, not summed per country:
// an agent registered for principals in several countries is one agent.
export type FaraSummary = {
  jurisdictionsAsFiled: number;      // distinct country strings as filed, incl. INTERNATIONAL/UNKNOWN
  countries: number;                 // excluding INTERNATIONAL, UNKNOWN, blank and malformed values
  nonCountryJurisdictions: string[]; // the values excluded above
  principals: number;
  distinctAgents: number;
  agentCountryPairs: number;
  registrations: number;             // agent-principal registrations on record, all-time (termination dates not stored)
};

type FaraRpcItem = {
  country: string;
  principals: FaraPrincipal[] | null;
  agents: (Omit<FaraAgent, "principalIds"> & { principalIds: string[] | null })[] | null;
  totalRegistrations: number | string | null;
};

export async function getFaraCountries(supabase: ServiceClient): Promise<CountryData[]> {
  const { data, error } = await supabase.rpc("get_fara_data");
  if (error) console.error("get_fara_data RPC error:", error);
  return ((data ?? []) as FaraRpcItem[]).map((item) => ({
    country: item.country,
    principals: item.principals ?? [],
    agents: (item.agents ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      principalIds: a.principalIds ?? [],
    })),
    totalRegistrations: Number(item.totalRegistrations || 0),
  }));
}

// A country string is a real country when it is short, has no line breaks
// and is not one of DOJ's non-country buckets. One principal row carries a
// mis-parsed CSV fragment as its country; it is excluded here and reported.
const NON_COUNTRY = new Set(["INTERNATIONAL", "UNKNOWN", ""]);
function isCountry(c: string): boolean {
  return !NON_COUNTRY.has(c.trim().toUpperCase()) && c.length <= 60 && !/[\r\n,]/.test(c);
}

export function summarizeFara(countries: CountryData[]): FaraSummary {
  const agentIds = new Set<string>();
  let agentCountryPairs = 0;
  for (const c of countries) {
    for (const a of c.agents) {
      agentIds.add(a.id);
      agentCountryPairs += 1;
    }
  }
  return {
    jurisdictionsAsFiled: countries.length,
    countries: countries.filter((c) => isCountry(c.country)).length,
    nonCountryJurisdictions: countries
      .filter((c) => !isCountry(c.country))
      .map((c) => (c.country.length > 60 || /[\r\n,]/.test(c.country) ? "a malformed value" : c.country || "blank")),
    principals: countries.reduce((n, c) => n + c.principals.length, 0),
    distinctAgents: agentIds.size,
    agentCountryPairs,
    registrations: countries.reduce((n, c) => n + c.totalRegistrations, 0),
  };
}

export function countryCounts(countries: CountryData[]): CountryCounts[] {
  return countries.map((c) => ({
    country: c.country,
    principals: c.principals.length,
    agents: c.agents.length,
    totalRegistrations: c.totalRegistrations,
  }));
}

export function faraCountryHref(country: string): string {
  return `/fara/${encodeURIComponent(country)}`;
}
