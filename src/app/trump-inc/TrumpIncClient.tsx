// src/app/trump-inc/TrumpIncClient.tsx
// Client component for the Trump Inc page. Renders the donor table (outside
// donors only), transfers between Trump's own committees as a separate
// labelled table, PAC cards, the documented-benefit records with their
// citations and editorial-inference badges, key people, and the network graph.

"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  TrumpDonor,
  TrumpPac,
  TrumpOutcome,
  TrumpPerson,
  TrumpCommitteeTransfer,
  TrumpBenefit,
} from "./page";
import { EntityGraph } from "@/components/graph/EntityGraph";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function fmtDate(s: string | null | undefined): string | null {
  if (!s) return null;
  const d = new Date(s + "T00:00:00");
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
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

// Shown on every benefit record whose evidence is an editorial inference
// (flagged in metadata, or citing only a bare domain rather than a document).
function EditorialBadge() {
  return (
    <span
      className="inline-block text-[9px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 uppercase tracking-wide"
      title="This connection is an editorial inference: no document-level citation is attached"
    >
      Editorial inference
    </span>
  );
}

type Props = {
  donors: TrumpDonor[];
  pacs: TrumpPac[];
  outcomes: TrumpOutcome[];
  people: TrumpPerson[];
  totalDonated: number;
  outsideDonorCount?: number;
  viaConduitTotal?: number;
  committeeTransfers?: TrumpCommitteeTransfer[];
  committeeTransfersTotal?: number;
  outcomesTaggedTotal?: number;
  outcomesFederalRegisterBulk?: number;
  benefits?: TrumpBenefit[];
};

export function TrumpIncClient({
  donors,
  pacs,
  outcomes,
  people,
  totalDonated,
  outsideDonorCount,
  viaConduitTotal = 0,
  committeeTransfers = [],
  committeeTransfersTotal = 0,
  outcomesTaggedTotal = 0,
  outcomesFederalRegisterBulk = 0,
  benefits = [],
}: Props) {
  const [activeTab, setActiveTab] = useState<
    "donors" | "transfers" | "outcomes" | "benefits" | "people" | "network"
  >("donors");
  const [graphEntityId, setGraphEntityId] = useState(pacs[0]?.id ?? "");
  const [search, setSearch] = useState("");

  // Filter donors by search
  const filteredDonors = donors.filter((d) => {
    if (search && !d.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const inferredBenefits = benefits.filter((b) => b.editorialInference).length;
  const donorCount = outsideDonorCount ?? donors.length;

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
          Trump Inc: Follow the Money
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-3xl">
          The financial network around the Trump presidency, as the public
          record shows it. It includes tracked donations to Trump-aligned
          committees and the transfers Trump&apos;s own committees make among
          themselves and to party committees. It also includes the benefit
          records attached to Trump-linked entities, each with its citation. Data comes from FEC filings, Federal Register
          documents and the sources cited on each row.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            Tracked direct giving by outside donors
          </div>
          <div className="text-xl font-semibold text-[#10132A]">
            {formatCurrency(totalDonated)}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-1">
            excludes Trump&apos;s own committees and payment processors
            {viaConduitTotal > 0
              ? `. Another ${formatCurrency(viaConduitTotal)} came through WinRed from donors not itemized here`
              : ""}
          </div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            Outside donors tracked
          </div>
          <div className="text-xl font-semibold text-[#10132A]">{donorCount.toLocaleString("en-US")}</div>
          <div className="text-[10px] text-[#94A3B8] mt-1">
            donors with a gift to one of Trump&apos;s committees on file
          </div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            Committee transfers
          </div>
          <div className="text-xl font-semibold text-[#10132A]">
            {formatCurrency(committeeTransfersTotal)}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-1">
            out of Trump&apos;s own committees. The same money, moved on; not added to the giving
          </div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            PACs / committees
          </div>
          <div className="text-xl font-semibold text-[#10132A]">{pacs.length}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">
            Documented benefits
          </div>
          <div className="text-xl font-semibold text-red-600">{benefits.length}</div>
          <div className="text-[10px] text-[#94A3B8] mt-1">
            {inferredBenefits} of {benefits.length} are editorial inference
          </div>
        </div>
      </div>

      {/* PAC cards */}
      <div className="mb-8">
        <h2 className="text-[16px] font-semibold text-[#10132A] mb-3">
          Trump-Aligned PACs and Committees
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {pacs.map((pac) => (
            <Link
              key={pac.id}
              href={`/entity/${pac.id}`}
              prefetch={false}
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
                <span className="text-[#64748B]">tracked receipts · {pac.donorCount.toLocaleString("en-US")} donors</span>
              </div>
              {(pac.viaConduit ?? 0) > 0 && (
                <div className="mt-1.5 text-[11px] leading-[1.45] text-[#64748B]">
                  {formatCurrency(pac.viaConduit ?? 0)} of this arrived as WinRed lines. The donors behind them are not
                  itemized here, so the donor count leaves them out.
                </div>
              )}
            </Link>
          ))}
        </div>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-[#D9DEE4] mb-6">
        <div className="flex gap-6 overflow-x-auto">
          {(["donors", "transfers", "outcomes", "benefits", "people", "network"] as const).map(
            (tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-2.5 text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === tab
                    ? "border-red-600 text-red-700"
                    : "border-transparent text-[#64748B] hover:text-[#10132A]"
                }`}
              >
                {tab === "donors"
                  ? "Outside Donors"
                  : tab === "transfers"
                    ? "Committee Transfers"
                    : tab === "outcomes"
                      ? "Policy Outcomes"
                      : tab === "benefits"
                        ? "Documented Benefits"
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
          <p className="text-[13px] text-[#64748B] mb-4">
            Every donor outside Trump&apos;s own committees whose tracked giving went to one of those committees,
            the 2025 inaugural committee included. Trump&apos;s joint fundraising committees, the campaign and
            America First Action are not donors. Their outflows are listed under Committee Transfers. WinRed is a
            payment processor and is not a donor: the people who gave through it are listed under their own names
            where their gifts are loaded. Where they are not, the money shows on the committee&apos;s card and stays
            out of this list.
            {donorCount > donors.length
              ? ` The table lists the ${donors.length.toLocaleString("en-US")} largest of ${donorCount.toLocaleString("en-US")} donors. The total above covers all of them.`
              : ""}
          </p>
          <div className="flex items-center gap-3 mb-4">
            <input
              type="text"
              placeholder="Search donors..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-[13px] border border-[#D9DEE4] rounded-md px-3 py-1.5 w-64"
            />
            <span className="text-[12px] text-[#64748B]">
              {filteredDonors.length.toLocaleString("en-US")} {search ? "match" : "listed"}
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
                    Tracked direct giving
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">
                    Top recipient
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">
                    Documented benefit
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
                        prefetch={false}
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
                        <span className="text-[#94A3B8]">none recorded</span>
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

      {/* Committee transfers tab */}
      {activeTab === "transfers" && (
        <div>
          <p className="text-[13px] text-[#64748B] mb-4">
            Money moving out of Trump&apos;s own committees: joint fundraising committees passing receipts to the
            campaign and the RNC, the campaign paying state parties, and America First Action funding MAGA Inc. These are
            FEC committee-to-committee transfers, not donations by outside donors, and are kept out of the donor totals.
            A transfer moves money a committee already took in. A dollar that passes through two committees appears in
            two rows here, so the transfer total is a count of movements, not of new money.
          </p>
          <div className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#D9DEE4] bg-[#F8F9FA]">
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">From</th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">To</th>
                  <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">Transfers (tracked)</th>
                  <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">Rows</th>
                </tr>
              </thead>
              <tbody>
                {committeeTransfers.slice(0, 60).map((t) => (
                  <tr key={`${t.fromId}-${t.toId}`} className="border-b border-[#F0F2F4] hover:bg-[#F8F9FA]">
                    <td className="px-4 py-2.5">
                      <Link href={`/entity/${t.fromId}`} prefetch={false} className="text-blue-700 hover:underline">{t.fromName}</Link>
                    </td>
                    <td className="px-4 py-2.5 text-[#10132A]">
                      {t.toId ? <Link href={`/entity/${t.toId}`} prefetch={false} className="text-blue-700 hover:underline">{t.toName}</Link> : t.toName}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium text-[#10132A]">{formatCurrency(t.amount)}</td>
                    <td className="px-4 py-2.5 text-right text-[#64748B]">{t.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {committeeTransfers.length > 60 && (
              <div className="px-4 py-2.5 text-[12px] text-[#94A3B8] border-t border-[#F0F2F4]">
                Showing the 60 largest of {committeeTransfers.length} transfer pairs; total {formatCurrency(committeeTransfersTotal)}.
              </div>
            )}
            {committeeTransfers.length === 0 && (
              <div className="p-8 text-center text-[#64748B] text-[13px]">No committee transfers on file.</div>
            )}
          </div>
        </div>
      )}

      {/* Policy outcomes tab */}
      {activeTab === "outcomes" && (
        <div>
          <p className="text-[13px] text-[#64748B] mb-4">
            Policy outcomes with a documented benefit record or a curated entry. {outcomesTaggedTotal.toLocaleString()} outcomes
            carry the trump_inc tag in the database. {outcomesFederalRegisterBulk.toLocaleString()} of those are Federal Register
            presidential documents added in bulk. They are not listed here, because a proclamation is not a benefit
            to anyone until a record says who benefited.
          </p>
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
                      {fmtDate(o.date) && <span className="text-[#94A3B8] font-normal"> · {fmtDate(o.date)}</span>}
                    </div>
                    {o.description && (
                      <p className="text-[12px] text-[#64748B] mb-2 line-clamp-3">
                        {o.description}
                      </p>
                    )}
                    <div className="flex items-center gap-3 text-[12px] flex-wrap">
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
                          {o.beneficiaryCount} benefit record
                          {o.beneficiaryCount === 1 ? "" : "s"}
                        </span>
                      )}
                      {o.officialUrl && (
                        <a href={o.officialUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
                          official record →
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {outcomes.length === 0 && (
              <div className="p-8 text-center text-[#64748B] text-[13px] border border-dashed border-[#D9DEE4] rounded-lg">
                No policy outcomes with a benefit record yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Documented benefits tab */}
      {activeTab === "benefits" && (
        <div>
          <p className="text-[13px] text-[#64748B] mb-4">
            Every &ldquo;benefited&rdquo; record in the database whose subject is a Trump-linked entity, with the
            evidence attached to it. A record carries the Editorial inference badge when it is flagged as such or cites
            only a website rather than a document. None of these rows is a donor.
          </p>
          <div className="space-y-3">
            {benefits.map((b) => (
              <div
                key={b.relationshipId}
                className={`bg-white border rounded-lg p-4 ${b.editorialInference ? "border-amber-200" : "border-red-200"}`}
              >
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <Link
                    href={`/entity/${b.sourceId}`}
                    prefetch={false}
                    className="font-medium text-[14px] text-blue-700 hover:underline"
                  >
                    {b.sourceName}
                  </Link>
                  <span className="text-[12px] text-[#64748B]">recorded as benefiting from</span>
                  {b.outcomeId ? (
                    <Link href={`/entity/${b.outcomeId}`} prefetch={false} className="font-medium text-[14px] text-[#10132A] hover:underline">
                      {b.outcomeTitle ?? "an outcome"}
                    </Link>
                  ) : (
                    <span className="text-[13px] text-[#94A3B8] italic">no outcome linked</span>
                  )}
                  {fmtDate(b.outcomeDate) && <span className="text-[12px] text-[#94A3B8]">({fmtDate(b.outcomeDate)})</span>}
                  {b.editorialInference && <EditorialBadge />}
                </div>
                {b.description && (
                  <p className="text-[13px] text-[#3A3530] ml-4 border-l-2 pl-4 leading-relaxed" style={{ borderColor: b.editorialInference ? "#FCD34D" : "#FCA5A5" }}>
                    {b.description}
                  </p>
                )}
                <div className="ml-4 pl-4 mt-2 text-[11px] text-[#94A3B8] flex items-center gap-3 flex-wrap">
                  {b.sourceUrl ? (
                    <a href={b.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline">
                      cited: {b.sourceUrl.replace(/^https?:\/\//, "")}
                    </a>
                  ) : (
                    <span>no citation attached</span>
                  )}
                  {b.evidenceType && <span>evidence type: {b.evidenceType.replace(/_/g, " ")}</span>}
                </div>
              </div>
            ))}
            {benefits.length === 0 && (
              <div className="p-8 text-center text-[#64748B] text-[13px] border border-dashed border-[#D9DEE4] rounded-lg">
                No benefit records documented yet.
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
              prefetch={false}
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
        Donations and transfers come from FEC filings. Outcomes come from the Federal Register and the official
        records cited on each row. &ldquo;Benefited&rdquo; records are editorial connections drawn from public reporting.
        Where a row cites only a website rather than a specific document, it is marked as editorial inference. This
        page documents timing and relationships that warrant public scrutiny. It does not allege that any donation
        produced any outcome, and it does not allege illegality.
      </p>
    </div>
  );
}
