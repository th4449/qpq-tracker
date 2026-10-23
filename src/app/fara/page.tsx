// src/app/fara/page.tsx
// Foreign Agents Registration Act (FARA) country-centric view.
// All aggregation pushed to get_fara_data() RPC — no fetchAll needed.

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { FaraClient } from "./FaraClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export const metadata: Metadata = {
  title: "Foreign Influence Map (FARA)",
  description:
    "Country-by-country view of FARA-registered foreign agents, the foreign principals they represent, and their connections to the American political system.",
};

// Types shared with the client component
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

// Headline counts computed over the whole payload, not summed per country:
// an agent registered for principals in several countries is one agent.
export type FaraSummary = {
  jurisdictionsAsFiled: number;      // distinct country strings as filed, incl. INTERNATIONAL/UNKNOWN
  countries: number;                 // excluding INTERNATIONAL, UNKNOWN, blank and malformed values
  nonCountryJurisdictions: string[]; // the values excluded above
  principals: number;
  distinctAgents: number;
  agentCountryPairs: number;
  registrations: number;             // agent-principal registrations on record, all-time (no termination data)
};

type FaraRpcItem = {
  country: string;
  principals: {
    id: string;
    name: string;
    description: string | null;
    country: string;
  }[];
  agents: {
    id: string;
    name: string;
    description: string | null;
    principalIds: string[];
  }[];
  totalRegistrations: number;
};

export default async function FaraPage() {
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_fara_data");

  if (error) {
    console.error("get_fara_data RPC error:", error);
  }

  const rpcData = (data ?? []) as FaraRpcItem[];

  const countryData: CountryData[] = rpcData.map((item) => ({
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

  // A country string is a real country when it is short, has no line breaks
  // and is not one of DOJ's non-country buckets. One principal row carries a
  // mis-parsed CSV fragment as its country; it is excluded here and reported.
  const NON_COUNTRY = new Set(["INTERNATIONAL", "UNKNOWN", ""]);
  const isCountry = (c: string) =>
    !NON_COUNTRY.has(c.trim().toUpperCase()) && c.length <= 60 && !/[\r\n,]/.test(c);

  const agentIds = new Set<string>();
  let agentCountryPairs = 0;
  for (const c of countryData) {
    for (const a of c.agents) {
      agentIds.add(a.id);
      agentCountryPairs += 1;
    }
  }
  const summary: FaraSummary = {
    jurisdictionsAsFiled: countryData.length,
    countries: countryData.filter((c) => isCountry(c.country)).length,
    nonCountryJurisdictions: countryData
      .filter((c) => !isCountry(c.country))
      .map((c) => (c.country.length > 60 || /[\r\n,]/.test(c.country) ? "a malformed value" : c.country || "blank")),
    principals: countryData.reduce((n, c) => n + c.principals.length, 0),
    distinctAgents: agentIds.size,
    agentCountryPairs,
    registrations: countryData.reduce((n, c) => n + c.totalRegistrations, 0),
  };

  return <FaraClient countries={countryData} summary={summary} />;
}
