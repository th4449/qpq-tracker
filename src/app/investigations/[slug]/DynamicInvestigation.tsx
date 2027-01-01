// src/app/investigations/[slug]/DynamicInvestigation.tsx
// Client component for database-driven investigations. Provides three
// views — Relationship Explorer, Timeline, and Money Flow — using data
// fetched by the investigation data engine.

"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type {
  InvestigationEntity,
  InvestigationDonation,
  InvestigationRelationship,
  InvestigationOutcome,
  InvestigationNewsArticle,
} from "@/lib/queries/investigations";

type ViewMode = "relationships" | "timeline" | "money";

// Entity type colors matching the site-wide palette
const ENTITY_COLORS: Record<string, string> = {
  person: "#3B82F6",
  organization: "#22C55E",
  pac: "#F97316",
  government_body: "#EF4444",
  legislative_body: "#A855F7",
  think_tank: "#14B8A6",
};

// Currency formatter — defined inside the client component so it doesn't
// need to be serialized across the server/client boundary.
function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function DynamicInvestigation({
  entities,
  donations,
  relationships,
  outcomes,
  news,
  typeColors,
  typeLabels,
}: {
  entities: InvestigationEntity[];
  donations: InvestigationDonation[];
  relationships: InvestigationRelationship[];
  outcomes: InvestigationOutcome[];
  news: InvestigationNewsArticle[];
  typeColors: Record<string, string>;
  typeLabels: Record<string, string>;
}) {
  const [viewMode, setViewMode] = useState<ViewMode>("relationships");

  // Build lookup maps
  const entityMap = useMemo(() => {
    const m = new Map<string, InvestigationEntity>();
    for (const e of entities) m.set(e.id, e);
    return m;
  }, [entities]);

  const outcomeMap = useMemo(() => {
    const m = new Map<string, InvestigationOutcome>();
    for (const o of outcomes) m.set(o.id, o);
    return m;
  }, [outcomes]);

  // Group donations by donor→recipient pairs and sum amounts
  const donationFlows = useMemo(() => {
    const flows = new Map<string, { donor: string; recipient: string; total: number; count: number }>();
    for (const d of donations) {
      const key = `${d.donor_id}→${d.recipient_id}`;
      const existing = flows.get(key);
      if (existing) {
        existing.total += d.amount || 0;
        existing.count += 1;
      } else {
        flows.set(key, {
          donor: d.donor_id,
          recipient: d.recipient_id,
          total: d.amount || 0,
          count: 1,
        });
      }
    }
    return Array.from(flows.values()).sort((a, b) => b.total - a.total);
  }, [donations]);

  // Build timeline events from donations + relationships + outcomes
  const timelineEvents = useMemo(() => {
    const events: {
      date: string;
      type: "donation" | "relationship" | "outcome";
      label: string;
      detail: string;
      entityId?: string;
    }[] = [];

    for (const d of donations) {
      if (!d.date) continue;
      const donor = entityMap.get(d.donor_id);
      const recip = entityMap.get(d.recipient_id);
      events.push({
        date: d.date,
        type: "donation",
        label: `${donor?.name || "Unknown"} → ${recip?.name || "Unknown"}`,
        detail: formatCurrency(d.amount || 0),
        entityId: d.donor_id,
      });
    }

    for (const r of relationships) {
      if (!r.date) continue;
      const source = entityMap.get(r.source_entity_id);
      const target = r.target_entity_id
        ? entityMap.get(r.target_entity_id)
        : null;
      const outcome = r.target_outcome_id
        ? outcomeMap.get(r.target_outcome_id)
        : null;
      events.push({
        date: r.date,
        type: "relationship",
        label: `${source?.name || "Unknown"} ${r.type.replace(/_/g, " ")} ${target?.name || outcome?.title || ""}`,
        detail: r.description || "",
        entityId: r.source_entity_id,
      });
    }

    for (const o of outcomes) {
      const date = o.date;
      if (!date) continue;
      events.push({
        date,
        type: "outcome",
        label: o.title,
        detail: `${o.type} — ${o.status || "unknown status"}`,
      });
    }

    return events.sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, [donations, relationships, outcomes, entityMap, outcomeMap]);

  return (
    <div>
      {/* View mode tabs */}
      <div className="flex items-center gap-1 mb-6 border-b border-[#E2E8F0] pb-3">
        {(
          [
            { key: "relationships", label: "Relationships" },
            { key: "money", label: "Money Flow" },
            { key: "timeline", label: "Timeline" },
          ] as { key: ViewMode; label: string }[]
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setViewMode(tab.key)}
            className={`text-[12px] px-4 py-2 rounded-md transition-colors ${
              viewMode === tab.key
                ? "bg-[#10132A] text-white"
                : "text-[#64748B] hover:bg-[#F5F7FA]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Relationship Explorer */}
      {viewMode === "relationships" && (
        <div className="space-y-6">
          {/* Entity grid */}
          <div>
            <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
              Investigated Entities
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {entities.map((entity) => {
                const color =
                  ENTITY_COLORS[entity.type] || "#64748B";
                return (
                  <Link
                    key={entity.id}
                    href={`/entity/${entity.id}`}
                    prefetch={false}
                    className="block p-3 rounded-lg border border-[#E2E8F0] hover:shadow-sm transition-shadow bg-white"
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <div
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="text-[13px] text-[#10132A] truncate">
                        {entity.name}
                      </span>
                    </div>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wide ${typeColors[entity.type] || "bg-slate-100 text-slate-600"}`}
                    >
                      {typeLabels[entity.type] || entity.type}
                    </span>
                    {entity.description && (
                      <p className="text-[10px] text-[#94A3B8] mt-2 line-clamp-2 leading-relaxed">
                        {entity.description}
                      </p>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Relationships list */}
          <div>
            <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
              Connections ({relationships.length})
            </p>
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {relationships.slice(0, 50).map((rel) => {
                const source = entityMap.get(rel.source_entity_id);
                const target = rel.target_entity_id
                  ? entityMap.get(rel.target_entity_id)
                  : null;
                const outcome = rel.target_outcome_id
                  ? outcomeMap.get(rel.target_outcome_id)
                  : null;
                return (
                  <div
                    key={rel.id}
                    className="flex items-start gap-3 p-3 rounded border border-[#F1F5F9] bg-white"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Link
                          href={`/entity/${rel.source_entity_id}`}
                          prefetch={false}
                          className="text-[12px] text-[#2563EB] hover:underline font-medium"
                        >
                          {source?.name || "Unknown"}
                        </Link>
                        <span className="text-[10px] text-[#94A3B8] italic">
                          {rel.type.replace(/_/g, " ")}
                        </span>
                        {target && (
                          <Link
                            href={`/entity/${target.id}`}
                            prefetch={false}
                            className="text-[12px] text-[#2563EB] hover:underline font-medium"
                          >
                            {target.name}
                          </Link>
                        )}
                        {outcome && (
                          <Link
                            href={`/bill/${outcome.id}`}
                            prefetch={false}
                            className="text-[12px] text-[#2563EB] hover:underline font-medium"
                          >
                            {outcome.title}
                          </Link>
                        )}
                      </div>
                      {rel.description && (
                        <p className="text-[10px] text-[#94A3B8] mt-1 line-clamp-2">
                          {rel.description}
                        </p>
                      )}
                    </div>
                    {rel.date && (
                      <span className="text-[10px] text-[#CBD5E1] flex-shrink-0">
                        {new Date(rel.date).toLocaleDateString("en-US", {
                          month: "short",
                          year: "numeric",
                          timeZone: "UTC",
                        })}
                      </span>
                    )}
                    {rel.source_url && (
                      <a
                        href={rel.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[9px] text-[#94A3B8] hover:text-[#2563EB] flex-shrink-0"
                        title="View source"
                      >
                        [source]
                      </a>
                    )}
                  </div>
                );
              })}
              {relationships.length === 0 && (
                <p className="text-[12px] text-[#94A3B8] text-center py-4">
                  No relationships found between these entities.
                </p>
              )}
            </div>
          </div>

          {/* Outcomes */}
          {outcomes.length > 0 && (
            <div>
              <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
                Policy Outcomes ({outcomes.length})
              </p>
              <div className="space-y-2">
                {outcomes.map((o) => (
                  <Link
                    key={o.id}
                    href={`/bill/${o.id}`}
                    prefetch={false}
                    className="block p-3 rounded border border-[#F1F5F9] bg-white hover:shadow-sm transition-shadow"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[12px] text-[#10132A]">
                        {o.title}
                      </span>
                      {o.bill_number && (
                        <span className="text-[10px] text-[#94A3B8] font-mono">
                          {o.bill_number}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] px-1.5 py-0.5 rounded uppercase bg-pink-100 text-pink-700">
                        {o.type}
                      </span>
                      {o.status && (
                        <span className="text-[9px] text-[#94A3B8]">
                          {o.status}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* News */}
          {news.length > 0 && (
            <div>
              <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
                Recent News ({news.length})
              </p>
              <div className="space-y-2">
                {news.slice(0, 10).map((article) => (
                  <a
                    key={article.id}
                    href={article.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-3 rounded border border-[#F1F5F9] bg-white hover:shadow-sm transition-shadow"
                  >
                    <p className="text-[12px] text-[#10132A] line-clamp-1">
                      {article.title}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[10px] text-[#94A3B8]">
                        {article.source_domain}
                      </span>
                      <span className="text-[10px] text-[#CBD5E1]">
                        {new Date(article.published_at).toLocaleDateString(
                          "en-US",
                          { month: "short", day: "numeric", year: "numeric" }
                        )}
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Money Flow view */}
      {viewMode === "money" && (
        <div className="space-y-4">
          <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
            Donation Flows ({donationFlows.length} connections)
          </p>

          {donationFlows.length === 0 ? (
            <p className="text-[12px] text-[#94A3B8] text-center py-8">
              No tracked donations found between these entities.
            </p>
          ) : (
            <div className="space-y-2">
              {donationFlows.slice(0, 30).map((flow, i) => {
                const donor = entityMap.get(flow.donor);
                const recip = entityMap.get(flow.recipient);
                const maxTotal = donationFlows[0]?.total || 1;
                const barWidth = Math.max(
                  5,
                  Math.round((flow.total / maxTotal) * 100)
                );
                return (
                  <div
                    key={i}
                    className="p-3 rounded border border-[#F1F5F9] bg-white"
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <Link
                        href={`/entity/${flow.donor}`}
                        prefetch={false}
                        className="text-[12px] text-[#2563EB] hover:underline font-medium truncate"
                      >
                        {donor?.name || "Unknown"}
                      </Link>
                      <span className="text-[10px] text-[#94A3B8]">→</span>
                      <Link
                        href={`/entity/${flow.recipient}`}
                        prefetch={false}
                        className="text-[12px] text-[#2563EB] hover:underline font-medium truncate"
                      >
                        {recip?.name || "Unknown"}
                      </Link>
                      <span className="text-[12px] font-mono text-[#10132A] ml-auto flex-shrink-0">
                        {formatCurrency(flow.total)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-[#F1F5F9] rounded-full h-1.5">
                        <div
                          className="h-1.5 rounded-full bg-[#3B82F6]"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      <span className="text-[9px] text-[#CBD5E1] flex-shrink-0">
                        {flow.count} donation{flow.count !== 1 ? "s" : ""}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-[10px] text-[#CBD5E1] italic mt-4">
            Dollar figures represent QPQ-tracked donations only, not full FEC
            cycle totals.
          </p>
        </div>
      )}

      {/* Timeline view */}
      {viewMode === "timeline" && (
        <div className="space-y-4">
          <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
            Chronological Events ({timelineEvents.length})
          </p>

          {timelineEvents.length === 0 ? (
            <p className="text-[12px] text-[#94A3B8] text-center py-8">
              No dated events found for these entities.
            </p>
          ) : (
            <div className="relative">
              {/* Vertical timeline line */}
              <div className="absolute left-[7px] top-0 bottom-0 w-px bg-[#E2E8F0]" />

              <div className="space-y-3 ml-6">
                {timelineEvents.slice(0, 50).map((event, i) => {
                  const dotColor =
                    event.type === "donation"
                      ? "#3B82F6"
                      : event.type === "outcome"
                        ? "#EF4444"
                        : "#22C55E";
                  return (
                    <div key={i} className="relative pl-4">
                      {/* Dot on the timeline */}
                      <div
                        className="absolute -left-[17px] top-1.5 w-3 h-3 rounded-full border-2 border-white"
                        style={{ backgroundColor: dotColor }}
                      />

                      <div className="p-3 rounded border border-[#F1F5F9] bg-white">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[10px] text-[#CBD5E1] font-mono">
                            {new Date(event.date).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              timeZone: "UTC",
                            })}
                          </span>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded uppercase ${
                              event.type === "donation"
                                ? "bg-blue-50 text-blue-600"
                                : event.type === "outcome"
                                  ? "bg-red-50 text-red-600"
                                  : "bg-green-50 text-green-600"
                            }`}
                          >
                            {event.type}
                          </span>
                        </div>
                        <p className="text-[12px] text-[#10132A]">
                          {event.label}
                        </p>
                        {event.detail && (
                          <p className="text-[10px] text-[#94A3B8] mt-0.5">
                            {event.detail}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
