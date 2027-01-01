// src/app/investigations/page.tsx
// Index page listing both curated investigation paths (from code) and
// database-driven investigations (from investigation_drafts table).
// Only drafts with status 'published' are listed (getPublishedInvestigations)
// and only those render at /investigations/[slug].

import type { Metadata } from "next";
import Link from "next/link";
import { getAllInvestigations } from "@/lib/investigations";
import { getPublishedInvestigations } from "@/lib/queries/investigations";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Investigations",
  description:
    "Curated investigations trace documented money flows from donors through PACs and lobbyists to policy outcomes. Each step shows its record.",
};

const SECTOR_LABELS: Record<string, string> = {
  crypto: "Crypto",
  israel_lobby: "Israel Lobby",
  pharma: "Pharma",
  defense: "Defense",
  anomaly: "Anomaly-Detected",
};

// Accent color for database-driven investigations that lack one
const DEFAULT_ACCENT = "#6366F1";

// Status badge colors
const STATUS_COLORS: Record<string, string> = {
  draft: "bg-amber-100 text-amber-700",
  legal_review: "bg-purple-100 text-purple-700",
  published: "bg-green-100 text-green-700",
  archived: "bg-slate-100 text-slate-500",
};

export default async function InvestigationsPage() {
  const curated = getAllInvestigations();
  const dbDrafts = await getPublishedInvestigations();

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          Investigations
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl leading-relaxed">
          Each investigation traces documented money flows from donors
          through PACs and lobbyists to policy outcomes. It walks through the
          record step by step: who gave, who spent for or against whom, and
          what was voted or enacted. Every stop carries its source. The
          trails show sequence and proximity, not cause.
        </p>
        <div className="mt-4">
          <Link
            href="/investigations/build"
            className="inline-flex items-center gap-2 text-[12px] px-4 py-2 rounded-md bg-[#10132A] text-white hover:bg-[#1a1a2e] transition-colors"
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="w-4 h-4"
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M8 5v6M5 8h6" />
            </svg>
            Build Your Own Investigation
          </Link>
        </div>
      </div>

      {/* Curated investigations */}
      {curated.length > 0 && (
        <div className="mb-10">
          <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
            Curated Paths
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {curated.map((inv) => (
              <Link
                key={inv.slug}
                href={`/investigations/${inv.slug}`}
                prefetch={false}
                className="group block bg-white border border-[#D9DEE4] rounded-lg overflow-hidden hover:shadow-md transition-shadow"
              >
                <div
                  className="h-1.5"
                  style={{ backgroundColor: inv.accentColor }}
                />
                <div className="p-5">
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium"
                      style={{
                        backgroundColor: `${inv.accentColor}18`,
                        color: inv.accentColor,
                      }}
                    >
                      {SECTOR_LABELS[inv.sector] || inv.sector}
                    </span>
                    <span className="text-[10px] text-[#94A3B8]">
                      {inv.stops.length} stops
                    </span>
                  </div>
                  <h2 className="text-[16px] font-normal text-[#10132A] mb-1 group-hover:text-[#2563EB] transition-colors">
                    {inv.title}
                  </h2>
                  <p className="text-[12px] text-[#64748B] mb-0.5">
                    {inv.subtitle}
                  </p>
                  <p className="text-[12px] text-[#94A3B8] mt-3 leading-relaxed line-clamp-3">
                    {inv.description}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Database-driven investigations (from anomaly detection or editorial) */}
      {dbDrafts.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] mb-3 font-medium">
            Data-Driven Investigations
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {dbDrafts.map((draft) => (
              <Link
                key={draft.slug}
                href={`/investigations/${draft.slug}`}
                prefetch={false}
                className="group block bg-white border border-[#D9DEE4] rounded-lg overflow-hidden hover:shadow-md transition-shadow"
              >
                <div
                  className="h-1.5"
                  style={{ backgroundColor: DEFAULT_ACCENT }}
                />
                <div className="p-5">
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium ${STATUS_COLORS[draft.status] || STATUS_COLORS.published}`}
                    >
                      {draft.anomaly_ids && draft.anomaly_ids.length > 0
                        ? "Anomaly-Detected"
                        : "Investigation"}
                    </span>
                    <span className="text-[10px] text-[#94A3B8]">
                      {draft.entity_ids?.length || 0} entities
                    </span>
                  </div>
                  <h2 className="text-[16px] font-normal text-[#10132A] mb-1 group-hover:text-[#2563EB] transition-colors">
                    {draft.title}
                  </h2>
                  <p className="text-[12px] text-[#94A3B8] mt-2 leading-relaxed line-clamp-3">
                    {draft.summary || "Investigation details available inside."}
                  </p>
                  <p className="text-[10px] text-[#CBD5E1] mt-2">
                    Updated{" "}
                    {new Date(draft.updated_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {curated.length === 0 && dbDrafts.length === 0 && (
        <div className="border border-dashed border-[#D9DEE4] rounded-lg p-8 text-center">
          <p className="text-[13px] text-[#64748B]">
            No investigations published yet. Check back soon, or build your own
            using the button above.
          </p>
        </div>
      )}
    </div>
  );
}
