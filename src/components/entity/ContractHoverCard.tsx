"use client";

// src/components/entity/ContractHoverCard.tsx
//
// Interactive hover card that shows government contract summaries for
// companies connected to a politician. When a user hovers over a
// company name in the stock holdings or donations section, this card
// pops up with a summary of contracts that company received from
// federal agencies.

import { useState, useRef } from "react";
import Link from "next/link";
import type { CompanyContractProfile } from "@/lib/queries/government-contracts";
import { ContractActionsBrowser } from "./ContractActionsBrowser";

interface AgencySummary {
  name: string;
  total: number;
}

interface ContractRow {
  id: string;
  amount: number;
  award_date: string | null;
  award_type: string | null;
  description: string | null;
  agency_name: string | null;
  agency_id: string | null;
  source_url: string | null;
}

export interface ContractBundle {
  company_id: string;
  company_name: string;
  connection_type: "stock_holding" | "donation" | "employment" | "contract_recipient";
  connection_detail: string | null;
  total_contract_value: number;
  // What total_contract_value measures, e.g. "federal obligations FY2015–FY2025".
  total_label: string;
  contract_count: number;
  contracts: ContractRow[];
  agencies: AgencySummary[];
  window: { start: number; end: number } | null;
}

function formatCurrency(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toLocaleString()}`;
}

function formatDate(d: string | null): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

const CONNECTION_LABELS: Record<string, string> = {
  stock_holding: "Holds stock in",
  // The politician received direct contributions from a PAC affiliated
  // with the company; the company's contracts are a separate record.
  donation: "Received contributions from a PAC of",
  employment: "Employed by",
  contract_recipient: "Received contracts from",
};

export function ContractHoverCard({ bundle }: { bundle: ContractBundle }) {
  const [expanded, setExpanded] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleMouseEnter = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setShowCard(true);
  };

  const handleMouseLeave = () => {
    timeoutRef.current = setTimeout(() => setShowCard(false), 200);
  };

  const hasContracts = bundle.contract_count > 0;
  const connectionLabel = CONNECTION_LABELS[bundle.connection_type] || "Connected to";

  return (
    <div
      className="relative inline-block"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Trigger element — the company name */}
      <Link
        href={`/entity/${bundle.company_id}`}
        prefetch={false}
        className={`text-[#2563EB] hover:text-[#1A3656] transition-colors ${
          hasContracts ? "border-b border-dashed border-[#2563EB]/40" : ""
        }`}
      >
        {bundle.company_name}
      </Link>

      {/* Contract indicator dot */}
      {hasContracts && (
        <span
          className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 ml-1 align-middle"
          title="This company has government contracts"
        />
      )}

      {/* Hover card */}
      {showCard && (
        <div
          className="absolute z-50 left-0 top-full mt-1 w-[380px] bg-white border border-[#D9DEE4] rounded-lg shadow-lg"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#1a1a2e] rounded-t-lg">
            <p className="text-[10px] text-white/50 uppercase tracking-widest mb-0.5">
              {connectionLabel}
            </p>
            <p className="text-[14px] text-white font-medium">
              {bundle.company_name}
            </p>
            {bundle.connection_detail && (
              <p className="text-[11px] text-white/60 mt-0.5">
                {bundle.connection_detail}
              </p>
            )}
          </div>

          {/* Contract summary */}
          <div className="px-4 py-3">
            {hasContracts ? (
              <>
                <div className="flex items-baseline justify-between mb-2">
                  <div>
                    <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide">
                      {bundle.total_label}
                    </p>
                    <p className="text-[18px] font-mono text-amber-700">
                      {formatCurrency(bundle.total_contract_value)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide">
                      {bundle.window ? "Actions on file" : "Awards"}
                    </p>
                    <p className="text-[16px] font-mono text-[#10132A]">
                      {bundle.contract_count}
                    </p>
                  </div>
                </div>

                {/* Agency breakdown */}
                {bundle.agencies.length > 0 && (
                  <div className="mb-3">
                    <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-1.5">
                      By agency
                    </p>
                    <div className="space-y-1">
                      {bundle.agencies.slice(0, 4).map((a) => (
                        <div
                          key={a.name}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span className="text-[#64748B] truncate mr-2 max-w-[240px]">
                            {a.name}
                          </span>
                          <span className="font-mono text-[#10132A] flex-shrink-0">
                            {formatCurrency(a.total)}
                          </span>
                        </div>
                      ))}
                      {bundle.agencies.length > 4 && (
                        <p className="text-[10px] text-[#94A3B8]">
                          +{bundle.agencies.length - 4} more agencies
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Top contracts (expandable) */}
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    setExpanded(!expanded);
                  }}
                  className="text-[11px] text-[#2563EB] hover:text-[#1A3656] transition-colors"
                >
                  {expanded ? "Hide" : `Show ${Math.min(bundle.contracts.length, 5)} largest ${bundle.window ? "actions" : "awards"}`}
                </button>

                {expanded && (
                  <div className="mt-2 space-y-1.5 max-h-[200px] overflow-y-auto">
                    {bundle.contracts.slice(0, 5).map((c) => (
                      <div
                        key={c.id}
                        className="text-[11px] border-l-2 border-amber-300 pl-2 py-1"
                      >
                        <div className="flex justify-between">
                          <span className="font-mono text-amber-700">
                            {formatCurrency(c.amount)}
                          </span>
                          <span className="text-[#94A3B8]">
                            {formatDate(c.award_date)}
                          </span>
                        </div>
                        {c.description && (
                          <p className="text-[#64748B] truncate mt-0.5">
                            {c.description.slice(0, 80)}
                            {c.description.length > 80 ? "..." : ""}
                          </p>
                        )}
                        {c.source_url && (
                          <a
                            href={c.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#2563EB] hover:underline text-[10px]"
                          >
                            USASpending.gov
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Link to full profile */}
                <div className="mt-3 pt-2 border-t border-[#F0F2F4]">
                  <Link
                    href={`/entity/${bundle.company_id}`}
                    prefetch={false}
                    className="text-[11px] text-[#2563EB] hover:text-[#1A3656]"
                  >
                    View full profile &rarr;
                  </Link>
                </div>
              </>
            ) : (
              <div className="py-2 text-center">
                <p className="text-[12px] text-[#94A3B8]">
                  No government contracts found for this company
                </p>
                <Link
                  href={`/entity/${bundle.company_id}`}
                  prefetch={false}
                  className="text-[11px] text-[#2563EB] hover:text-[#1A3656] mt-2 inline-block"
                >
                  View company profile &rarr;
                </Link>
              </div>
            )}
          </div>

          {/* Data source note */}
          <div className="px-4 py-1.5 bg-[#F5F7FA] rounded-b-lg border-t border-[#F0F2F4]">
            <p className="text-[9px] text-[#94A3B8]">
              Contract data from USASpending.gov. Stock disclosures from Senate EFD / House Financial Disclosures.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// Section on an entity profile page.
//
// Company profiles: per-fiscal-year obligation totals and the largest
// contract actions of each year (ContractActionsBrowser), falling back to
// the legacy award-level rows, labeled as lifetime totals, for companies
// the per-year ingest has not covered.
//
// Politician profiles: one bundle per connected company (stock holding,
// employer, donor PAC's sponsor) with that company's federal obligations.
export function GovernmentContractsSection({
  bundles,
  entityName,
  isCompanyProfile,
  profile,
}: {
  bundles: ContractBundle[];
  entityName: string;
  isCompanyProfile?: boolean;
  profile?: CompanyContractProfile | null;
}) {
  const years = profile?.years ?? [];
  const legacy = profile?.legacyAwards ?? [];
  const hasYearData = years.length > 0;
  const hasLegacy = legacy.length > 0;
  const hasConnectedContracts = bundles.length > 0;

  if (isCompanyProfile && !hasYearData && !hasLegacy) return null;
  if (!isCompanyProfile && !hasConnectedContracts) return null;

  const totalLegacy = legacy.reduce((s, c) => s + c.amount, 0);

  return (
    <section>
      <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
        {isCompanyProfile ? "Federal Contracts and Awards" : "Connected Government Contracts"}
      </h2>

      {/* Per-year view (company profiles) */}
      {isCompanyProfile && hasYearData && profile && (
        <div className="mb-6">
          <ContractActionsBrowser
            years={years}
            actionsByYear={profile.actionsByYear}
            entityName={entityName}
            recipientName={profile.recipientName}
            recipientUrl={profile.recipientUrl}
          />
        </div>
      )}

      {/* Legacy award rows (company profiles without per-year data) */}
      {isCompanyProfile && !hasYearData && hasLegacy && (
        <div className="mb-6">
          <div className="flex items-baseline gap-4 mb-1 flex-wrap">
            <p className="text-[13px] text-[#64748B]">
              Tracked awards, lifetime obligation totals
            </p>
            <p className="text-[18px] font-mono text-amber-700">
              {formatCurrency(totalLegacy)}
            </p>
            <p className="text-[11px] text-[#94A3B8]">
              ({legacy.length} awards)
            </p>
          </div>
          <p className="text-[11px] text-[#94A3B8] mb-3 max-w-2xl">
            These are base awards with the total obligated over the life of each award, not
            spending in any one year. Per-year figures for this company have not been ingested yet.
          </p>
          <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-[#1A3656] text-left text-white/80">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Agency</th>
                  <th className="px-4 py-2.5 font-medium text-right">Lifetime obligation</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Award start</th>
                  <th className="px-4 py-2.5 font-medium">Award ID</th>
                  <th className="px-4 py-2.5 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DEE4]/50">
                {legacy.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F5F7FA]">
                    <td className="px-4 py-2.5 text-[#10132A] max-w-[200px] truncate">
                      {c.agency_id ? (
                        <Link href={`/entity/${c.agency_id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
                          {c.agency_name || "Unknown"}
                        </Link>
                      ) : (
                        c.agency_name || "Unknown"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700">
                      {formatCurrency(c.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B] text-xs">{c.award_type || "—"}</td>
                    <td className="px-4 py-2.5 text-[#64748B]">{formatDate(c.award_date)}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#10132A]">{c.award_id || "—"}</td>
                    <td className="px-4 py-2.5">
                      {c.source_url ? (
                        <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:text-[#1A3656] text-xs">
                          USASpending
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-[#94A3B8] mt-2">
            Data from USASpending.gov. Amounts are total obligations over the life of each award.
          </p>
        </div>
      )}

      {/* Connected company contracts (politician profiles) */}
      {!isCompanyProfile && hasConnectedContracts && (
        <div>
          <p className="text-[12px] text-[#64748B] mb-3 leading-relaxed max-w-2xl">
            Companies that {entityName} holds stock in, is employed by, or receives
            donations from (through a corporate PAC) that also receive federal awards.
            Figures are each company&apos;s total federal obligations over the fiscal
            years this tracker holds FEC data for, as reported by USASpending.gov.
          </p>
          <div className="space-y-3">
            {bundles.map((b) => (
              <div
                key={b.company_id}
                className="border border-[#D9DEE4] rounded-lg p-4 hover:border-amber-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-[10px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded uppercase tracking-wide">
                        {CONNECTION_LABELS[b.connection_type] || b.connection_type}
                      </span>
                    </div>
                    <ContractHoverCard bundle={b} />
                    {b.connection_detail && (
                      <p className="text-[11px] text-[#94A3B8] mt-0.5">
                        {b.connection_detail}
                      </p>
                    )}
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[16px] font-mono text-amber-700">
                      {formatCurrency(b.total_contract_value)}
                    </p>
                    <p className="text-[10px] text-[#94A3B8]">{b.total_label}</p>
                  </div>
                </div>

                {b.agencies.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[#F0F2F4] flex flex-wrap gap-x-4 gap-y-1">
                    {b.agencies.slice(0, 3).map((a) => (
                      <span key={a.name} className="text-[10px] text-[#64748B]">
                        {a.name.replace(/^Department of /, "")}: {" "}
                        <span className="font-mono">{formatCurrency(a.total)}</span>
                      </span>
                    ))}
                    {b.agencies.length > 3 && (
                      <span className="text-[10px] text-[#94A3B8]">
                        +{b.agencies.length - 3} more
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="text-[10px] text-[#94A3B8] mt-3">
            Stock disclosures from Senate EFD / House Financial Disclosures.
            Contract data from USASpending.gov. Contributions and contracts are
            separate records. Neither is shown as a cause of the other, and a
            connection does not imply wrongdoing.
          </p>
        </div>
      )}
    </section>
  );
}
