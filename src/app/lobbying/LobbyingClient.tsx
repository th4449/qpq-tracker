// src/app/lobbying/LobbyingClient.tsx
// Interactive client component for the lobbying hub. Provides tabbed
// views for top spenders, top firms, issue breakdown, bill activity,
// and a spending-by-year trend chart.

"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import type {
  LobbyingSpender,
  LobbyingFirm,
  LobbyingIssueBreakdown,
  BillLobbyingActivity,
} from "@/lib/queries/lobbying";

const ENTITY_COLORS: Record<string, string> = {
  person: "#3B82F6",
  organization: "#22C55E",
  pac: "#F97316",
  government_body: "#EF4444",
  legislative_body: "#A855F7",
  think_tank: "#14B8A6",
  industry: "#6366F1",
};

type Tab = "spenders" | "firms" | "issues" | "bills" | "trends";

export function LobbyingClient({
  topSpenders,
  topFirms,
  issues,
  yearTrend,
  billActivity,
}: {
  topSpenders: LobbyingSpender[];
  topFirms: LobbyingFirm[];
  issues: LobbyingIssueBreakdown[];
  yearTrend: { year: number; total: number; filings: number }[];
  billActivity: BillLobbyingActivity[];
}) {
  const [activeTab, setActiveTab] = useState<Tab>("spenders");

  const tabs: { id: Tab; label: string }[] = [
    { id: "spenders", label: "Top Spenders" },
    { id: "firms", label: "Lobbying Firms" },
    { id: "issues", label: "By Issue" },
    { id: "bills", label: "Bills Lobbied" },
    { id: "trends", label: "Spending Trend" },
  ];

  return (
    <div>
      {/* Tab bar */}
      <div className="flex items-center gap-1 mb-5 border-b border-[#E2E8F0] overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`text-[12px] px-4 py-2.5 border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? "border-[#10132A] text-[#10132A]"
                : "border-transparent text-[#94A3B8] hover:text-[#64748B]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "spenders" && <SpendersTab data={topSpenders} />}
      {activeTab === "firms" && <FirmsTab data={topFirms} />}
      {activeTab === "issues" && <IssuesTab data={issues} />}
      {activeTab === "bills" && <BillsTab data={billActivity} />}
      {activeTab === "trends" && <TrendsTab data={yearTrend} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Top Spenders
// ---------------------------------------------------------------------------

function SpendersTab({ data }: { data: LobbyingSpender[] }) {
  if (data.length === 0) {
    return <EmptyState message="No lobbying spend data is loaded yet." />;
  }

  const maxSpent = Math.max(...data.map((d) => d.total_spent));

  return (
    <div className="space-y-2">
      {data.map((spender, i) => (
        <div
          key={spender.entity_id}
          className="rounded-lg border border-[#E2E8F0] bg-white p-4 hover:border-[#CBD5E1] transition-colors"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] text-[#94A3B8]">
                  #{i + 1}
                </span>
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{
                    backgroundColor:
                      ENTITY_COLORS[spender.entity_type] || "#94A3B8",
                  }}
                />
                <Link
                  href={`/entity/${spender.entity_id}`}
                  prefetch={false}
                  className="text-[14px] text-[#10132A] hover:text-[#3B82F6] transition-colors truncate"
                >
                  {spender.entity_name}
                </Link>
                <span className="text-[10px] text-[#CBD5E1] capitalize">
                  {spender.entity_type.replace("_", " ")}
                </span>
              </div>

              {/* Issue tags */}
              {spender.top_issues.length > 0 && (
                <div className="flex items-center gap-1.5 mt-1.5">
                  {spender.top_issues.map((issue) => (
                    <span
                      key={issue}
                      className="text-[9px] px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#64748B]"
                    >
                      {issue}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="text-right flex-shrink-0">
              <p className="text-[14px] text-[#10132A]">
                {formatDollars(spender.total_spent)}
              </p>
              <p className="text-[10px] text-[#94A3B8]">
                {spender.filing_count} filings counted
              </p>
              {spender.recent_spent > 0 && (
                <p className="text-[10px] text-[#22C55E]">
                  {formatDollars(spender.recent_spent)} recent
                </p>
              )}
            </div>
          </div>

          {/* Bar */}
          <div className="mt-2 h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#3B82F6] rounded-full transition-all"
              style={{
                width: `${(spender.total_spent / maxSpent) * 100}%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Top Firms
// ---------------------------------------------------------------------------

function FirmsTab({ data }: { data: LobbyingFirm[] }) {
  if (data.length === 0) {
    return <EmptyState message="No lobbying firm data available yet." />;
  }

  const maxIncome = Math.max(...data.map((d) => d.total_income));

  return (
    <div className="space-y-2">
      {data.map((firm, i) => (
        <div
          key={firm.entity_id || i}
          className="rounded-lg border border-[#E2E8F0] bg-white p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] text-[#94A3B8]">#{i + 1}</span>
                {firm.entity_id ? (
                  <Link
                    href={`/entity/${firm.entity_id}`}
                    prefetch={false}
                    className="text-[14px] text-[#10132A] hover:text-[#3B82F6] transition-colors"
                  >
                    {firm.registrant_name}
                  </Link>
                ) : (
                  <span className="text-[14px] text-[#10132A]">
                    {firm.registrant_name}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                {firm.client_count} clients
              </p>
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-[14px] text-[#10132A]">
                {formatDollars(firm.total_income)}
              </p>
              <p className="text-[10px] text-[#94A3B8]">
                {firm.filing_count} filings
              </p>
            </div>
          </div>

          <div className="mt-2 h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#F97316] rounded-full"
              style={{
                width: `${(firm.total_income / maxIncome) * 100}%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

function IssuesTab({ data }: { data: LobbyingIssueBreakdown[] }) {
  if (data.length === 0) {
    return <EmptyState message="No issue breakdown data available yet." />;
  }

  const maxSpent = Math.max(...data.map((d) => d.total_spent));

  return (
    <div className="space-y-2">
      <p className="text-[12px] text-[#64748B] leading-relaxed">
        Each figure is the lobbying client spend (LDA, whole filing) on filings that list this issue code. It
        counts the same filings as client totals: a client&rsquo;s own report, or the outside firms&rsquo; reports
        for a quarter when the client filed none. A filing lists about three issue codes on average. Its full
        amount is counted under every one of them, so the totals overlap and do not sum to the headline total.
      </p>
      {data.map((issue) => (
        <div
          key={issue.issue_code}
          className="rounded-lg border border-[#E2E8F0] bg-white p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EEF2FF] text-[#6366F1] font-mono">
                  {issue.issue_code}
                </span>
                <span className="text-[14px] text-[#10132A]">
                  {issue.issue_label}
                </span>
              </div>
              {issue.top_clients.length > 0 && (
                <p className="text-[11px] text-[#94A3B8] mt-1 truncate">
                  Top clients{" "}
                  {issue.top_clients.join(", ")}
                </p>
              )}
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-[14px] text-[#10132A]">
                {formatDollars(issue.total_spent)}
              </p>
              <p className="text-[10px] text-[#94A3B8]">
                spend on {issue.filing_count.toLocaleString()} counted filings listing this issue
              </p>
            </div>
          </div>

          <div className="mt-2 h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#A855F7] rounded-full"
              style={{
                width: `${(issue.total_spent / maxSpent) * 100}%`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bills
// ---------------------------------------------------------------------------

function BillsTab({ data }: { data: BillLobbyingActivity[] }) {
  if (data.length === 0) {
    return <EmptyState message="No bill-level lobbying data is loaded yet." />;
  }

  return (
    <div className="space-y-2">
      {data.map((bill, i) => (
        <div
          key={`${bill.bill_number}_${bill.congress_number}`}
          className="rounded-lg border border-[#E2E8F0] bg-white p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] text-[#94A3B8]">#{i + 1}</span>
                <span className="text-[14px] text-[#10132A] font-mono">
                  {bill.bill_number}
                </span>
                <span className="text-[10px] text-[#CBD5E1]">
                  {bill.congress_number}th Congress
                </span>
              </div>
              {bill.top_clients.length > 0 && (
                <p className="text-[11px] text-[#94A3B8] mt-1 truncate">
                  Lobbied by{" "}
                  {bill.top_clients.join(", ")}
                </p>
              )}
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-[14px] text-[#10132A]">
                {bill.client_count} clients
              </p>
              <p className="text-[10px] text-[#94A3B8]">
                {bill.registrant_count} firms
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Trends (CSS bar chart)
// ---------------------------------------------------------------------------

function TrendsTab({
  data,
}: {
  data: { year: number; total: number; filings: number }[];
}) {
  const maxTotal = useMemo(
    () => Math.max(...data.map((d) => d.total), 1),
    [data],
  );

  if (data.length === 0) {
    return <EmptyState message="No year-over-year trend data available yet." />;
  }

  return (
    <div>
      <p className="text-[12px] text-[#64748B] mb-4">
        Total disclosed lobbying expenditures by year
      </p>

      <div className="flex items-end gap-1" style={{ height: 280 }}>
        {data.map((d) => {
          const heightPct = (d.total / maxTotal) * 100;
          return (
            <div
              key={d.year}
              className="flex-1 flex flex-col items-center justify-end group"
              style={{ height: "100%" }}
            >
              {/* Tooltip on hover */}
              <div className="opacity-0 group-hover:opacity-100 transition-opacity text-center mb-1">
                <p className="text-[10px] text-[#10132A]">
                  {formatDollars(d.total)}
                </p>
                <p className="text-[9px] text-[#94A3B8]">
                  {d.filings} filings counted
                </p>
              </div>

              <div
                className="w-full bg-[#3B82F6] rounded-t-sm min-h-[2px] transition-all group-hover:bg-[#2563EB]"
                style={{ height: `${heightPct}%` }}
              />

              <p className="text-[9px] text-[#94A3B8] mt-1.5 rotate-[-45deg] origin-top-left whitespace-nowrap">
                {d.year}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function EmptyState({ message }: { message: string }) {
  return (
    <div className="border border-dashed border-[#D9DEE4] rounded-lg p-8 text-center">
      <p className="text-[13px] text-[#64748B]">{message}</p>
    </div>
  );
}

function formatDollars(amount: number): string {
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount.toFixed(0)}`;
}
