// src/app/investigations/[slug]/page.tsx
// Unified investigation viewer. Handles both curated (from code) and
// database-driven (from investigation_drafts table) investigations.
// Curated investigations use the step-by-step viewer.
// Database-driven investigations use the data engine to build a dynamic
// Sankey, timeline, and relationship explorer.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvestigation, getAllInvestigations } from "@/lib/investigations";
import { createServiceClient } from "@/lib/supabase/server";
import {
  getInvestigationDraftBySlug,
  getInvestigationData,
} from "@/lib/queries/investigations";
import { InvestigationSteps } from "./InvestigationSteps";
import { DynamicInvestigation } from "./DynamicInvestigation";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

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

  // Try curated first
  const curated = getInvestigation(slug);
  if (curated) {
    return { title: curated.title, description: curated.description };
  }

  // Try database
  const draft = await getInvestigationDraftBySlug(slug);
  if (draft) {
    return {
      title: draft.title,
      description: draft.summary || "An investigation by the QPQ Tracker",
    };
  }

  return { title: "Investigation Not Found" };
}

// Pre-generate routes for curated investigations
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
  amountLabel?: string;
  sources?: { label: string; url: string }[];
  editorial?: boolean;
  entity: {
    id: string;
    name: string;
    type: string;
    description: string | null;
  } | null;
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

  // ------------------------------------------------------------------
  // Route 1 — Curated investigation (from code)
  // ------------------------------------------------------------------
  const curated = getInvestigation(slug);
  if (curated) {
    const supabase = createServiceClient();
    const entityIds = curated.stops.map((s) => s.entityId);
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

    const entityMap = new Map((entities ?? []).map((e) => [e.id, e]));
    const outcomeMap = new Map((outcomes ?? []).map((o) => [o.id, o]));

    const enrichedStops: EnrichedStop[] = curated.stops.map((stop) => ({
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

        <div className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <span
              className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium"
              style={{
                backgroundColor: `${curated.accentColor}18`,
                color: curated.accentColor,
              }}
            >
              {SECTOR_LABELS[curated.sector] || curated.sector}
            </span>
            <span className="text-[10px] text-[#94A3B8]">
              {curated.stops.length} stops
            </span>
          </div>
          <h1 className="text-[26px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
            {curated.title}
          </h1>
          <p className="text-[14px] text-[#64748B] mb-1">{curated.subtitle}</p>
          <p className="text-[13px] text-[#94A3B8] leading-relaxed max-w-2xl mt-3">
            {curated.description}
          </p>
          <p className="text-[11px] text-[#94A3B8] leading-relaxed max-w-2xl mt-3">
            Dollar figures are reconciled to the records held in this database as of{" "}
            {new Date(`${curated.figuresAsOf}T00:00:00Z`).toLocaleDateString("en-US", {
              month: "long",
              day: "numeric",
              year: "numeric",
              timeZone: "UTC",
            })}
            . Totals grow as new filings load. Each figure says what it measures. The trail shows who gave,
            who spent for or against whom, and what was enacted, with dates. It does not establish that one
            caused another.
          </p>
        </div>

        <InvestigationSteps
          stops={enrichedStops}
          accentColor={curated.accentColor}
          typeColors={TYPE_COLORS}
          typeLabels={TYPE_LABELS}
        />

        {curated.sources.length > 0 && (
          <div className="mt-10 pt-6 border-t border-[#D9DEE4]">
            <h2 className="text-[11px] text-[#64748B] uppercase tracking-wide mb-3">
              Sources
            </h2>
            <div className="space-y-1.5">
              {curated.sources.map((source, i) => (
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

  // ------------------------------------------------------------------
  // Route 2 — Database-driven investigation (from investigation_drafts)
  // ------------------------------------------------------------------
  const draft = await getInvestigationDraftBySlug(slug);
  if (!draft) notFound();

  // Only PUBLISHED drafts render publicly. A draft in legal review is, by
  // definition, not cleared for publication (audit finding 20).
  if (draft.status !== "published") {
    notFound();
  }

  // Use the data engine to assemble all connections
  const investigationData = await getInvestigationData(draft.entity_ids || []);

  return (
    <div className="max-w-5xl mx-auto">
      <Link
        href="/investigations"
        className="text-[12px] text-[#64748B] hover:text-[#2563EB] mb-6 inline-block transition-colors"
      >
        &larr; All Investigations
      </Link>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-indigo-100 text-indigo-700">
            {draft.anomaly_ids && draft.anomaly_ids.length > 0
              ? "Anomaly-Detected"
              : "Investigation"}
          </span>
          <span className="text-[10px] text-[#94A3B8]">
            {investigationData.entities.length} entities
          </span>
        </div>
        <h1 className="text-[26px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          {draft.title}
        </h1>
        {draft.summary && (
          <p className="text-[13px] text-[#64748B] leading-relaxed max-w-3xl mt-2">
            {draft.summary}
          </p>
        )}
      </div>

      {/* Stats overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">Entities</p>
          <p className="text-[18px] text-[#1A3656] mt-1">
            {investigationData.entities.length}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">
            Tracked direct giving (rows loaded)
          </p>
          <p className="text-[18px] text-[#1A3656] mt-1">
            {formatCurrency(investigationData.totalDonationAmount)}
          </p>
          <p className="text-[9px] text-[#94A3B8] mt-0.5">
            sum of the {investigationData.donationCount.toLocaleString()} donation rows loaded for these entities, excluding independent expenditures; not a total
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">Relationships</p>
          <p className="text-[18px] text-[#1A3656] mt-1">
            {investigationData.relationshipCount}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">
            Policy Outcomes
          </p>
          <p className="text-[18px] text-[#1A3656] mt-1">
            {investigationData.outcomeCount}
          </p>
        </div>
      </div>

      {/* Dynamic investigation viewer (client component) */}
      <DynamicInvestigation
        entities={investigationData.entities}
        donations={investigationData.donations}
        relationships={investigationData.relationships}
        outcomes={investigationData.outcomes}
        news={investigationData.news}
        typeColors={TYPE_COLORS}
        typeLabels={TYPE_LABELS}
      />

      {/* Methodology disclaimer */}
      <div className="mt-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <p className="text-[11px] text-[#64748B] uppercase tracking-wider mb-2">
          Methodology
        </p>
        <div className="text-[10px] text-[#94A3B8] leading-relaxed space-y-2">
          {draft.methodology && <p>{draft.methodology}</p>}
          <p>
            Dollar figures represent QPQ-tracked donations only, not full FEC
            cycle totals. Relationships shown come from public records and
            do not imply wrongdoing. All findings require independent
            verification against primary sources.
          </p>
        </div>
      </div>
    </div>
  );
}
