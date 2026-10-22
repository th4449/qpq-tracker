// src/app/admin/anomalies/page.tsx
// Admin dashboard showing all detected anomalies. Provides filtering
// by algorithm, severity, and status. Each anomaly card shows linked
// entities, a description, and action buttons for review workflow.
//
// This page uses the service role client, so it shows all anomalies
// including those not yet confirmed (which the public cannot see).

import { getAnomalies, getAnomalyStats } from "@/lib/queries/anomalies";
import { AnomalyDashboardClient } from "./AnomalyDashboardClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Algorithm display labels
const ALGO_LABELS: Record<string, string> = {
  donation_spike: "Donation Spike",
  revolving_door: "Revolving Door",
  vote_donation_corr: "Vote-Donation Correlation",
  lobbying_outcome: "Lobbying-Outcome Alignment",
  sector_concentration: "Sector Concentration",
};

// Severity colors for the badge
const SEVERITY_COLORS: Record<string, string> = {
  critical: "bg-red-100 text-red-800",
  high: "bg-orange-100 text-orange-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-slate-100 text-slate-600",
};

// Status labels
const STATUS_LABELS: Record<string, string> = {
  new: "New",
  reviewed: "Reviewed",
  confirmed: "Confirmed",
  dismissed: "Dismissed",
  investigation: "Under Investigation",
};

export default async function AnomaliesAdminPage() {
  const [anomalies, stats] = await Promise.all([
    getAnomalies({ limit: 200 }),
    getAnomalyStats(),
  ]);

  return (
    <main className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-[14px] font-normal text-[#1A3656]">
            Anomaly Detection Dashboard
          </h1>
          <span className="px-2 py-0.5 text-[9px] uppercase tracking-wider bg-amber-100 text-amber-700 rounded">
            Admin
          </span>
        </div>
        <p className="text-[11px] text-[#64748B] max-w-3xl leading-relaxed">
          Automated detection algorithms scan the QPQ database daily for
          patterns that may indicate corruption, undue influence, or
          conflicts of interest. Each flagged anomaly requires editorial
          review before being published or converted into an investigation.
        </p>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 mb-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">Total Detected</p>
          <p className="text-[18px] text-[#1A3656] mt-1">{stats.total}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">New Today</p>
          <p className="text-[18px] text-[#1A3656] mt-1">{stats.newToday}</p>
        </div>
        <div className="rounded-lg border border-red-200 bg-red-50 p-3">
          <p className="text-[10px] text-red-400 uppercase">Critical</p>
          <p className="text-[18px] text-red-700 mt-1">{stats.bySeverity.critical || 0}</p>
        </div>
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-3">
          <p className="text-[10px] text-orange-400 uppercase">High</p>
          <p className="text-[18px] text-orange-700 mt-1">{stats.bySeverity.high || 0}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">Awaiting Review</p>
          <p className="text-[18px] text-[#1A3656] mt-1">{stats.byStatus.new || 0}</p>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50 p-3">
          <p className="text-[10px] text-green-400 uppercase">Confirmed</p>
          <p className="text-[18px] text-green-700 mt-1">{stats.byStatus.confirmed || 0}</p>
        </div>
      </div>

      {/* Algorithm breakdown */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 mb-8">
        <p className="text-[11px] text-[#64748B] uppercase tracking-wider mb-3">
          Detection by Algorithm
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Object.entries(ALGO_LABELS).map(([key, label]) => (
            <div key={key} className="text-center">
              <p className="text-[16px] text-[#1A3656]">{stats.byAlgorithm[key] || 0}</p>
              <p className="text-[10px] text-[#94A3B8] mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Anomaly list — client component for filtering and actions */}
      <AnomalyDashboardClient
        anomalies={anomalies}
        algoLabels={ALGO_LABELS}
        severityColors={SEVERITY_COLORS}
        statusLabels={STATUS_LABELS}
      />

      {/* Methodology */}
      <div className="mt-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <p className="text-[11px] text-[#64748B] uppercase tracking-wider mb-2">
          Methodology
        </p>
        <div className="text-[10px] text-[#94A3B8] leading-relaxed space-y-2">
          <p>
            Anomalies are detected by automated algorithms and do not
            represent confirmed wrongdoing. Each flagged pattern requires
            editorial review, fact-checking against primary sources, and
            legal review before being published or converted into an
            investigation.
          </p>
          <p>
            Detection algorithms run daily at 3 AM UTC. Duplicate
            detections within a 30-day window are suppressed. All dollar
            figures represent QPQ-tracked donations only, not full FEC
            cycle totals.
          </p>
          <p>
            Score formula varies by algorithm. Donation spike uses the
            ratio of recent-to-historical donation volume. Revolving door
            counts the number of cross-sector employment transitions.
            Vote-donation correlation measures overlap between a
            legislator&apos;s favorable voting sectors and their top donation
            source sectors. Lobbying-outcome alignment counts lobbying
            touches preceding a favorable outcome. Sector concentration
            measures the percentage of tracked donations from a single
            sector.
          </p>
        </div>
      </div>
    </main>
  );
}
