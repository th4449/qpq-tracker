// src/app/israel-lobby/IsraelLobbyClient.tsx
// Client component for the Israel Lobby page. Renders each PAC's tracked
// money by kind (direct contributions, IE support, IE oppose, transfers to
// other committees: separate labelled numbers, never summed), an FEC
// cross-reference that compares tracked money with FEC totals for the same
// cycle, the candidate recipients, transfers, policy outcomes and
// organizations.

"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  LobbyPac,
  LobbyRecipient,
  LobbyTransfer,
  LobbyOutcome,
  LobbyOrg,
} from "./page";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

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

// Signed percentage difference of a tracked total against the FEC figure.
export function pctDiff(tracked: number, fec: number | null): number | null {
  if (fec == null || !(fec > 0)) return null;
  return ((tracked - fec) / fec) * 100;
}

function fmtPct(p: number | null): string {
  if (p == null) return "—";
  const sign = p > 0 ? "+" : "";
  return `${sign}${Math.round(p)}%`;
}

// One line of the FEC cross-reference. Both figures cover the same cycle.
// The percentage shows only when the FEC figure is above zero.
function FecCompareLine({ label, tracked, fec }: { label: string; tracked: number; fec: number | null }) {
  const diff = pctDiff(tracked, fec);
  return (
    <div>
      {label}: tracked {formatCurrency(tracked)} vs FEC {fec != null ? formatCurrency(fec) : "—"}
      {diff != null && (
        <>
          {" "}
          <span className={Math.abs(diff) > 10 ? "text-[#7A1D1D] font-medium" : ""}>({fmtPct(diff)})</span>
        </>
      )}
    </div>
  );
}

const KIND_LABEL: Record<"direct" | "ie_support" | "ie_oppose", string> = {
  direct: "direct",
  ie_support: "IE support",
  ie_oppose: "IE oppose",
};

type Props = {
  pacs: LobbyPac[];
  recipients: LobbyRecipient[];
  transfers: LobbyTransfer[];
  outcomes: LobbyOutcome[];
  orgs: LobbyOrg[];
  ieCycleLabel: string | null;
};

type SortKey = "direct" | "ie_support" | "opposed";

export function IsraelLobbyClient({ pacs, recipients, transfers, outcomes, orgs, ieCycleLabel }: Props) {
  const [activeTab, setActiveTab] = useState<"spending" | "transfers" | "bills" | "orgs">("spending");
  const [partyFilter, setPartyFilter] = useState<"all" | "D" | "R">("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("direct");

  const totalDirect = pacs.reduce((sum, p) => sum + p.totalDirect, 0);
  const totalIeSupport = pacs.reduce((sum, p) => sum + p.totalIeSupport, 0);
  const totalOppose = pacs.reduce((sum, p) => sum + p.totalOppose, 0);
  const totalTransfers = pacs.reduce((sum, p) => sum + p.totalTransfers, 0);
  const candidateRecipients = recipients.filter((r) => r.recipientKind === "candidate").length;
  const committeeRecipients = recipients.length - candidateRecipients;

  const sortValue = (r: LobbyRecipient) =>
    sortBy === "direct" ? r.totalDirect : sortBy === "ie_support" ? r.totalIeSupport : r.totalOpposed;

  const filteredRecipients = recipients
    .filter((r) => {
      if (partyFilter !== "all" && r.party?.charAt(0).toUpperCase() !== partyFilter) return false;
      if (search && !r.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    })
    .sort((a, b) => sortValue(b) - sortValue(a));

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
          Israel Lobby Influence Tracker
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-3xl">
          Follow tracked money from AIPAC PAC, United Democracy Project, DMFI
          and other pro-Israel PACs. It covers direct contributions to
          candidates and their committees, independent expenditures for and
          against candidates, and transfers to other committees. Israel-related
          legislation sits alongside the money. Data comes from FEC filings and
          congressional vote records as ingested by QPQ. FEC cycle totals are
          shown beside each PAC for comparison.
        </p>
      </div>

      {/* Summary stats: separate measures, never summed */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4 mb-8">
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">Direct contributions to candidates</div>
          <div className="text-xl font-semibold text-green-700">{formatCurrency(totalDirect)}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">IE supporting candidates</div>
          <div className="text-xl font-semibold text-orange-700">{formatCurrency(totalIeSupport)}</div>
          {ieCycleLabel && <div className="text-[10px] text-[#94A3B8] mt-0.5">{ieCycleLabel}</div>}
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">IE opposing candidates</div>
          <div className="text-xl font-semibold text-red-700">{formatCurrency(totalOppose)}</div>
          {ieCycleLabel && <div className="text-[10px] text-[#94A3B8] mt-0.5">{ieCycleLabel}</div>}
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">Transfers to other committees</div>
          <div className="text-xl font-semibold text-[#10132A]">{formatCurrency(totalTransfers)}</div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">not candidate support</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">PACs tracked</div>
          <div className="text-xl font-semibold text-[#10132A]">{pacs.length}</div>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-4">
          <div className="text-[11px] uppercase tracking-wide text-[#64748B] mb-1">Candidate recipients</div>
          <div className="text-xl font-semibold text-[#10132A]">{recipients.length}</div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            {candidateRecipients} candidates, {committeeRecipients} candidate committees
          </div>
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
          {pacs.map((pac) => {
            const fec = pac.fecCycleTotals;
            const cycle = pac.fecCycle ?? fec?.cycle ?? null;
            // Same-cycle figures only. Without them there is no comparison.
            const cycleFigures =
              fec && cycle != null && pac.trackedCycleInflow != null
                ? {
                    inflow: pac.trackedCycleInflow,
                    contribTransfers: pac.trackedCycleContribTransfers ?? 0,
                    ie: pac.trackedCycleIe ?? 0,
                  }
                : null;
            return (
              <div key={pac.id} className="bg-white border border-[#D9DEE4] rounded-lg p-4">
                <Link href={`/entity/${pac.id}`} prefetch={false} className="font-medium text-[14px] text-[#10132A] hover:text-blue-700 mb-1 block">
                  {pac.name}
                </Link>
                {pac.description && (
                  <div className="text-[12px] text-[#64748B] mb-2 line-clamp-2">{pac.description}</div>
                )}
                <dl className="text-[12px] grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
                  <dt className="text-[#64748B]">Direct contributions</dt>
                  <dd className="font-semibold text-green-700 text-right">{formatCurrency(pac.totalDirect)}</dd>
                  <dt className="text-[#64748B]">IE support</dt>
                  <dd className="font-semibold text-orange-700 text-right">{formatCurrency(pac.totalIeSupport)}</dd>
                  <dt className="text-[#64748B]">IE oppose</dt>
                  <dd className="font-semibold text-red-700 text-right">{formatCurrency(pac.totalOppose)}</dd>
                  <dt className="text-[#64748B]">Transfers to other committees</dt>
                  <dd className="font-semibold text-[#10132A] text-right">{formatCurrency(pac.totalTransfers)}</dd>
                </dl>
                <div className="text-[11px] text-[#64748B] mt-2">
                  {pac.recipientCount} candidate recipients
                  {pac.transferCount > 0 ? `, ${pac.transferCount} other committees` : ""}
                </div>

                {/* FEC cross-reference */}
                {pac.fecCommitteeId && (
                  <div className="mt-3 pt-2 border-t border-[#F0F2F4] text-[11px] text-[#64748B] space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="uppercase tracking-wide text-[10px] text-[#94A3B8]">
                        FEC {cycle ?? ""} cross-reference
                      </span>
                      <a
                        href={fec?.sourceUrl ?? `https://www.fec.gov/data/committee/${pac.fecCommitteeId}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-700 hover:underline"
                      >
                        {pac.fecCommitteeId}
                      </a>
                    </div>
                    {fec && cycleFigures ? (
                      <>
                        <FecCompareLine label={`${cycle} receipts`} tracked={cycleFigures.inflow} fec={fec.receipts} />
                        <FecCompareLine
                          label={`${cycle} contributions and transfers`}
                          tracked={cycleFigures.contribTransfers}
                          fec={fec.contributionsAndTransfers}
                        />
                        {(cycleFigures.ie > 0 || (fec.independentExpenditures ?? 0) > 0) && (
                          <FecCompareLine
                            label={`${cycle} independent expenditures`}
                            tracked={cycleFigures.ie}
                            fec={fec.independentExpenditures}
                          />
                        )}
                        <div className="text-[10px] text-[#94A3B8]">
                          All cycles: tracked inflow {formatCurrency(pac.trackedInflow)}, tracked disbursements{" "}
                          {formatCurrency(pac.trackedOutflow)}.
                        </div>
                      </>
                    ) : (
                      <div>
                        All cycles: tracked inflow {formatCurrency(pac.trackedInflow)}, tracked disbursements{" "}
                        {formatCurrency(pac.trackedOutflow)}. FEC cycle totals not yet recorded for this committee.
                      </div>
                    )}
                  </div>
                )}
                {!pac.fecCommitteeId && (
                  <div className="mt-3 pt-2 border-t border-[#F0F2F4] text-[11px] text-[#94A3B8]">
                    No FEC committee id on this entity; cycle totals cannot be cross-referenced.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-[#D9DEE4] mb-6">
        <div className="flex gap-6">
          {(["spending", "transfers", "bills", "orgs"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`pb-2.5 text-[13px] font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-[#64748B] hover:text-[#10132A]"
              }`}
            >
              {tab === "spending"
                ? "Spending by Candidate"
                : tab === "transfers"
                ? "Transfers to Other Committees"
                : tab === "bills"
                ? "Bills & Outcomes"
                : "Organizations"}
            </button>
          ))}
        </div>
      </div>

      {/* Spending tab */}
      {activeTab === "spending" && (
        <div>
          <div className="flex items-center gap-3 mb-4 flex-wrap">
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
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="text-[13px] border border-[#D9DEE4] rounded-md px-3 py-1.5"
            >
              <option value="direct">Sort by direct contributions</option>
              <option value="ie_support">Sort by IE support</option>
              <option value="opposed">Sort by spent against</option>
            </select>
            <span className="text-[12px] text-[#64748B]">
              {filteredRecipients.length} recipients
            </span>
          </div>

          <div className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#D9DEE4] bg-[#F8F9FA]">
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">Candidate / committee</th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">Party</th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">State</th>
                  <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">Direct contributions</th>
                  <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">IE support</th>
                  <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">Spent against</th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">Largest PAC total</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecipients.slice(0, 100).map((r) => {
                  const top = r.donors[0];
                  return (
                    <tr key={r.id} className="border-b border-[#F0F2F4] hover:bg-[#F8F9FA]">
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${r.id}`} prefetch={false} className="text-blue-700 hover:underline">
                          {r.name}
                        </Link>
                        {r.recipientKind === "candidate_committee" && (
                          <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-[#F0F2F4] text-[#64748B] uppercase tracking-wide">
                            committee
                          </span>
                        )}
                      </td>
                      <td className={`px-4 py-2.5 font-medium ${partyColor(r.party)}`}>
                        {r.party?.charAt(0) ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B]">{r.state ?? "—"}</td>
                      <td className="px-4 py-2.5 text-right font-medium text-[#10132A]">
                        {r.totalDirect > 0 ? formatCurrency(r.totalDirect) : <span className="text-[11px] text-[#94A3B8]">—</span>}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {r.totalIeSupport > 0 ? (
                          <span className="font-medium text-orange-700">{formatCurrency(r.totalIeSupport)}</span>
                        ) : (
                          <span className="text-[11px] text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {r.totalOpposed > 0 ? (
                          <span className="font-medium text-red-700">{formatCurrency(r.totalOpposed)}</span>
                        ) : (
                          <span className="text-[11px] text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B]">
                        {top ? (
                          <>
                            {top.pacName}
                            <span className="ml-1 text-[11px]">
                              ({formatCurrency(top.amount)} {KIND_LABEL[top.kind]})
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredRecipients.length === 0 && (
              <div className="p-8 text-center text-[#64748B] text-[13px]">
                No candidates match the current filters.
              </div>
            )}
            {filteredRecipients.length > 100 && (
              <div className="px-4 py-2 text-[11px] text-[#94A3B8] border-t border-[#F0F2F4]">
                Showing the first 100 of {filteredRecipients.length}; use search to narrow.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Transfers tab */}
      {activeTab === "transfers" && (
        <div className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
          <div className="px-4 py-3 text-[12px] text-[#64748B] border-b border-[#F0F2F4]">
            Money these PACs sent to other PACs, party committees and
            organizations. It is not support for a candidate and is kept out of
            the candidate figures above.
          </div>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-[#D9DEE4] bg-[#F8F9FA]">
                <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">From</th>
                <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">To</th>
                <th className="text-left px-4 py-2.5 font-medium text-[#64748B]">Recipient type</th>
                <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">Tracked transfers</th>
                <th className="text-right px-4 py-2.5 font-medium text-[#64748B]">Items</th>
              </tr>
            </thead>
            <tbody>
              {transfers.slice(0, 100).map((t) => (
                <tr key={`${t.pacId}-${t.recipientId}`} className="border-b border-[#F0F2F4] hover:bg-[#F8F9FA]">
                  <td className="px-4 py-2.5">
                    <Link href={`/entity/${t.pacId}`} prefetch={false} className="text-blue-700 hover:underline">{t.pacName}</Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <Link href={`/entity/${t.recipientId}`} prefetch={false} className="text-blue-700 hover:underline">{t.recipientName}</Link>
                  </td>
                  <td className="px-4 py-2.5 text-[#64748B]">{t.recipientType}</td>
                  <td className="px-4 py-2.5 text-right font-medium text-[#10132A]">{formatCurrency(t.amount)}</td>
                  <td className="px-4 py-2.5 text-right text-[#64748B]">{t.itemCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {transfers.length === 0 && (
            <div className="p-8 text-center text-[#64748B] text-[13px]">No transfers tracked.</div>
          )}
        </div>
      )}

      {/* Bills & Outcomes tab */}
      {activeTab === "bills" && (
        <div className="space-y-3">
          {outcomes.map((o) => (
            <div key={o.id} className="bg-white border border-[#D9DEE4] rounded-lg p-4 hover:border-blue-300 transition-colors">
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
              prefetch={false}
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
        Data sourced from FEC filings and Congress.gov vote records as ingested
        by QPQ. &quot;Direct contributions&quot; are PAC contributions to a
        candidate or the candidate&apos;s own committee. &quot;IE support&quot;
        and &quot;Spent against&quot; are independent expenditures for and
        against a candidate. That money never reached the candidate.
        &quot;Transfers to other committees&quot; are payments to other PACs,
        party committees and organizations. These measures are reported
        separately and never added together. Conduit memo lines,
        self-transfers, unverified name matches and superseded filings are
        excluded. Tracked figures cover ingested filings only. The FEC cycle
        totals beside each PAC show how much of the committee&apos;s activity
        that is. The spending shown is publicly disclosed, and no violation of
        law is alleged. Listing legislation beside the money does not establish
        that any contribution influenced any vote.
      </p>
    </div>
  );
}
