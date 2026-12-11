// src/lib/queries/fara.ts
// FARA data for /fara (country index) and /fara/[country] (one country's
// principals and agents). The index reads get_fara_index(), counts only.
// A country page reads get_fara_country(), one country only. Both used to
// read get_fara_data(), all 276 country labels at 4.7 MB. Next's Data Cache
// skips responses over 2 MB, so every country render pulled the full
// payload, and a crawl of the country pages crashed Postgres on
// 2026-10-28 (migration 309).
//
// Both functions throw on an RPC error. Returning [] made a country page
// call notFound(), and ISR cached that 404 for an hour after the outage.
// A thrown error renders uncached, and ISR keeps serving the last good page.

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
  labels: string[];                  // the labels as filed that this entry covers
  principals: FaraPrincipal[];
  agents: FaraAgent[];
  totalRegistrations: number;
};

export type CountryCounts = {
  country: string;
  labels: number;                    // labels as filed merged into this entry (fara_country_aliases)
  principals: number;
  agents: number;
  totalRegistrations: number;
};

// Headline counts computed over the whole payload, not summed per country:
// an agent registered for principals in several countries is one agent.
export type FaraSummary = {
  labelsAsFiled: number;             // distinct country labels in DOJ's file, before merging
  // Entries after merging labels for the same country (GERMANY and GERMANY,
  // FEDERAL REPUBLIC OF), excluding INTERNATIONAL, UNKNOWN, UNITED STATES,
  // blank and malformed values. Former states and territories count.
  countries: number;
  nonCountryJurisdictions: string[]; // the values excluded above
  principals: number;
  distinctAgents: number;
  agentCountryPairs: number;
  registrations: number;             // agent-principal registrations on record, all-time (termination dates not stored)
};

type FaraCountryRpc = {
  country: string;
  labels?: string[] | null;
  principals: FaraPrincipal[] | null;
  agents: (Omit<FaraAgent, "principalIds"> & { principalIds: string[] | null })[] | null;
  totalRegistrations: number | string | null;
};

type FaraIndexRpc = {
  countries:
    | { country: string; labels?: number | string | null; principals: number; agents: number; totalRegistrations: number | string }[]
    | null;
  labelsAsFiled?: number | string | null;
  distinctAgents: number | string | null;
};

export async function getFaraIndex(
  supabase: ServiceClient,
): Promise<{ countries: CountryCounts[]; summary: FaraSummary }> {
  const { data, error } = await supabase.rpc("get_fara_index");
  if (error) throw new Error(`get_fara_index failed: ${error.message}`);
  const raw = (data ?? { countries: [], distinctAgents: 0 }) as FaraIndexRpc;
  const countries = (raw.countries ?? []).map((c) => ({
    country: c.country,
    labels: Number(c.labels || 1),
    principals: Number(c.principals || 0),
    agents: Number(c.agents || 0),
    totalRegistrations: Number(c.totalRegistrations || 0),
  }));
  return { countries, summary: summarizeFara(countries, Number(raw.distinctAgents || 0), Number(raw.labelsAsFiled || 0)) };
}

// null when no FARA principal carries this country string. A variant label
// (GREAT BRITAIN) returns the entry it is merged into (UNITED KINGDOM).
export async function getFaraCountry(supabase: ServiceClient, country: string): Promise<CountryData | null> {
  const { data, error } = await supabase.rpc("get_fara_country", { p_country: country });
  if (error) throw new Error(`get_fara_country failed for ${country}: ${error.message}`);
  if (!data) return null;
  const item = data as FaraCountryRpc;
  return {
    country: item.country,
    labels: item.labels ?? [item.country],
    principals: item.principals ?? [],
    agents: (item.agents ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      principalIds: a.principalIds ?? [],
    })),
    totalRegistrations: Number(item.totalRegistrations || 0),
  };
}

// A country string is a real country when it is short, has no line breaks,
// is not a date and is not one of DOJ's non-country buckets. DOJ writes many
// country names with a comma ("KOREA, SOUTH", "CONGO, REPUBLIC OF THE"), so a
// comma is allowed: the old rule called nine real countries malformed and
// let seven dates through as countries (audit 2026-12-08). One principal row
// carries a mis-parsed CSV fragment with a line break; it stays excluded.
// UNITED STATES is DOJ's label on 20 old registrations. It is not a foreign
// country, so it is listed but not counted.
const NON_COUNTRY = new Set(["INTERNATIONAL", "UNKNOWN", "UNITED STATES", ""]);
const DATE_SHAPED = /^\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*$/;
function isMalformed(c: string): boolean {
  return c.length > 60 || /[\r\n]/.test(c) || DATE_SHAPED.test(c);
}
export function isCountry(c: string): boolean {
  return !NON_COUNTRY.has(c.trim().toUpperCase()) && !isMalformed(c);
}

// distinctAgents comes from the database: an agent registered for
// principals in several countries counts once there, but once per
// country in the per-country agent counts.
// labelsAsFiled comes from the database too; 0 (an older get_fara_index)
// falls back to the sum of each entry's label count.
export function summarizeFara(countries: CountryCounts[], distinctAgents: number, labelsAsFiled = 0): FaraSummary {
  return {
    labelsAsFiled: labelsAsFiled || countries.reduce((n, c) => n + c.labels, 0),
    countries: countries.filter((c) => isCountry(c.country)).length,
    nonCountryJurisdictions: countries
      .filter((c) => !isCountry(c.country))
      .map((c) => (isMalformed(c.country) ? "a malformed value" : c.country || "blank")),
    principals: countries.reduce((n, c) => n + c.principals, 0),
    distinctAgents,
    agentCountryPairs: countries.reduce((n, c) => n + c.agents, 0),
    registrations: countries.reduce((n, c) => n + c.totalRegistrations, 0),
  };
}

export function faraCountryHref(country: string): string {
  return `/fara/${encodeURIComponent(country)}`;
}
