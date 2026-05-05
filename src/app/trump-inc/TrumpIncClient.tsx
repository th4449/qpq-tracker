// src/app/trump-inc/TrumpIncClient.tsx
// Client component for the Trump Inc investigation page. Renders donor table,
// PAC cards, policy outcomes with beneficiary connections, key people,
// and a quid-pro-quo connection view showing money→policy links.

"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  TrumpDonor,
  TrumpPac,
  TrumpOutcome,
  TrumpPerson,
} from "./page";
import { EntityGraph } from "@/components/graph/EntityGraph";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function outcomeTypeColor(type: string): string {
  switch (type) {
    case "executive_order":
      return "bg-purple-100 text-purple-800";
    case "executive_action":
      return "bg-indigo-100 text-indigo-800";
    case "legislation":
      return "bg-blue-100 text-blue-800";
    case "regulation":
      return "bg-green-100 text-green-800";
    case "court_ruling":
      return "bg-yellow-100 text-yellow-800";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function entityTypeIcon(type: string): string {
  switch (type) {
    case "person":
      return "👤";
    case "organization":
      return "🏢";
    case "pac":
      return "💰";
    default:
      return "•";
  }
}

type Props = {
  donors: TrumpDonor[];
  pacs: TrumpPac[];
  outcomes: TrumpOutcome[];
  people: TrumpPerson[];
  totalDonated: number;
};

export function TrumpIncClient({
  donors,
  pacs,
  outcomes,
  people,
  totalDonated,
}: Props) {
  const [activeTab, setActiveTab] = useState<
    "donors" | "outcomes" | "connections" | "people" | "network"
  >("donors");
  const [graphEntityId, setGraphEntityId] = useState(pacs[0]?.id ?? "");
  const [search, setSearch] = useState("");

  // Filter donors by search
  const filteredDonors = donors.filter((d) => {
    if (search && !d.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  // Build quid-pro-quo connections: donor → donated → benefited from outcome
  const qpqConnections = donors
    .filter((d) => d.benefitedOutcomes.length > 0)
    .map((d) => ({
      donorId: d.id,
      donorName: d.name,
      donated: d.totalDonated,
      outcomes: d.benefitedOutcomes,
    }))
    .sort((a, b) => b.donated - a.donated);

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
          Trump Inc — Follow the Money
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-3xl">
          An investigation into the financial network surrounding the Trump
          presidency. Tracking mega-donors, Super PACs, dark money groups,
          and the policy outcomes that followed their contributions. Data
          sourced from FEC filings, White House visitor logs, executive
          orders, and public financial disclosures.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            Total donations tracked
          </div>
          <div className="text-xl font-semibold text-[#10132A]">
            {formatCurrency(totalDonated)}
          </div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            Mega-donors
          </div>
          <div className="text-xl font-semibold text-[#10132A]">{donors.length}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            PACs/dark money
          </div>
          <div className="text-xl font-semibold text-[#10132A]">{pacs.length}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            Policy outcomes
          </div>
          <div className="text-xl font-semibold text-[#10132A]">{outcomes.length}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            QPQ connections
          </div>
          <div className="text-xl font-semibold text-red-600">{qpqConnections.length}</div>
        </div>
      </div>

      {/* PAC cards */}
      <div className="mb-8">
        <h2 className="text-[16px] font-semibold text-[#10132A] mb-3">
          Trump-Aligned PACs and Dark Money Groups
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {pacs.map((pac) => (
            <Link
              key={pac.id}
              href={`/entity/${pac.id}`}
              className="bg-white border border-[#D9DEE4] rounded-lg p-4 hover:border-red-400 hover:shadow-sm transition-all"
            >
              <div className="font-medium text-[14px] text-[#10132A] mb-1">
                {pac.name}
              </div>
              <div className="text-[12px] text-[#64748B] mb-2 line-clamp-2">
                {pac.description}
              </div>
              <div className="flex items-center gap-4 text-[12px]">
                <span className="font-semibold text-green-700">
                  {formatCurrency(pac.totalReceived)}
                </span>
                <span className="text-[#64748B]">{pac.donorCount} donors</span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-[#D9DEE4] mb-6">
        <div className="flex gap-6">
          {(["donors", "outcomes", "connections", "people", "network"] as const).map(
            (tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                  activeTab === tab
                    ? "border-red-600 text-red-700"
                    : "border-transparent text-[#64748B] hover:text-[#10132A]"
                }`}
              >
                {tab === "donors"
                  ? "Mega-Donors"
                  : tab === "outcomes"
                    ? "Policy Payoffs"
                    : tab === "connections"
                      ? "Quid Pro Quo"
                      : tab === "people"
                        ? "Key People"
                        : "Network"}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Donors tab */}
      {activeTab === "donors" && (
        <div>
          <div className="flex items-center gap-3 mb-4">
            <input
              type="text"
              placeholder="Search donors..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-[13px] border border-[#D9DEE4] rounded-md px-3 py-1.5 w-64"
            />
            <span className="text-[12px] text-[#64748B]">
              {filteredDonors.length} donors
            </span>
          </div>

          <div className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#D9DEE4] bg-[#F8F9FA]">
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">
                    Donor
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">
                    Type
                  </th>
                  <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">
                    Total donated
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">
                    Top recipient
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">
                    Benefited from
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredDonors.map((d) => (
                  <tr
                    key={d.id}
                    className="border-b border-[#F0F2F4] hover:bg-[#F8F9FA]"
                  >
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/entity/${d.id}`}
                        className="text-blue-700 hover:underline"
                      >
                        {d.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B]">
                      {entityTypeIcon(d.type)} {d.type}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium text-[#10132A]">
                      {formatCurrency(d.totalDonated)}
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B]">
                      {d.recipients[0]?.name ?? "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {d.benefitedOutcomes.length > 0 ? (
                        <span className="text-red-700 text-[12px]">
                          {d.benefitedOutcomes[0]}
                          {d.benefitedOutcomes.length > 1 && (
                            <span className="text-[#64748B]">
                              {" "}
                              +{d.benefitedOutcomes.length - 1} more
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-[#94A3B8]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredDonors.length === 0 && (
              <div className="p-8 text-center text-[#64748B] text-[13px]">
                No donors match the current search.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Policy Payoffs tab */}
      {activeTab === "outcomes" && (
        <div className="space-y-3">
          {outcomes.map((o) => (
            <div
              key={o.id}
              className="bg-white border border-[#D9DEE4] rounded-lg p-4 hover:border-red-300 transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-medium text-[14px] text-[#10132A] mb-1">
                    {o.title}
                  </div>
                  {o.description && (
                    <p className="text-[12px] text-[#64748B] mb-2 line-clamp-2">
                      {o.description}
                    </p>
                  )}
                  <div className="flex items-center gap-3 text-[12px]">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${outcomeTypeColor(o.type)}`}
                    >
                      {o.type.replace(/_/g, " ")}
                    </span>
                    {o.status && (
                      <span className="text-[#64748B]">{o.status}</span>
                    )}
                    {o.beneficiaryCount > 0 && (
                      <span className="text-red-600 font-medium">
                        {o.beneficiaryCount} donor
                        {o.beneficiaryCount === 1 ? "" : "s"} benefited
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
          {outcomes.length === 0 && (
            <div className="p-8 text-center text-[#64748B] text-[13px] border border-dashed border-[#D9DEE4] rounded-lg">
              No policy outcomes tracked yet.
            </div>
          )}
        </div>
      )}

      {/* Quid Pro Quo connections tab */}
      {activeTab === "connections" && (
        <div>
          <p className="text-[13px] text-[#64748B] mb-4">
            Donors who gave money to Trump-aligned PACs and subsequently
            benefited from executive actions, legislation, or regulatory
            decisions. Each row represents a documented money→policy
            connection.
          </p>
          <div className="space-y-3">
            {qpqConnections.map((conn) => (
              <div
                key={conn.donorId}
                className="bg-white border border-red-200 rounded-lg p-4"
              >
                <div className="flex items-center gap-2 mb-2">
                  <Link
                    href={`/entity/${conn.donorId}`}
                    className="font-medium text-[14px] text-blue-700 hover:underline"
                  >
                    {conn.donorName}
                  </Link>
                  <span className="text-[12px] text-[#64748B]">donated</span>
                  <span className="font-semibold text-[14px] text-green-700">
                    {formatCurrency(conn.donated)}
                  </span>
                </div>
                <div className="ml-4 border-l-2 border-red-300 pl-4">
                  <div className="text-[11px] uppercase tracking-wide text-red-600 mb-1">
                    Then benefited from
                  </div>
                  {conn.outcomes.map((outcome, i) => (
                    <div key={i} className="text-[13px] text-[#10132A]">
                      → {outcome}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {qpqConnections.length === 0 && (
              <div className="p-8 text-center text-[#64748B] text-[13px] border border-dashed border-[#D9DEE4] rounded-lg">
                No quid-pro-quo connections documented yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Key People tab */}
      {activeTab === "people" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {people.map((p) => (
            <Link
              key={p.id}
              href={`/entity/${p.id}`}
              className="bg-white border border-[#D9DEE4] rounded-lg p-4 hover:border-red-300 transition-colors"
            >
              <div className="font-medium text-[14px] text-[#10132A] mb-1">
                {p.name}
              </div>
              {p.role && (
                <div className="text-[12px] text-red-700 mb-1">{p.role}</div>
              )}
              {p.description && (
                <p className="text-[12px] text-[#64748B] line-clamp-3">
                  {p.description}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}

      {/* Network tab */}
      {activeTab === "network" && (
        <div>
          <p className="text-[13px] text-[#64748B] mb-4">
            Interactive network graph. Double-click any node to expand its
            connections. Select a PAC to center the graph on.
          </p>
          {pacs.length > 1 && (
            <div className="flex items-center gap-3 mb-4">
              <span className="text-[12px] text-[#64748B]">Center on</span>
              <select
                value={graphEntityId}
                onChange={(e) => setGraphEntityId(e.target.value)}
                className="text-[13px] border border-[#D9DEE4] rounded-md px-3 py-1.5"
              >
                {pacs.map((pac) => (
                  <option key={pac.id} value={pac.id}>
                    {pac.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {graphEntityId && (
            <EntityGraph
              key={graphEntityId}
              entityId={graphEntityId}
              entityName={pacs.find((p) => p.id === graphEntityId)?.name ?? "Unknown"}
            />
          )}
        </div>
      )}

      {/* Methodology note */}
      <p className="text-[11px] text-[#94A3B8] mt-8">
        Data sourced from FEC filings, White House financial disclosures,
        executive orders, Congressional records, and investigative journalism.
        &ldquo;Benefited from&rdquo; connections are documented through public
        reporting showing a donor received a material benefit (contract, policy
        change, appointment, regulatory relief) following their donation. This
        database documents correlations that warrant public scrutiny; it does
        not allege illegality.
      </p>
    </div>
  );
}
