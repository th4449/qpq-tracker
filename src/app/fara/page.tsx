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

  return <FaraClient countries={countryData} />;
}
