// src/app/admin/anomalies/AnomalyDashboardClient.tsx
// Client component that renders the filterable, interactive anomaly list.
// Handles status changes, filtering by algorithm/severity/status, and
// the one-click "Convert to Investigation" action.

"use client";

import { useState } from "react";
import Link from "next/link";

interface EntityRef {
  id: string;
  name: string;
  type: string;
}

interface AnomalyItem {
  id: string;
  algorithm: string;
  severity: string;
  title: string;
  description: string | null;
  entity_ids: string[];
  score: number;
  status: string;
  metadata: Record<string, unknown>;
  investigation_draft_id: string | null;
  detected_at: string;
  reviewed_at: string | null;
  entityNames: EntityRef[];
}

interface Props {
  anomalies: AnomalyItem[];
  algoLabels: Record<string, string>;
  severityColors: Record<string, string>;
  statusLabels: Record<string, string>;
}

const ENTITY_TYPE_COLORS: Record<string, string> = {
  person: "text-blue-600",
  organization: "text-green-600",
  pac: "text-orange-600",
  government_body: "text-red-600",
  legislative_body: "text-purple-600",
  think_tank: "text-teal-600",
};

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function AnomalyDashboardClient({
  anomalies,
  algoLabels,
  severityColors,
  statusLabels,
}: Props) {
  const [filterAlgo, setFilterAlgo] = useState<string>("all");
  const [filterSeverity, setFilterSeverity] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [localAnomalies, setLocalAnomalies] = useState(anomalies);

  // Filter anomalies
  const filtered = localAnomalies.filter((a) => {
    if (filterAlgo !== "all" && a.algorithm !== filterAlgo) return false;
    if (filterSeverity !== "all" && a.severity !== filterSeverity) return false;
    if (filterStatus !== "all" && a.status !== filterStatus) return false;
    return true;
  });

  // Update anomaly status
  async function updateStatus(anomalyId: string, newStatus: string) {
    setUpdatingId(anomalyId);
    try {
      const res = await fetch("/api/v1/anomalies/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: anomalyId, status: newStatus }),
      });
      if (res.ok) {
        setLocalAnomalies((prev) =>
          prev.map((a) =>
            a.id === anomalyId
              ? { ...a, status: newStatus, reviewed_at: new Date().toISOString() }
              : a
          )
        );
      }
    } catch {
      // Silent fail — admin will retry
    }
    setUpdatingId(null);
  }

  // Convert anomaly to investigation draft
  async function convertToInvestigation(anomalyId: string) {
    setUpdatingId(anomalyId);
    try {
      const res = await fetch("/api/v1/anomalies/to-investigation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anomalyId }),
      });
      if (res.ok) {
        const data = await res.json();
        setLocalAnomalies((prev) =>
          prev.map((a) =>
            a.id === anomalyId
              ? {
                  ...a,
                  status: "investigation",
                  investigation_draft_id: data.investigationId,
                }
              : a
          )
        );
      }
    } catch {
      // Silent fail
    }
    setUpdatingId(null);
  }

  const algorithms = ["all", ...Object.keys(algoLabels)];
  const severities = ["all", "critical", "high", "medium", "low"];
  const statuses = ["all", ...Object.keys(statusLabels)];

  return (
    <div>
      {/* Filters */}
      <div className="flex flex-wrap gap-4 mb-6">
        {/* Algorithm filter */}
        <div>
          <label className="text-[10px] text-[#94A3B8] uppercase block mb-1">
            Algorithm
          </label>
          <select
            value={filterAlgo}
            onChange={(e) => setFilterAlgo(e.target.value)}
            className="text-[11px] text-[#1A3656] border border-[#E2E8F0] rounded-md px-2 py-1.5 bg-white"
          >
            {algorithms.map((a) => (
              <option key={a} value={a}>
                {a === "all" ? "All Algorithms" : algoLabels[a] || a}
              </option>
            ))}
          </select>
        </div>

        {/* Severity filter */}
        <div>
          <label className="text-[10px] text-[#94A3B8] uppercase block mb-1">
            Severity
          </label>
          <select
            value={filterSeverity}
            onChange={(e) => setFilterSeverity(e.target.value)}
            className="text-[11px] text-[#1A3656] border border-[#E2E8F0] rounded-md px-2 py-1.5 bg-white"
          >
            {severities.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "All Severities" : s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
        </div>

        {/* Status filter */}
        <div>
          <label className="text-[10px] text-[#94A3B8] uppercase block mb-1">
            Status
          </label>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="text-[11px] text-[#1A3656] border border-[#E2E8F0] rounded-md px-2 py-1.5 bg-white"
          >
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "All Statuses" : statusLabels[s] || s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end">
          <p className="text-[11px] text-[#94A3B8]">
            Showing {filtered.length} of {localAnomalies.length} anomalies
          </p>
        </div>
      </div>

      {/* Anomaly cards */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-[11px] text-[#94A3B8]">
          No anomalies match the current filters.
          {localAnomalies.length === 0 &&
            " Run the detection cron to populate this dashboard."}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((anomaly) => {
            const isUpdating = updatingId === anomaly.id;
            return (
              <div
                key={anomaly.id}
                className="rounded-lg border border-[#E2E8F0] bg-white p-4 hover:border-[#CBD5E1] transition-colors"
              >
                {/* Top row — algorithm badge, severity, score, date */}
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <span className="px-2 py-0.5 text-[9px] uppercase tracking-wider bg-[#F1F5F9] text-[#64748B] rounded">
                    {algoLabels[anomaly.algorithm] || anomaly.algorithm}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[9px] uppercase tracking-wider rounded ${
                      severityColors[anomaly.severity] || "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {anomaly.severity}
                  </span>
                  <span className="text-[10px] text-[#94A3B8]">
                    Score {(anomaly.score * 100).toFixed(0)}%
                  </span>
                  <span className="text-[10px] text-[#94A3B8] ml-auto">
                    {fmtDate(anomaly.detected_at)}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[9px] rounded ${
                      anomaly.status === "new"
                        ? "bg-blue-50 text-blue-600"
                        : anomaly.status === "confirmed"
                        ? "bg-green-50 text-green-600"
                        : anomaly.status === "dismissed"
                        ? "bg-slate-50 text-slate-400"
                        : anomaly.status === "investigation"
                        ? "bg-purple-50 text-purple-600"
                        : "bg-slate-50 text-slate-500"
                    }`}
                  >
                    {statusLabels[anomaly.status] || anomaly.status}
                  </span>
                </div>

                {/* Title */}
                <p className="text-[12px] text-[#1A3656] mb-1">
                  {anomaly.title}
                </p>

                {/* Linked entities */}
                {anomaly.entityNames.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {anomaly.entityNames.slice(0, 8).map((e) => (
                      <Link
                        key={e.id}
                        href={`/entity/${e.id}`}
                        prefetch={false}
                        className={`text-[10px] px-1.5 py-0.5 rounded bg-[#F8FAFC] hover:bg-[#F1F5F9] transition-colors ${
                          ENTITY_TYPE_COLORS[e.type] || "text-[#64748B]"
                        }`}
                      >
                        {e.name}
                      </Link>
                    ))}
                    {anomaly.entityNames.length > 8 && (
                      <span className="text-[10px] text-[#94A3B8] py-0.5">
                        +{anomaly.entityNames.length - 8} more
                      </span>
                    )}
                  </div>
                )}

                {/* Description */}
                {anomaly.description && (
                  <p className="text-[10px] text-[#64748B] leading-relaxed mb-3">
                    {anomaly.description}
                  </p>
                )}

                {/* Action buttons */}
                <div className="flex gap-2 flex-wrap">
                  {anomaly.status === "new" && (
                    <>
                      <button
                        onClick={() => updateStatus(anomaly.id, "confirmed")}
                        disabled={isUpdating}
                        className="px-3 py-1 text-[10px] rounded bg-green-50 text-green-700 hover:bg-green-100 transition-colors disabled:opacity-50"
                      >
                        {isUpdating ? "..." : "Confirm"}
                      </button>
                      <button
                        onClick={() => updateStatus(anomaly.id, "reviewed")}
                        disabled={isUpdating}
                        className="px-3 py-1 text-[10px] rounded bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-50"
                      >
                        {isUpdating ? "..." : "Mark Reviewed"}
                      </button>
                      <button
                        onClick={() => updateStatus(anomaly.id, "dismissed")}
                        disabled={isUpdating}
                        className="px-3 py-1 text-[10px] rounded bg-slate-50 text-slate-500 hover:bg-slate-100 transition-colors disabled:opacity-50"
                      >
                        {isUpdating ? "..." : "Dismiss"}
                      </button>
                    </>
                  )}
                  {(anomaly.status === "confirmed" || anomaly.status === "reviewed") &&
                    !anomaly.investigation_draft_id && (
                      <button
                        onClick={() => convertToInvestigation(anomaly.id)}
                        disabled={isUpdating}
                        className="px-3 py-1 text-[10px] rounded bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors disabled:opacity-50"
                      >
                        {isUpdating ? "..." : "Convert to Investigation"}
                      </button>
                    )}
                  {anomaly.investigation_draft_id && (
                    <span className="px-3 py-1 text-[10px] text-purple-500">
                      Investigation draft created
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
