// src/app/admin/investigations/InvestigationAdminClient.tsx
// Client component for the investigation admin dashboard. Provides
// filtering by status, action buttons for workflow transitions,
// and inline editing of title/summary.

"use client";

import { useState } from "react";
import Link from "next/link";
import type { InvestigationDraft } from "@/lib/queries/investigations";

export function InvestigationAdminClient({
  drafts,
  statusLabels,
  statusColors,
}: {
  drafts: InvestigationDraft[];
  statusLabels: Record<string, string>;
  statusColors: Record<string, string>;
}) {
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [localDrafts, setLocalDrafts] = useState(drafts);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const filtered =
    filterStatus === "all"
      ? localDrafts
      : localDrafts.filter((d) => d.status === filterStatus);

  // Workflow transitions
  async function updateStatus(draftId: string, newStatus: string) {
    setActionLoading(draftId);
    try {
      const res = await fetch("/api/v1/investigations/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId, status: newStatus }),
      });
      if (res.ok) {
        setLocalDrafts((prev) =>
          prev.map((d) =>
            d.id === draftId
              ? { ...d, status: newStatus, updated_at: new Date().toISOString() }
              : d
          )
        );
      }
    } catch {
      // Silently fail — user can retry
    }
    setActionLoading(null);
  }

  // Available status filters
  const statuses = ["all", "draft", "legal_review", "published", "archived"];

  return (
    <div>
      {/* Filter bar */}
      <div className="flex items-center gap-2 mb-5">
        {statuses.map((s) => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={`text-[11px] px-3 py-1.5 rounded transition-colors ${
              filterStatus === s
                ? "bg-[#10132A] text-white"
                : "bg-[#F5F7FA] text-[#64748B] hover:bg-[#E8EBF0]"
            }`}
          >
            {s === "all" ? "All" : statusLabels[s] || s}
            {s !== "all" && (
              <span className="ml-1 text-[10px] opacity-60">
                ({localDrafts.filter((d) => d.status === s).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Draft list */}
      {filtered.length === 0 ? (
        <div className="border border-dashed border-[#D9DEE4] rounded-lg p-8 text-center">
          <p className="text-[13px] text-[#64748B]">
            No investigations match this filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((draft) => {
            const isLoading = actionLoading === draft.id;
            return (
              <div
                key={draft.id}
                className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden"
              >
                <div className="p-4">
                  {/* Header row */}
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wide font-medium ${statusColors[draft.status] || "bg-slate-100 text-slate-600"}`}
                        >
                          {statusLabels[draft.status] || draft.status}
                        </span>
                        {draft.anomaly_ids &&
                          draft.anomaly_ids.length > 0 && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-orange-50 text-orange-600">
                              From Anomaly
                            </span>
                          )}
                        <span className="text-[10px] text-[#CBD5E1]">
                          {draft.entity_ids?.length || 0} entities
                        </span>
                      </div>
                      <h3 className="text-[14px] text-[#10132A] leading-snug">
                        {draft.title}
                      </h3>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-[10px] text-[#CBD5E1]">
                        Updated{" "}
                        {new Date(draft.updated_at).toLocaleDateString(
                          "en-US",
                          { month: "short", day: "numeric" }
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Summary */}
                  {draft.summary && (
                    <p className="text-[11px] text-[#94A3B8] leading-relaxed mb-3 line-clamp-2">
                      {draft.summary}
                    </p>
                  )}

                  {/* Slug */}
                  <p className="text-[10px] text-[#CBD5E1] font-mono mb-3">
                    /investigations/{draft.slug}
                  </p>

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* View button (always available for published/legal_review) */}
                    {(draft.status === "published" ||
                      draft.status === "legal_review") && (
                      <Link
                        href={`/investigations/${draft.slug}`}
                        prefetch={false}
                        className="text-[11px] px-3 py-1.5 rounded border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors"
                      >
                        View
                      </Link>
                    )}

                    {/* Workflow transitions */}
                    {draft.status === "draft" && (
                      <button
                        onClick={() =>
                          updateStatus(draft.id, "legal_review")
                        }
                        disabled={isLoading}
                        className="text-[11px] px-3 py-1.5 rounded bg-purple-600 text-white hover:bg-purple-700 transition-colors disabled:opacity-50"
                      >
                        {isLoading ? "..." : "Send to Legal Review"}
                      </button>
                    )}
                    {draft.status === "legal_review" && (
                      <>
                        <button
                          onClick={() =>
                            updateStatus(draft.id, "published")
                          }
                          disabled={isLoading}
                          className="text-[11px] px-3 py-1.5 rounded bg-green-600 text-white hover:bg-green-700 transition-colors disabled:opacity-50"
                        >
                          {isLoading ? "..." : "Publish"}
                        </button>
                        <button
                          onClick={() => updateStatus(draft.id, "draft")}
                          disabled={isLoading}
                          className="text-[11px] px-3 py-1.5 rounded border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors disabled:opacity-50"
                        >
                          Return to Draft
                        </button>
                      </>
                    )}
                    {draft.status === "published" && (
                      <button
                        onClick={() => updateStatus(draft.id, "archived")}
                        disabled={isLoading}
                        className="text-[11px] px-3 py-1.5 rounded border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors disabled:opacity-50"
                      >
                        {isLoading ? "..." : "Archive"}
                      </button>
                    )}
                    {draft.status === "archived" && (
                      <button
                        onClick={() => updateStatus(draft.id, "draft")}
                        disabled={isLoading}
                        className="text-[11px] px-3 py-1.5 rounded border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors disabled:opacity-50"
                      >
                        {isLoading ? "..." : "Reopen as Draft"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
