// src/app/israel-lobby/IsraelLobbyClient.tsx
// Client component for the Israel Lobby page. Renders PAC spending
// breakdown, candidate recipients, policy outcomes, and organizations
// in an interactive, filterable interface.

"use client";

import { useState } from "react";
import Link from "next/link";
import type { LobbyPac, LobbyRecipient, LobbyOutcome, LobbyOrg } from "./page";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

// Status badge colors
function statusColor(status: string | null): string {
  switch (status) {
    case "enacted":
      return "bg-green-100 text-green-800";
    case "passed":
      return "bg-blue-100 text-blue-800";
    case "introduced":
      return "bg-yellow-100 text-yellow-800";
    case "failed":
      return "bg-red-100 text-red-800";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function partyColor(party: string | null): string {
  if (!party) return "text-gray-600";
  const p = party.charAt(0).toUpperCase();
  if (p === "D") return "text-blue-700";
  if (p === "R") return "text-red-700";
  return "text-gray-600";
}

type Props = {
  pacs: LobbyPac[];
  recipients: LobbyRecipient[];
  outcomes: LobbyOutcome[];
  orgs: LobbyOrg[];
};

export function IsraelLobbyClient({ pacs, recipients, outcomes, orgs }: Props) {
  const [activeTab, setActiveTab] = useState<"spending" | "bills" | "orgs">("spending");
  const [partyFilter, setPartyFilter] = useState<"all" | "D" | "R">("all");
  const [search, setSearch] = useState("");

  const totalSpent = pacs.reduce((sum, p) => sum + p.totalSpent, 0);
  const totalRecipients = recipients.length;

  // Filter recipients
  const filteredRecipients = recipients.filter((r) => {
    if (partyFilter !== "all" && r.party?.charAt(0).toUpperCase() !== partyFilter) return false;
    if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
          Israel Lobby Influence Tracker
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-3xl">
          Tracking AIPAC, United Democracy Project, DMFI, and other
          pro-Israel PAC spending on congressional candidates and their
          connections to Israel-related legislation. Data sourced from FEC
          filings and congressional vote records.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">Total PAC spending</div>
          <div className="text-xl font-semibold text-[#10132A]">{formatCurrency(totalSpent)}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">PACs tracked</div>
          <div className="text-xl font-semibold text-[#10132A]">{pacs.length}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">Recipients</div>
          <div className="text-xl font-semibold text-[#10132A]">{totalRecipients}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">Policy outcomes</div>
          <div className="text-xl font-semibold text-[#10132A]">{outcomes.length}</div>
        </div>
      </div>

      {/* PAC cards */}
      <div className="mb-8">
        <h2 className="text-[16px] font-semibold text-[#10132A] mb-3">Major PACs</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {pacs.map((pac) => (
            <Link
              key={pac.id}
              href={`/entity/${pac.id}`}
              className="bg-white border border-[#D9DEE4] rounded-lg p-4 hover:border-blue-400 hover:shadow-sm transition-all"
            >
              <div className="font-medium text-[14px] text-[#10132A] mb-1">{pac.name}</div>
              <div className="text-[12px] text-[#64748B] mb-2 line-clamp-2">{pac.description}</div>
              <div className="flex items-center gap-4 text-[12px]">
                <span className="font-semibold text-green-700">{formatCurrency(pac.totalSpent)}</span>
                <span className="text-[#64748B]">{pac.recipientCount} recipients</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-[#D9DEE4] mb-6">
        <div className="flex gap-6">
          {(["spending", "bills", "orgs"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`pb-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-[#64748B] hover:text-[#10132A]"
              }`}
            >
              {tab === "spending" ? "Spending by Candidate" : tab === "bills" ? "Bills & Outcomes" : "Organizations"}
            </button>
          ))}
        </div>
      </div>

      {/* Spending tab */}
      {activeTab === "spending" && (
        <div>
          <div className="flex items-center gap-3 mb-4">
            <input
              type="text"
              placeholder="Search candidates..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-[13px] border border-[#D9DEE4] rounded-md px-3 py-1.5 w-64"
            />
            <select
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value as "all" | "D" | "R")}
              className="text-[13px] border border-[#D9DEE4] rounded-md px-3 py-1.5"
            >
              <option value="all">All parties</option>
              <option value="D">Democrats</option>
              <option value="R">Republicans</option>
            </select>
            <span className="text-[12px] text-[#64748B]">
              {filteredRecipients.length} candidates
            </span>
          </div>

          <div className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#D9DEE4] bg-[#F8F9FA]">
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">Candidate</th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">Party</th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">State</th>
                  <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">Total received</th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">Top donor</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecipients.slice(0, 100).map((r) => (
                  <tr key={r.id} className="border-b border-[#F0F2F4] hover:bg-[#F8F9FA]">
                    <td className="px-4 py-2.5">
                      <Link href={`/entity/${r.id}`} className="text-blue-700 hover:underline">
                        {r.name}
                      </Link>
                    </td>
                    <td className={`px-4 py-2.5 font-medium ${partyColor(r.party)}`}>
                      {r.party?.charAt(0) ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B]">{r.state ?? "—"}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-[#10132A]">
                      {formatCurrency(r.totalReceived)}
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B]">
                      {r.donors[0]?.pacName ?? "—"}
                      {r.donors[0] && (
                        <span className="ml-1 text-[11px]">({formatCurrency(r.donors[0].amount)})</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredRecipients.length === 0 && (
              <div className="p-8 text-center text-[#64748B] text-[13px]">
                No candidates match the current filters.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bills & Outcomes tab */}
      {activeTab === "bills" && (
        <div className="space-y-3">
          {outcomes.map((o) => (
            <div
              key={o.id}
              className="bg-white border border-[#D9DEE4] rounded-lg p-4 hover:border-blue-300 transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-medium text-[14px] text-[#10132A] mb-1">{o.title}</div>
                  {o.description && (
                    <p className="text-[12px] text-[#64748B] mb-2 line-clamp-2">{o.description}</p>
                  )}
                  <div className="flex items-center gap-3 text-[12px]">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${statusColor(o.status)}`}>
                      {o.status ?? "unknown"}
                    </span>
                    <span className="text-[#64748B]">{o.type}</span>
                    {o.voteCount > 0 && (
                      <span className="text-[#64748B]">{o.voteCount} recorded votes</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
          {outcomes.length === 0 && (
            <div className="p-8 text-center text-[#64748B] text-[13px] border border-dashed border-[#D9DEE4] rounded-lg">
              No Israel lobby policy outcomes tracked yet.
            </div>
          )}
        </div>
      )}

      {/* Organizations tab */}
      {activeTab === "orgs" && (
        <div className="space-y-3">
          {orgs.map((o) => (
            <Link
              key={o.id}
              href={`/entity/${o.id}`}
              className="block bg-white border border-[#D9DEE4] rounded-lg p-4 hover:border-blue-300 transition-colors"
            >
              <div className="font-medium text-[14px] text-[#10132A] mb-1">{o.name}</div>
              {o.description && (
                <p className="text-[12px] text-[#64748B] line-clamp-3">{o.description}</p>
              )}
            </Link>
          ))}
        </div>
      )}

      <p className="text-[11px] text-[#94A3B8] mt-8">
        Data sourced from FEC filings, Congress.gov vote records, and public reporting.
        Spending figures reflect tracked donations only and may not represent total PAC expenditures.
      </p>
    </div>
  );
}
