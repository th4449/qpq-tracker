// src/app/think-tanks/ThinkTanksClient.tsx
// Client component for the Think Tank investigation page. Renders four tabs:
//   1. Influence Pipeline — visual Sankey-style view of donor -> think tank -> policy
//   2. Think Tanks — profiles with funding, publications, and policy links
//   3. Funders — who funds the think tanks and how much
//   4. Policy Impact — which policies were shaped by think tank research
// Uses the same design patterns as IsraelLobbyClient and RegulatoryClient.

"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  ThinkTank,
  ThinkTankFunder,
  ThinkTankPublication,
  ThinkTankPolicyLink,
  ThinkTankInfluenceChain,
  ThinkTankChainLink,
} from "./page";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

const SOURCE_LABEL: Record<string, string> = {
  irs_990_schedule_i: "IRS 990 Schedule I",
  press_estimate: "press estimate, uncited",
  tracked_donation: "tracked donation",
};

// Every funding figure carries its provenance; an uncited estimate is
// visibly different from a filing.
function SourceBadge({ source }: { source: string | undefined }) {
  if (!source) return null;
  const uncited = source === "press_estimate";
  return (
    <span
      className={`text-[9px] px-1 py-0.5 rounded whitespace-nowrap ${
        uncited ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"
      }`}
    >
      {SOURCE_LABEL[source] ?? source}
    </span>
  );
}

// What the record says the think tank did, with the stance where the text
// states one: "published research opposing", "lobbied on", "advocated for".
// This replaces showing the outcome's own status ("Enacted") as if it were the
// think tank's contribution.
function relationshipLabel(type: string | null | undefined, stance: string | null | undefined): string {
  const st = stance === "opposing" ? " opposing" : stance === "supporting" ? " supporting" : "";
  switch (type) {
    case "published_research_for":
      return `published research${st}`;
    case "lobbied_for":
      return "lobbied on (LDA filing)";
    case "advocated_for":
      return `advocated${st || " on"}`;
    case "shaped_policy":
      return `asserted to have shaped${st ? ` (${stance})` : ""}`;
    default:
      return type ? type.replace(/_/g, " ") : "linked to";
  }
}

function relationshipClass(stance: string | null | undefined): string {
  if (stance === "opposing") return "bg-red-50 text-red-800";
  if (stance === "supporting") return "bg-green-50 text-green-800";
  return "bg-slate-100 text-slate-700";
}

function EditorialBadge() {
  return (
    <span
      className="inline-block text-[9px] px-1 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 uppercase tracking-wide whitespace-nowrap"
      title="Editorial inference: no document-level citation is attached to this link"
    >
      Editorial inference
    </span>
  );
}

function fmtOutcomeDate(s: string | null | undefined): string | null {
  if (!s) return null;
  const d = new Date(s + "T00:00:00");
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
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

type Props = {
  thinkTanks: ThinkTank[];
  funders: ThinkTankFunder[];
  funderTotal: number;
  publications: ThinkTankPublication[];
  policyLinks: ThinkTankPolicyLink[];
  chains: ThinkTankInfluenceChain[];
};

export function ThinkTanksClient({
  thinkTanks,
  funders,
  funderTotal,
  publications,
  policyLinks,
  chains,
}: Props) {
  const [activeTab, setActiveTab] = useState<
    "pipeline" | "tanks" | "funders" | "policy"
  >("pipeline");
  const [search, setSearch] = useState("");
  const [expandedTank, setExpandedTank] = useState<string | null>(null);
  const [expandedFunder, setExpandedFunder] = useState<string | null>(null);
  const [selectedTank, setSelectedTank] = useState<string>("all");

  // Schedule I grants received by the think tanks listed here, and nothing
  // else: grants to funders or to groups off the list are not in this sum.
  const scheduleITotal = thinkTanks.reduce((sum, t) => sum + t.scheduleITotal, 0);
  const scheduleIGrantCount = thinkTanks.reduce((sum, t) => sum + t.scheduleIGrants, 0);
  const totalPolicyLinks = policyLinks.length;

  // Unique policy outcomes
  const uniqueOutcomes = new Set(policyLinks.map((l) => l.outcomeId));

  // Filter chains by selected think tank
  const filteredChains =
    selectedTank === "all"
      ? chains
      : chains.filter((c) => c.thinkTankId === selectedTank);

  // Deduplicate chains by funder+thinkTank (aggregate amounts)
  const chainMap = new Map<
    string,
    ThinkTankInfluenceChain & { totalAmount: number }
  >();
  for (const c of filteredChains) {
    const key = `${c.funderId}-${c.thinkTankId}-${c.source}`;
    const existing = chainMap.get(key);
    if (existing) {
      existing.totalAmount += c.amount;
    } else {
      chainMap.set(key, { ...c, totalAmount: c.amount });
    }
  }
  const dedupedChains = Array.from(chainMap.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount,
  );

  const tabs = [
    { key: "pipeline" as const, label: "Influence Pipeline" },
    { key: "tanks" as const, label: "Think Tanks" },
    { key: "funders" as const, label: "Funders" },
    { key: "policy" as const, label: "Policy Impact" },
  ];

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
          Think Tank Funding and Policy Links
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-3xl">
          Foundations and donor-advised funds fund think tanks. This page
          reads the grantors&rsquo; own IRS filings and shows what those think
          tanks published or lobbied on afterwards. The largest grantors on
          record are donor-advised-fund sponsors (Schwab Charitable, Fidelity
          Charitable). They are the legal grantor, not the original donor. A
          chain here means a funder gave, and the think tank is on record on
          an outcome dated after that funding.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#64748B] mb-1">
            Think Tanks
          </div>
          <div className="text-[22px] font-semibold text-[#10132A]">
            {thinkTanks.length}
          </div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#64748B] mb-1">
            Funders on record
          </div>
          <div className="text-[22px] font-semibold text-[#10132A]">
            {funderTotal}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            with a grant or donation to a listed think tank
          </div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#64748B] mb-1">
            Schedule I grants to these think tanks
          </div>
          <div className="text-[22px] font-semibold text-[#2E8B57]">
            {formatCurrency(scheduleITotal)}
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            {scheduleIGrantCount.toLocaleString()} grants, from the grantor filings loaded so far
          </div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <div className="text-[11px] uppercase tracking-wider text-[#64748B] mb-1">
            Policy Links
          </div>
          <div className="text-[22px] font-semibold text-[#C62828]">
            {totalPolicyLinks} links to {uniqueOutcomes.size} outcomes
          </div>
          <div className="text-[10px] text-[#94A3B8] mt-0.5">
            {policyLinks.filter((l) => l.editorialInference).length} of {totalPolicyLinks} are editorial inference
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 border-b border-gray-200">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2.5 text-[13px] font-medium border-b-2 transition-colors ${
              activeTab === tab.key
                ? "border-[#C62828] text-[#10132A]"
                : "border-transparent text-[#64748B] hover:text-[#10132A]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search bar */}
      <div className="mb-6">
        <input
          type="text"
          placeholder="Search think tanks, funders, or policies..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-md px-3 py-2 text-[13px] border border-gray-200 rounded-md bg-white focus:outline-hidden focus:ring-2 focus:ring-[#C62828]/20 focus:border-[#C62828]"
        />
      </div>

      {/* Tab content */}
      {activeTab === "pipeline" && (
        <PipelineTab
          chains={dedupedChains}
          thinkTanks={thinkTanks}
          selectedTank={selectedTank}
          onSelectTank={setSelectedTank}
          search={search}
        />
      )}

      {activeTab === "tanks" && (
        <ThinkTanksTab
          thinkTanks={thinkTanks}
          publications={publications}
          policyLinks={policyLinks}
          funders={funders}
          search={search}
          expandedTank={expandedTank}
          onToggleTank={(id) =>
            setExpandedTank(expandedTank === id ? null : id)
          }
        />
      )}

      {activeTab === "funders" && (
        <FundersTab
          funders={funders}
          search={search}
          expandedFunder={expandedFunder}
          onToggleFunder={(id) =>
            setExpandedFunder(expandedFunder === id ? null : id)
          }
        />
      )}

      {activeTab === "policy" && (
        <PolicyTab policyLinks={policyLinks} search={search} />
      )}

      {/* Methodology note */}
      <div className="mt-12 pt-6 border-t border-gray-200">
        <p className="text-[11px] text-[#94A3B8]">
          Think tanks are identified by EIN from a curated list. A think tank here
          is an organization whose main work is policy research it publishes.
          Grantmaking foundations (private foundations that file Form 990-PF) and
          trade associations (501(c)(6) groups) are not listed as think tanks.
          A foundation appears under Funders once its grants to a listed think
          tank are on record. Revenue figures
          are each organization&rsquo;s own IRS Form 990 total revenue for the most
          recent filing available through ProPublica Nonprofit Explorer.
          &quot;Schedule I grants&quot; are grants the grantor reported on its own
          IRS Form 990 Schedule I, so they cover only grantors whose filings have
          been ingested (foundations and donor-advised-fund sponsors; a DAF
          sponsor is the legal grantor, not the original donor). &quot;Press
          estimates&quot; are figures from investigative reporting seeded without
          a filing citation. They are shown for context and never added to any
          total. &quot;Policy links&quot; are relationship records saying a think tank
          published research on, lobbied on, or advocated on a specific policy
          outcome. The label shows what the record says and the stance where
          the text states one. Links flagged &quot;editorial inference&quot;
          have no document-level citation. In the pipeline, an outcome is chained
          to a funder only when it is dated after the end of the grant&rsquo;s
          tax year (or after the donation date). The funding shown is publicly
          disclosed, and no violation of law is alleged. None of this is proof
          of causation.
        </p>
      </div>
    </div>
  );
}

// ─── Pipeline Tab ──────────────────────────────────────────────────────────────
// Shows the Donor → Think Tank → Policy Outcome flow in a table-based
// visualization with color-coded arrows.

function PipelineTab({
  chains,
  thinkTanks,
  selectedTank,
  onSelectTank,
  search,
}: {
  chains: (ThinkTankInfluenceChain & { totalAmount: number })[];
  thinkTanks: ThinkTank[];
  selectedTank: string;
  onSelectTank: (id: string) => void;
  search: string;
}) {
  const filtered = chains.filter((c) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      c.funderName.toLowerCase().includes(s) ||
      c.thinkTankName.toLowerCase().includes(s) ||
      c.policyLinks.some((l) => l.outcomeTitle.toLowerCase().includes(s))
    );
  });

  return (
    <div>
      {/* Filter by think tank */}
      <div className="mb-4">
        <select
          value={selectedTank}
          onChange={(e) => onSelectTank(e.target.value)}
          className="px-3 py-2 text-[13px] border border-gray-200 rounded-md bg-white focus:outline-hidden focus:ring-2 focus:ring-[#C62828]/20"
        >
          <option value="all">All Think Tanks</option>
          {thinkTanks.map((tt) => (
            <option key={tt.id} value={tt.id}>
              {tt.name}
            </option>
          ))}
        </select>
      </div>

      {/* Pipeline header */}
      <div className="grid grid-cols-12 gap-2 mb-2 px-4">
        <div className="col-span-3 text-[11px] uppercase tracking-wider text-[#64748B] font-medium">
          Funder
        </div>
        <div className="col-span-1 text-center text-[11px] text-[#64748B]">
          →
        </div>
        <div className="col-span-3 text-[11px] uppercase tracking-wider text-[#64748B] font-medium">
          Think Tank
        </div>
        <div className="col-span-1 text-center text-[11px] text-[#64748B]">
          →
        </div>
        <div className="col-span-4 text-[11px] uppercase tracking-wider text-[#64748B] font-medium">
          On record, after the funding
        </div>
      </div>

      {/* Pipeline rows */}
      <div className="space-y-1">
        {filtered.length === 0 && (
          <div className="text-center py-8 text-[13px] text-[#94A3B8]">
            No influence chains found matching your filters.
          </div>
        )}
        {filtered.slice(0, 50).map((chain, idx) => (
          <div
            key={`${chain.funderId}-${chain.thinkTankId}-${idx}`}
            className="grid grid-cols-12 gap-2 items-start bg-white rounded-lg border border-gray-100 px-4 py-3 hover:border-gray-300 transition-colors"
          >
            {/* Funder */}
            <div className="col-span-3">
              <Link
                href={`/entity/${chain.funderId}`}
                prefetch={false}
                className="text-[13px] font-medium text-[#1E3A5F] hover:underline"
              >
                {chain.funderName}
              </Link>
              <div className="text-[11px] text-[#2E8B57] mt-0.5 flex items-center gap-1.5 flex-wrap">
                {formatCurrency(chain.totalAmount)}
                <SourceBadge source={chain.source} />
              </div>
            </div>

            {/* Arrow */}
            <div className="col-span-1 flex items-center justify-center text-[#C62828] text-[16px] pt-1">
              →
            </div>

            {/* Think Tank */}
            <div className="col-span-3">
              <Link
                href={`/entity/${chain.thinkTankId}`}
                prefetch={false}
                className="text-[13px] font-medium text-[#1E3A5F] hover:underline"
              >
                {chain.thinkTankName}
              </Link>
            </div>

            {/* Arrow */}
            <div className="col-span-1 flex items-center justify-center text-[#C62828] text-[16px] pt-1">
              →
            </div>

            {/* Policy outcomes */}
            <div className="col-span-4">
              {chain.policyLinks.length === 0 ? (
                <span className="text-[12px] text-[#94A3B8] italic">
                  {chain.policyLinksTotal
                    ? `${chain.policyLinksTotal} policy link${chain.policyLinksTotal === 1 ? "" : "s"} on record, none dated after this funding${chain.firstFundedThrough ? ` (through ${chain.firstFundedThrough.slice(0, 4)})` : ""}`
                    : "No policy links on record"}
                </span>
              ) : (
                <div className="space-y-1.5">
                  {chain.policyLinks.slice(0, 3).map((link: ThinkTankChainLink) => (
                    <div key={link.outcomeId} className="flex items-start gap-2 flex-wrap">
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap ${relationshipClass(link.stance)}`}
                      >
                        {relationshipLabel(link.relationshipType, link.stance)}
                      </span>
                      <Link
                        href={`/bill/${link.outcomeId}`}
                        prefetch={false}
                        className="text-[12px] text-[#1E3A5F] hover:underline"
                      >
                        {link.outcomeTitle}
                        {fmtOutcomeDate(link.outcomeDate) ? <span className="text-[#94A3B8]"> ({fmtOutcomeDate(link.outcomeDate)})</span> : null}
                      </Link>
                      {link.editorialInference && <EditorialBadge />}
                    </div>
                  ))}
                  {chain.policyLinks.length > 3 && (
                    <span className="text-[11px] text-[#94A3B8]">
                      +{chain.policyLinks.length - 3} more
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {filtered.length > 50 && (
        <p className="text-center text-[12px] text-[#94A3B8] mt-4">
          Showing 50 of {filtered.length} influence chains.
        </p>
      )}
    </div>
  );
}

// ─── Think Tanks Tab ───────────────────────────────────────────────────────────

function ThinkTanksTab({
  thinkTanks,
  publications,
  policyLinks,
  funders,
  search,
  expandedTank,
  onToggleTank,
}: {
  thinkTanks: ThinkTank[];
  publications: ThinkTankPublication[];
  policyLinks: ThinkTankPolicyLink[];
  funders: ThinkTankFunder[];
  search: string;
  expandedTank: string | null;
  onToggleTank: (id: string) => void;
}) {
  const filtered = thinkTanks.filter((tt) => {
    if (!search) return true;
    return tt.name.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="space-y-3">
      {filtered.length === 0 && (
        <div className="text-center py-8 text-[13px] text-[#94A3B8]">
          No think tanks found.
        </div>
      )}
      {filtered.map((tt) => {
        const isExpanded = expandedTank === tt.id;
        const ttPubs = publications.filter((p) => p.thinkTankId === tt.id);
        const ttLinks = policyLinks.filter((l) => l.thinkTankId === tt.id);
        const ttFunders = funders.filter((f) =>
          f.thinkTanks.some((t) => t.id === tt.id),
        );

        return (
          <div
            key={tt.id}
            className="bg-white rounded-lg border border-gray-200 overflow-hidden"
          >
            <button
              onClick={() => onToggleTank(tt.id)}
              className="w-full text-left px-5 py-4 flex items-start justify-between hover:bg-gray-50 transition-colors"
            >
              <div className="flex-1">
                <div className="flex items-center gap-3">
                  <Link
                    href={`/entity/${tt.id}`}
                    prefetch={false}
                    onClick={(e) => e.stopPropagation()}
                    className="text-[15px] font-medium text-[#1E3A5F] hover:underline"
                  >
                    {tt.name}
                  </Link>
                  {tt.sectors
                    .filter((s) => s !== "think_tanks")
                    .slice(0, 3)
                    .map((s) => (
                      <span
                        key={s}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600"
                      >
                        {s.replace(/_/g, " ")}
                      </span>
                    ))}
                </div>
                {tt.description && (
                  <p className="text-[12px] text-[#64748B] mt-1 line-clamp-2">
                    {tt.description}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-6 gap-y-1 mt-2">
                  {tt.revenue990 != null && (
                    <span className="text-[12px] text-[#10132A]">
                      {formatCurrency(tt.revenue990)} IRS 990 revenue
                      {tt.revenueYear ? ` (${tt.revenueYear})` : ""}
                    </span>
                  )}
                  {tt.scheduleITotal > 0 && (
                    <span className="text-[12px] text-[#2E8B57]">
                      {formatCurrency(tt.scheduleITotal)} in {tt.scheduleIGrants} Schedule I grant
                      {tt.scheduleIGrants === 1 ? "" : "s"}
                      {tt.scheduleIFrom
                        ? ` (${tt.scheduleIFrom === tt.scheduleITo ? tt.scheduleIFrom : `${tt.scheduleIFrom}–${tt.scheduleITo}`})`
                        : ""}
                    </span>
                  )}
                  {tt.estimatedFunding > 0 && (
                    <span className="text-[12px] text-amber-700">
                      {formatCurrency(tt.estimatedFunding)} press-reported estimates, uncited
                    </span>
                  )}
                  <span className="text-[12px] text-[#64748B]">
                    {tt.funderCount} funders on record
                  </span>
                  <span className="text-[12px] text-[#C62828]">
                    {tt.policyLinkCount} policy links
                  </span>
                </div>
              </div>
              <span className="text-[#94A3B8] ml-4 pt-1">
                {isExpanded ? "▲" : "▼"}
              </span>
            </button>

            {isExpanded && (
              <div className="border-t border-gray-100 px-5 py-4 space-y-6">
                {/* Funders section */}
                {ttFunders.length > 0 && (
                  <div>
                    <h3 className="text-[12px] uppercase tracking-wider text-[#64748B] font-medium mb-2">
                      Top Funders
                    </h3>
                    <div className="space-y-1">
                      {ttFunders.slice(0, 10).map((f) => {
                        const entries = f.thinkTanks.filter((t) => t.id === tt.id);
                        const cited = entries
                          .filter((t) => t.source !== "press_estimate")
                          .reduce((s, t) => s + t.amount, 0);
                        const estimated = entries
                          .filter((t) => t.source === "press_estimate")
                          .reduce((s, t) => s + t.amount, 0);
                        return (
                          <div
                            key={f.id}
                            className="flex items-center justify-between gap-3 py-1.5 px-3 rounded bg-gray-50"
                          >
                            <Link
                              href={`/entity/${f.id}`}
                              prefetch={false}
                              className="text-[13px] text-[#1E3A5F] hover:underline"
                            >
                              {f.name}
                            </Link>
                            <span className="text-[12px] text-[#2E8B57] flex items-center gap-1.5 flex-wrap justify-end">
                              {cited > 0 && (
                                <>
                                  {formatCurrency(cited)}
                                  <SourceBadge source={entries.find((t) => t.source !== "press_estimate")?.source} />
                                </>
                              )}
                              {estimated > 0 && (
                                <>
                                  <span className="text-amber-700">{formatCurrency(estimated)}</span>
                                  <SourceBadge source="press_estimate" />
                                </>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Publications section */}
                {ttPubs.length > 0 && (
                  <div>
                    <h3 className="text-[12px] uppercase tracking-wider text-[#64748B] font-medium mb-2">
                      Key Publications
                    </h3>
                    <div className="space-y-2">
                      {ttPubs.map((p, i) => (
                        <div key={i} className="px-3 py-2 rounded bg-gray-50">
                          <div className="text-[13px] text-[#10132A]">
                            {p.title}
                          </div>
                          <div className="flex gap-3 mt-1">
                            {p.year && (
                              <span className="text-[11px] text-[#94A3B8]">
                                {p.year}
                              </span>
                            )}
                            {p.policyArea && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                                {p.policyArea}
                              </span>
                            )}
                          </div>
                          {p.description && (
                            <p className="text-[11px] text-[#64748B] mt-1">
                              {p.description}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Policy links section */}
                {ttLinks.length > 0 && (
                  <div>
                    <h3 className="text-[12px] uppercase tracking-wider text-[#64748B] font-medium mb-2">
                      Policy Influence
                    </h3>
                    <div className="space-y-1">
                      {ttLinks.map((link, i) => (
                        <div
                          key={i}
                          className="flex items-start gap-3 px-3 py-2 rounded bg-red-50/50"
                        >
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded mt-0.5 whitespace-nowrap ${relationshipClass(link.stance)}`}
                          >
                            {relationshipLabel(link.relationshipType, link.stance)}
                          </span>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Link
                                href={`/bill/${link.outcomeId}`}
                                prefetch={false}
                                className="text-[13px] text-[#1E3A5F] hover:underline"
                              >
                                {link.outcomeTitle}
                              </Link>
                              <span className={`text-[9px] px-1 py-0.5 rounded ${statusColor(link.outcomeStatus)}`}>
                                outcome {link.outcomeStatus ?? "status unknown"}
                                {fmtOutcomeDate(link.outcomeDate) ? ` · ${fmtOutcomeDate(link.outcomeDate)}` : ""}
                              </span>
                              {link.editorialInference && <EditorialBadge />}
                            </div>
                            {link.description && (
                              <p className="text-[11px] text-[#64748B] mt-0.5">
                                {link.description}
                              </p>
                            )}
                            {link.sourceUrl && (
                              <a href={link.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] text-[#2563EB] hover:underline">
                                source →
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Funders Tab ───────────────────────────────────────────────────────────────

function FundersTab({
  funders,
  search,
  expandedFunder,
  onToggleFunder,
}: {
  funders: ThinkTankFunder[];
  search: string;
  expandedFunder: string | null;
  onToggleFunder: (id: string) => void;
}) {
  const filtered = funders.filter((f) => {
    if (!search) return true;
    return f.name.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="space-y-2">
      {filtered.length === 0 && (
        <div className="text-center py-8 text-[13px] text-[#94A3B8]">
          No funders found.
        </div>
      )}
      {filtered.map((funder) => {
        const isExpanded = expandedFunder === funder.id;
        return (
          <div
            key={funder.id}
            className="bg-white rounded-lg border border-gray-200 overflow-hidden"
          >
            <button
              onClick={() => onToggleFunder(funder.id)}
              className="w-full text-left px-5 py-3 flex items-center justify-between hover:bg-gray-50 transition-colors"
            >
              <div className="flex items-center gap-4 flex-1">
                <Link
                  href={`/entity/${funder.id}`}
                  prefetch={false}
                  onClick={(e) => e.stopPropagation()}
                  className="text-[14px] font-medium text-[#1E3A5F] hover:underline"
                >
                  {funder.name}
                </Link>
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                  {funder.type}
                </span>
                <span className="text-[13px] text-[#2E8B57] ml-auto mr-4 text-right">
                  {formatCurrency(funder.totalDonated)}
                  {funder.estimatedTotal > 0 && (
                    <span className="block text-[10px] text-amber-700">
                      +{formatCurrency(funder.estimatedTotal)} press estimates, uncited
                    </span>
                  )}
                </span>
                <span className="text-[12px] text-[#64748B]">
                  {funder.thinkTanks.length} think tank
                  {funder.thinkTanks.length !== 1 ? "s" : ""}
                </span>
              </div>
              <span className="text-[#94A3B8] ml-4">
                {isExpanded ? "▲" : "▼"}
              </span>
            </button>

            {isExpanded && (
              <div className="border-t border-gray-100 px-5 py-3">
                <div className="space-y-1">
                  {funder.thinkTanks.map((tt, i) => (
                    <div
                      key={`${tt.id}-${tt.source}-${tt.tax_year ?? ""}-${i}`}
                      className="flex items-center justify-between gap-3 py-1.5 px-3 rounded bg-gray-50"
                    >
                      <Link
                        href={`/entity/${tt.id}`}
                        prefetch={false}
                        className="text-[13px] text-[#10132A] hover:underline"
                      >
                        {tt.name}
                      </Link>
                      <span
                        className={`text-[12px] flex items-center gap-1.5 ${
                          tt.source === "press_estimate" ? "text-amber-700" : "text-[#2E8B57]"
                        }`}
                      >
                        {formatCurrency(tt.amount)}
                        {tt.tax_year && (
                          <span className="text-[10px] text-[#94A3B8]">tax year {tt.tax_year}</span>
                        )}
                        <SourceBadge source={tt.source} />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Policy Tab ────────────────────────────────────────────────────────────────

function PolicyTab({
  policyLinks,
  search,
}: {
  policyLinks: ThinkTankPolicyLink[];
  search: string;
}) {
  // Deduplicate by outcome, group think tanks per outcome
  const outcomeGroup = new Map<
    string,
    {
      outcomeTitle: string;
      outcomeId: string;
      outcomeStatus: string | null;
      thinkTanks: {
        name: string;
        id: string;
        description: string | null;
        relationshipType: string | null | undefined;
        stance: string | null | undefined;
        editorialInference: boolean;
      }[];
    }
  >();

  for (const link of policyLinks) {
    const entry = {
      name: link.thinkTankName,
      id: link.thinkTankId,
      description: link.description,
      relationshipType: link.relationshipType,
      stance: link.stance,
      editorialInference: !!link.editorialInference,
    };
    const existing = outcomeGroup.get(link.outcomeId);
    if (existing) {
      if (!existing.thinkTanks.some((t) => t.id === link.thinkTankId && t.relationshipType === link.relationshipType)) {
        existing.thinkTanks.push(entry);
      }
    } else {
      outcomeGroup.set(link.outcomeId, {
        outcomeTitle: link.outcomeTitle,
        outcomeId: link.outcomeId,
        outcomeStatus: link.outcomeStatus,
        thinkTanks: [entry],
      });
    }
  }

  const outcomes = Array.from(outcomeGroup.values()).filter((o) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      o.outcomeTitle.toLowerCase().includes(s) ||
      o.thinkTanks.some((t) => t.name.toLowerCase().includes(s))
    );
  });

  return (
    <div className="space-y-3">
      {outcomes.length === 0 && (
        <div className="text-center py-8 text-[13px] text-[#94A3B8]">
          No policy outcomes found.
        </div>
      )}
      {outcomes.map((outcome) => (
        <div
          key={outcome.outcomeId}
          className="bg-white rounded-lg border border-gray-200 px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded mt-0.5 ${statusColor(outcome.outcomeStatus)}`}
            >
              {outcome.outcomeStatus ?? "unknown"}
            </span>
            <div className="flex-1">
              <Link
                href={`/bill/${outcome.outcomeId}`}
                prefetch={false}
                className="text-[14px] font-medium text-[#1E3A5F] hover:underline"
              >
                {outcome.outcomeTitle}
              </Link>
              <div className="mt-2">
                <span className="text-[11px] uppercase tracking-wider text-[#64748B]">
                  Think tanks on record
                </span>
                <div className="flex flex-wrap gap-2 mt-1">
                  {outcome.thinkTanks.map((tt) => (
                    <span key={`${tt.id}-${tt.relationshipType ?? ""}`} className="inline-flex items-center gap-1.5">
                      <Link
                        href={`/entity/${tt.id}`}
                        prefetch={false}
                        className="text-[12px] px-2 py-1 rounded bg-[#1E3A5F]/5 text-[#1E3A5F] hover:bg-[#1E3A5F]/10 transition-colors"
                      >
                        {tt.name}
                      </Link>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded ${relationshipClass(tt.stance)}`}>
                        {relationshipLabel(tt.relationshipType, tt.stance)}
                      </span>
                      {tt.editorialInference && <EditorialBadge />}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
