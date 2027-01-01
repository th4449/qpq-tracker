// src/app/lobbying/page.tsx
// Lobbying data hub — shows top spenders, top firms, issue breakdown,
// bill lobbying activity, and spending trends. Data from LobbyView
// (MIT/NSF) and Senate LDA filings.

import type { Metadata } from "next";
import Link from "next/link";
import {
  getLobbyingStats,
  getTopSpenders,
  getTopFirms,
  getIssueBreakdown,
  getLobbyingByYear,
  getBillLobbyingActivity,
} from "@/lib/queries/lobbying";
import { LobbyingClient } from "./LobbyingClient";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Lobbying",
  description:
    "Track federal lobbying spending, top clients, lobbying firms, and which bills attract the most lobbying activity. Data from LobbyView and Senate LDA filings.",
};

export default async function LobbyingPage() {
  const [stats, topSpenders, topFirms, issues, yearTrend, billActivity] =
    await Promise.all([
      getLobbyingStats(),
      getTopSpenders(25),
      getTopFirms(25),
      getIssueBreakdown(20),
      getLobbyingByYear(),
      getBillLobbyingActivity(25),
    ]);

  return (
    <div className="max-w-5xl mx-auto">
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          Federal Lobbying
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl leading-relaxed">
          Federal lobbying spending, the clients and firms behind it, and the
          issues they lobbied on. Data comes from Senate LDA filings and
          LobbyView (MIT/NSF).
        </p>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
        <StatCard
          label="Total Filings"
          value={stats.total_filings.toLocaleString()}
        />
        <StatCard
          label="Total Spent"
          value={formatCurrency(stats.total_spent)}
        />
        <StatCard
          label="Unique Clients"
          value={stats.unique_clients.toLocaleString()}
        />
        <StatCard
          label="Lobbying Firms"
          value={stats.unique_registrants.toLocaleString()}
        />
        <StatCard
          label="Revolving Door"
          value={stats.revolving_door_count.toLocaleString()}
        />
        <StatCard
          label="Year Range"
          value={
            stats.year_range.min && stats.year_range.max
              ? `${stats.year_range.min}–${stats.year_range.max}`
              : "—"
          }
        />
      </div>

      {/* Quick links */}
      <div className="flex items-center gap-3 mb-8">
        <Link
          href="/lobbying/revolving-door"
          className="text-[12px] px-4 py-2 rounded-md bg-[#10132A] text-white hover:bg-[#1a1d3a] transition-colors"
        >
          Revolving Door Explorer
        </Link>
        <Link
          href="/investigations/build"
          className="text-[12px] px-4 py-2 rounded-md border border-[#D9DEE4] text-[#64748B] hover:bg-[#F5F7FA] transition-colors"
        >
          Build Investigation
        </Link>
      </div>

      {/* Interactive client component */}
      <LobbyingClient
        topSpenders={topSpenders}
        topFirms={topFirms}
        issues={issues}
        yearTrend={yearTrend}
        billActivity={billActivity}
      />

      {/* Methodology */}
      <div className="mt-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <p className="text-[11px] text-[#64748B] uppercase tracking-wider mb-2">
          Methodology
        </p>
        <div className="text-[10px] text-[#94A3B8] leading-relaxed space-y-2">
          <p>
            Lobbying data comes from two sources. LDA filings are sourced from
            Senate disclosure records and linked to QPQ entities by name
            matching.{" "}
            <a
              href="https://www.lobbyview.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
            >
              LobbyView
            </a>{" "}
            data is from the MIT/NSF-funded LobbyView project, provided under
            CC-BY-4.0 license. Dollar
            figures represent disclosed lobbying expenditures only and may not
            capture all influence activity. A client that files its own report
            includes what it paid outside firms in that report. So client totals
            count a client&rsquo;s own report for a quarter when it filed one, and
            the outside firms&rsquo; reports otherwise. The firm reports set aside
            stay in the filing count and in each firm&rsquo;s income. Revolving door figures come from the
            covered-position field of Senate LDA filings. Bill-level lobbying shows which
            bills were referenced in lobbying filings, not whether the lobbying
            supported or opposed the bill. The &ldquo;By Issue&rdquo; figures count a
            filing&rsquo;s whole amount under every issue code it lists (about three
            per filing), so they overlap and do not add up to the total.
          </p>
        </div>
      </div>
    </div>
  );
}

// Stat card component
function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
      <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider mb-1">
        {label}
      </p>
      <p className="text-[16px] text-[#10132A] font-normal">{value}</p>
    </div>
  );
}

function formatCurrency(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  }
  if (amount >= 1_000_000) {
    return `$${(amount / 1_000_000).toFixed(1)}M`;
  }
  if (amount >= 1_000) {
    return `$${(amount / 1_000).toFixed(0)}K`;
  }
  return `$${amount.toFixed(0)}`;
}
