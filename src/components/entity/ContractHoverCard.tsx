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
  contract_count: number;
  contracts: ContractRow[];
  agencies: AgencySummary[];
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
  });
}

const CONNECTION_LABELS: Record<string, string> = {
  stock_holding: "Holds stock in",
  donation: "Received donations from",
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
          <div className="px-4 py-3 bg-gradient-to-r from-[#1a1a2e] to-[#16213e] rounded-t-lg">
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
                      Government contracts
                    </p>
                    <p className="text-[18px] font-mono text-amber-700">
                      {formatCurrency(bundle.total_contract_value)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide">
                      Awards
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
                  {expanded ? "Hide contracts" : `Show top ${Math.min(bundle.contracts.length, 5)} contracts`}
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

// Wrapper that shows a section of company contract bundles
// on an entity profile page.
export function GovernmentContractsSection({
  bundles,
  entityName,
  isCompanyProfile,
  directContracts,
}: {
  bundles: ContractBundle[];
  entityName: string;
  isCompanyProfile?: boolean;
  directContracts?: {
    id: string;
    amount: number;
    award_date: string | null;
    award_type: string | null;
    description: string | null;
    agency_name: string | null;
    agency_id: string | null;
    source_url: string | null;
  }[];
}) {
  const hasDirectContracts = (directContracts?.length ?? 0) > 0;
  const hasConnectedContracts = bundles.length > 0;

  if (!hasDirectContracts && !hasConnectedContracts) return null;

  const totalDirect = (directContracts || []).reduce((s, c) => s + c.amount, 0);

  return (
    <section>
      <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
        {isCompanyProfile ? "Government Contracts Received" : "Connected Government Contracts"}
      </h2>

      {isCompanyProfile && !hasDirectContracts && (
        <p className="text-[12px] text-[#94A3B8] mb-3">
          No government contracts found for {entityName} in our USASpending.gov data.
        </p>
      )}

      {/* Direct contracts table (company profiles) */}
      {isCompanyProfile && hasDirectContracts && (
        <div className="mb-6">
          <div className="flex items-baseline gap-4 mb-3">
            <p className="text-[13px] text-[#64748B]">
              Total tracked contract value
            </p>
            <p className="text-[18px] font-mono text-amber-700">
              {formatCurrency(totalDirect)}
            </p>
            <p className="text-[11px] text-[#94A3B8]">
              ({directContracts?.length} awards)
            </p>
          </div>
          <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-[#1A3656] text-left text-white/80">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Agency</th>
                  <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DEE4]/50">
                {(directContracts || []).map((c) => (
                  <tr key={c.id} className="hover:bg-[#F5F7FA]">
                    <td className="px-4 py-2.5 text-[#10132A] max-w-[200px] truncate">
                      {c.agency_id ? (
                        <Link
                          href={`/entity/${c.agency_id}`}
                          className="text-[#2563EB] hover:text-[#1A3656]"
                        >
                          {c.agency_name || "Unknown"}
                        </Link>
                      ) : (
                        c.agency_name || "Unknown"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700">
                      {formatCurrency(c.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B] text-xs">
                      {c.award_type || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-[#64748B]">
                      {formatDate(c.award_date)}
                    </td>
                    <td className="px-4 py-2.5">
                      {c.source_url ? (
                        <a
                          href={c.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#2563EB] hover:text-[#1A3656] text-xs"
                        >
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
            Data from USASpending.gov. Amounts reflect award values at time of obligation.
          </p>
        </div>
      )}

      {/* Connected company contracts (politician profiles) */}
      {!isCompanyProfile && hasConnectedContracts && (
        <div>
          <p className="text-[12px] text-[#64748B] mb-3 leading-relaxed max-w-2xl">
            Companies that {entityName} holds stock in, is employed by, or receives
            donations from may also receive government contracts. The connections
            below show which companies have federal awards.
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
                    {b.total_contract_value > 0 ? (
                      <>
                        <p className="text-[16px] font-mono text-amber-700">
                          {formatCurrency(b.total_contract_value)}
                        </p>
                        <p className="text-[10px] text-[#94A3B8]">
                          {b.contract_count} contract{b.contract_count !== 1 ? "s" : ""}
                        </p>
                      </>
                    ) : (
                      <p className="text-[11px] text-[#94A3B8]">
                        No contracts found
                      </p>
                    )}
                  </div>
                </div>

                {/* Inline agency breakdown for companies with contracts */}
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
            Contract data from USASpending.gov.
            Connection does not imply wrongdoing.
          </p>
        </div>
      )}
    </section>
  );
}
