// src/app/fara/page.tsx
// Foreign Agents Registration Act (FARA) country index: headline counts, a
// map and every jurisdiction with its counts. Each country's principals
// and agents are on /fara/[country].

import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { countryCounts, getFaraCountries, summarizeFara } from "@/lib/queries/fara";
import { FaraClient } from "./FaraClient";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Foreign Influence Map (FARA)",
  description:
    "Country-by-country view of FARA-registered foreign agents, the foreign principals they represent, and their connections to the American political system.",
};

export default async function FaraPage() {
  const countries = await getFaraCountries(createServiceClient());
  return <FaraClient countries={countryCounts(countries)} summary={summarizeFara(countries)} />;
}
