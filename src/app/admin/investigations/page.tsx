// src/app/admin/investigations/page.tsx
// Admin dashboard for managing investigation drafts. Shows all drafts
// (including unpublished) with status workflow, entity management,
// and ability to create new investigations or edit existing ones.

import Link from "next/link";
import {
  getInvestigationDrafts,
  getInvestigationStats,
} from "@/lib/queries/investigations";
import { InvestigationAdminClient } from "./InvestigationAdminClient";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

// Status display config
const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  legal_review: "Legal Review",
  published: "Published",
  archived: "Archived",
};

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-amber-100 text-amber-700",
  legal_review: "bg-purple-100 text-purple-700",
  published: "bg-green-100 text-green-700",
  archived: "bg-slate-100 text-slate-500",
};

export default async function InvestigationsAdminPage() {
  const [drafts, stats] = await Promise.all([
    getInvestigationDrafts({ limit: 200 }),
    getInvestigationStats(),
  ]);

  return (
    <main className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-[14px] font-normal text-[#1A3656]">
            Investigation Editorial Dashboard
          </h1>
          <span className="px-2 py-0.5 text-[9px] uppercase tracking-wider bg-amber-100 text-amber-700 rounded">
            Admin
          </span>
        </div>
        <p className="text-[11px] text-[#64748B] max-w-3xl leading-relaxed">
          Manage investigation drafts created from anomaly detection or
          editorial research. Each draft goes through a workflow — draft,
          legal review, published — before being visible to the public.
          Published investigations appear on the main investigations page.
        </p>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">Total</p>
          <p className="text-[18px] text-[#1A3656] mt-1">{stats.total}</p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-[10px] text-amber-400 uppercase">Drafts</p>
          <p className="text-[18px] text-amber-700 mt-1">
            {stats.byStatus.draft || 0}
          </p>
        </div>
        <div className="rounded-lg border border-purple-200 bg-purple-50 p-3">
          <p className="text-[10px] text-purple-400 uppercase">Legal Review</p>
          <p className="text-[18px] text-purple-700 mt-1">
            {stats.byStatus.legal_review || 0}
          </p>
        </div>
        <div className="rounded-lg border border-green-200 bg-green-50 p-3">
          <p className="text-[10px] text-green-400 uppercase">Published</p>
          <p className="text-[18px] text-green-700 mt-1">
            {stats.byStatus.published || 0}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
          <p className="text-[10px] text-[#94A3B8] uppercase">Archived</p>
          <p className="text-[18px] text-[#1A3656] mt-1">
            {stats.byStatus.archived || 0}
          </p>
        </div>
      </div>

      {/* Client component for filtering and actions */}
      <InvestigationAdminClient
        drafts={drafts}
        statusLabels={STATUS_LABELS}
        statusColors={STATUS_COLORS}
      />

      {/* Quick actions */}
      <div className="mt-8 flex items-center gap-3">
        <Link
          href="/investigations/build"
          className="text-[12px] px-4 py-2 rounded-md bg-[#10132A] text-white hover:bg-[#1a1a2e] transition-colors"
        >
          Create New Investigation
        </Link>
        <Link
          href="/admin/anomalies"
          className="text-[12px] px-4 py-2 rounded-md border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors"
        >
          View Anomalies
        </Link>
        <Link
          href="/investigations"
          className="text-[12px] px-4 py-2 rounded-md border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors"
        >
          View Public Page
        </Link>
      </div>
    </main>
  );
}
