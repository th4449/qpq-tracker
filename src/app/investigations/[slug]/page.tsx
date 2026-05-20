// src/app/investigations/[slug]/page.tsx
// Step-by-step investigation viewer. Shows a curated narrative path
// through the influence network, with entity cards and a mini-graph
// at each stop showing connections to the next entity in the chain.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvestigation, getAllInvestigations } from "@/lib/investigations";
import { createServiceClient } from "@/lib/supabase/server";
import { InvestigationSteps } from "./InvestigationSteps";

// Color mapping for entity type badges
const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
  outcome: "bg-pink-100 text-pink-800",
};

const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government Body",
  legislative_body: "Legislative Body",
  think_tank: "Think Tank",
  legislation: "Legislation",
  regulation: "Regulation",
  executive_order: "Executive Order",
  executive_action: "Executive Action",
  enforcement: "Enforcement",
};

const SECTOR_LABELS: Record<string, string> = {
  crypto: "Crypto",
  israel_lobby: "Israel Lobby",
  pharma: "Pharma",
  defense: "Defense",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const investigation = getInvestigation(slug);
  if (!investigation) return { title: "Investigation Not Found" };
  return {
    title: investigation.title,
    description: investigation.description,
  };
}

// Pre-generate routes for all known investigations
export async function generateStaticParams() {
  return getAllInvestigations().map((inv) => ({ slug: inv.slug }));
}

// Enriched stop data with entity details from the database
export type EnrichedStop = {
  entityId: string;
  headline: string;
  narrative: string;
  connectionType?: string;
  amount?: number;
  entity: {
    id: string;
    name: string;
    type: string;
    description: string | null;
  } | null;
  // For policy outcomes
  outcome: {
    id: string;
    title: string;
    type: string;
    status: string | null;
    description: string | null;
  } | null;
};

export default async function InvestigationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const investigation = getInvestigation(slug);
  if (!investigation) notFound();

  const supabase = createServiceClient();

  // Enrich stops with real entity data from the database
  const entityIds = investigation.stops.map((s) => s.entityId);
  const [{ data: entities }, { data: outcomes }] = await Promise.all([
    supabase
      .from("entities")
      .select("id, name, type, description")
      .in("id", entityIds),
    supabase
      .from("policy_outcomes")
      .select("id, title, type, status, description")
      .in("id", entityIds),
  ]);

  const entityMap = new Map(
    (entities ?? []).map((e) => [e.id, e])
  );
  const outcomeMap = new Map(
    (outcomes ?? []).map((o) => [o.id, o])
  );

  const enrichedStops: EnrichedStop[] = investigation.stops.map((stop) => ({
    ...stop,
    entity: entityMap.get(stop.entityId) ?? null,
    outcome: outcomeMap.get(stop.entityId) ?? null,
  }));

  return (
    <div className="max-w-3xl mx-auto">
      <Link
        href="/investigations"
        className="text-[12px] text-[#64748B] hover:text-[#2563EB] mb-6 inline-block transition-colors"
      >
        &larr; All Investigations
      </Link>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <span
            className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium"
            style={{
              backgroundColor: `${investigation.accentColor}18`,
              color: investigation.accentColor,
            }}
          >
            {SECTOR_LABELS[investigation.sector] || investigation.sector}
          </span>
          <span className="text-[10px] text-[#94A3B8]">
            {investigation.stops.length} stops
          </span>
        </div>
        <h1 className="text-[26px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          {investigation.title}
        </h1>
        <p className="text-[14px] text-[#64748B] mb-1">
          {investigation.subtitle}
        </p>
        <p className="text-[13px] text-[#94A3B8] leading-relaxed max-w-2xl mt-3">
          {investigation.description}
        </p>
      </div>

      {/* Interactive step-by-step viewer */}
      <InvestigationSteps
        stops={enrichedStops}
        accentColor={investigation.accentColor}
        typeColors={TYPE_COLORS}
        typeLabels={TYPE_LABELS}
        formatCurrency={formatCurrency}
      />

      {/* Sources */}
      {investigation.sources.length > 0 && (
        <div className="mt-10 pt-6 border-t border-[#D9DEE4]">
          <h2 className="text-[11px] text-[#64748B] uppercase tracking-wide mb-3">
            Sources
          </h2>
          <div className="space-y-1.5">
            {investigation.sources.map((source, i) => (
              <a
                key={i}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-[12px] text-[#2563EB] hover:underline"
              >
                {source.label}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
