"use client";

// src/components/entity/ContractActionsBrowser.tsx
//
// Company-profile view of federal awards by fiscal year.
//
// Top: one row per fiscal year with the exact obligation totals USASpending
// reports (contracts / grants / other) and the top awarding agencies.
// Below: the largest individual contract actions of the selected year —
// action date, amount, agency, award id, modification — each expandable to
// the full award record pulled live from the USASpending API through
// /api/v1/contracts/award.
//
// Every figure is labeled for what it measures (CLAUDE.md invariant 1):
// year totals are complete; the action list is a top-N slice and says so.

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ContractAction, ContractYear } from "@/lib/queries/government-contracts";

function formatCurrency(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(0)}K`;
  return `${sign}$${abs.toLocaleString()}`;
}

function formatExact(n: number | null | undefined): string {
  if (n == null) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

function formatDate(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

function shortAgency(name: string | null): string {
  if (!name) return "—";
  return name.replace(/^Department of (the )?/, "");
}

// ---------------------------------------------------------------------------
// Award detail panel (fetched on demand)
// ---------------------------------------------------------------------------

interface AwardDetail {
  award: {
    award_id: string | null;
    type_description: string | null;
    category: string | null;
    description: string | null;
    total_obligation: number | null;
    base_exercised_options: number | null;
    base_and_all_options: number | null;
    date_signed: string | null;
    period_of_performance: { start_date: string | null; end_date: string | null; potential_end_date: string | null };
    awarding_agency: { toptier: string | null; subtier: string | null; office: string | null };
    funding_agency: { toptier: string | null; subtier: string | null };
    recipient: { name: string | null; uei: string | null; parent_name: string | null };
    place_of_performance: { city: string | null; state: string | null; country: string | null; congressional_district: string | null };
    competition: { extent_competed: string | null; solicitation_procedures: string | null; number_of_offers_received: string | null; type_set_aside: string | null; major_program: string | null };
    classification: { naics: string | null; naics_description: string | null; psc: string | null; psc_description: string | null };
    subaward_count: number | null;
    total_subaward_amount: number | null;
    parent_award: { award_id: string | null; type_description: string | null } | null;
  };
  transactions: {
    id: string | null;
    action_date: string | null;
    action_type_description: string | null;
    modification_number: string | null;
    description: string | null;
    federal_action_obligation: number | null;
  }[];
  has_more_transactions: boolean;
  usaspending_url: string;
}

function Fact({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (value == null || value === "") return null;
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-[#94A3B8]">{label}</dt>
      <dd className="text-[12px] text-[#10132A]">{value}</dd>
    </div>
  );
}

export function AwardDetailPanel({ gid, awardId }: { gid: string | null; awardId: string }) {
  const [state, setState] = useState<{ status: "loading" | "ok" | "error"; data?: AwardDetail; error?: string }>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    const q = gid ? `gid=${encodeURIComponent(gid)}` : `award_id=${encodeURIComponent(awardId)}`;
    fetch(`/api/v1/contracts/award?${q}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
        return j as AwardDetail;
      })
      .then((data) => { if (!cancelled) setState({ status: "ok", data }); })
      .catch((e: Error) => { if (!cancelled) setState({ status: "error", error: e.message }); });
    return () => { cancelled = true; };
  }, [gid, awardId]);

  if (state.status === "loading") {
    return <p className="text-[11px] text-[#94A3B8] py-2">Pulling the award record from USASpending.gov…</p>;
  }
  if (state.status === "error" || !state.data) {
    return (
      <p className="text-[11px] text-[#94A3B8] py-2">
        Could not load this award from USASpending.gov ({state.error}).{" "}
        <a href={`https://www.usaspending.gov/search/?hash=`} className="text-[#2563EB] hover:underline" target="_blank" rel="noopener noreferrer">Search USASpending</a>
      </p>
    );
  }

  const { award, transactions, has_more_transactions, usaspending_url } = state.data;
  const pop = award.place_of_performance;
  const place = [pop.city, pop.state].filter(Boolean).join(", ") || pop.country || null;

  return (
    <div className="bg-[#F5F7FA] border border-[#D9DEE4] rounded p-4 text-[12px]">
      <div className="flex items-baseline justify-between gap-3 flex-wrap mb-3">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-[#94A3B8]">Award record</p>
          <p className="font-mono text-[13px] text-[#10132A]">{award.award_id} <span className="text-[#64748B] font-sans">· {award.type_description || award.category}</span></p>
        </div>
        <a href={usaspending_url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:underline text-[11px]">
          Full record on USASpending.gov →
        </a>
      </div>

      {award.description && (
        <p className="text-[#10132A] mb-3 leading-relaxed">{award.description}</p>
      )}

      <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2 mb-3">
        <Fact label="Total obligated to date" value={formatExact(award.total_obligation)} />
        <Fact label="Base + exercised options" value={award.base_exercised_options != null ? formatExact(award.base_exercised_options) : null} />
        <Fact label="Base + all options" value={award.base_and_all_options != null ? formatExact(award.base_and_all_options) : null} />
        <Fact label="Date signed" value={formatDate(award.date_signed)} />
        <Fact label="Performance start" value={formatDate(award.period_of_performance.start_date)} />
        <Fact label="Performance end" value={formatDate(award.period_of_performance.end_date)} />
        <Fact label="Potential end" value={formatDate(award.period_of_performance.potential_end_date)} />
        <Fact label="Awarding agency" value={[award.awarding_agency.toptier, award.awarding_agency.subtier].filter(Boolean).join(" · ")} />
        <Fact label="Awarding office" value={award.awarding_agency.office} />
        <Fact label="Funding agency" value={[award.funding_agency.toptier, award.funding_agency.subtier].filter(Boolean).join(" · ")} />
        <Fact label="Recipient (as filed)" value={award.recipient.name} />
        <Fact label="Parent recipient" value={award.recipient.parent_name} />
        <Fact label="Place of performance" value={place} />
        <Fact label="Congressional district" value={pop.state && pop.congressional_district ? `${pop.state}-${pop.congressional_district}` : null} />
        <Fact label="Competition" value={award.competition.extent_competed} />
        <Fact label="Offers received" value={award.competition.number_of_offers_received} />
        <Fact label="Set-aside" value={award.competition.type_set_aside} />
        <Fact label="Major program" value={award.competition.major_program} />
        <Fact label="NAICS" value={award.classification.naics ? `${award.classification.naics} ${award.classification.naics_description || ""}` : null} />
        <Fact label="Product / service" value={award.classification.psc ? `${award.classification.psc} ${award.classification.psc_description || ""}` : null} />
        <Fact label="Subawards" value={award.subaward_count ? `${award.subaward_count} (${formatExact(award.total_subaward_amount)})` : null} />
        <Fact label="Parent award" value={award.parent_award?.award_id ? `${award.parent_award.award_id} (${award.parent_award.type_description || "IDV"})` : null} />
      </dl>

      {transactions.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-wide text-[#94A3B8] mb-1">
            Modifications and actions on this award{has_more_transactions ? " (most recent 25)" : ""}
          </p>
          <table className="w-full text-[11px]">
            <thead className="text-left text-[#64748B]">
              <tr>
                <th className="py-1 pr-2 font-medium">Date</th>
                <th className="py-1 pr-2 font-medium">Mod</th>
                <th className="py-1 pr-2 font-medium">Action</th>
                <th className="py-1 pr-2 font-medium text-right">Obligation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9DEE4]/60">
              {transactions.map((t, i) => (
                <tr key={t.id || i}>
                  <td className="py-1 pr-2 whitespace-nowrap text-[#64748B]">{formatDate(t.action_date)}</td>
                  <td className="py-1 pr-2 font-mono text-[#10132A]">{t.modification_number || "—"}</td>
                  <td className="py-1 pr-2 text-[#64748B]">{t.action_type_description || t.description || "—"}</td>
                  <td className="py-1 pr-2 text-right font-mono text-amber-700 whitespace-nowrap">{formatExact(t.federal_action_obligation)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[10px] text-[#94A3B8] mt-3">Source: USASpending.gov API, fetched on request and cached for one day.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Year table + action list
// ---------------------------------------------------------------------------

export function ContractActionsBrowser({
  years,
  actionsByYear,
  entityName,
  recipientName,
  recipientUrl,
}: {
  years: ContractYear[];
  actionsByYear: Record<number, ContractAction[]>;
  entityName: string;
  recipientName: string | null;
  recipientUrl: string | null;
}) {
  const sortedYears = [...years].sort((a, b) => b.fiscal_year - a.fiscal_year);
  const firstWithActions = sortedYears.find((y) => (actionsByYear[y.fiscal_year] || []).length > 0) || sortedYears[0];
  const [selectedFY, setSelectedFY] = useState<number>(firstWithActions?.fiscal_year ?? 0);
  const [openAction, setOpenAction] = useState<string | null>(null);

  const windowStart = Math.min(...sortedYears.map((y) => y.fiscal_year));
  const windowEnd = Math.max(...sortedYears.map((y) => y.fiscal_year));
  const windowTotal = sortedYears.reduce((s, y) => s + y.total_obligations, 0);
  const hasGrants = sortedYears.some((y) => y.grant_obligations !== 0);
  const hasOther = sortedYears.some((y) => y.other_obligations !== 0);

  const year = sortedYears.find((y) => y.fiscal_year === selectedFY);
  const actions = actionsByYear[selectedFY] || [];

  return (
    <div>
      {/* Window total */}
      <div className="flex items-baseline gap-4 flex-wrap mb-1">
        <p className="text-[13px] text-[#64748B]">
          Federal obligations, FY{windowStart}–FY{windowEnd}
        </p>
        <p className="text-[18px] font-mono text-amber-700">{formatCurrency(windowTotal)}</p>
      </div>
      <p className="text-[11px] text-[#94A3B8] mb-4">
        Totals are complete for each fiscal year, as reported by USASpending.gov for{" "}
        {recipientUrl ? (
          <a href={recipientUrl} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:underline">
            {recipientName || entityName}
          </a>
        ) : (
          recipientName || entityName
        )}{" "}
        and its subsidiaries. Window matches the election cycles this tracker holds FEC data for.
      </p>

      {/* By fiscal year */}
      <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm mb-5">
        <table className="w-full text-sm">
          <thead className="bg-[#1A3656] text-left text-white/80">
            <tr>
              <th className="px-3 py-2 font-medium">Fiscal year</th>
              <th className="px-3 py-2 font-medium text-right">Contract obligations</th>
              {hasGrants && <th className="px-3 py-2 font-medium text-right">Grant obligations</th>}
              {hasOther && <th className="px-3 py-2 font-medium text-right">Other obligations</th>}
              <th className="px-3 py-2 font-medium text-right">Total obligated</th>
              <th className="px-3 py-2 font-medium">Top awarding agencies</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#D9DEE4]/50">
            {sortedYears.map((y) => {
              const selected = y.fiscal_year === selectedFY;
              return (
                <tr
                  key={y.fiscal_year}
                  onClick={() => { setSelectedFY(y.fiscal_year); setOpenAction(null); }}
                  className={`cursor-pointer ${selected ? "bg-amber-50" : "hover:bg-[#F5F7FA]"}`}
                >
                  <td className="px-3 py-2 font-mono text-[#10132A]">
                    FY{y.fiscal_year}
                    {selected && <span className="ml-2 text-[10px] text-amber-700 uppercase tracking-wide">selected</span>}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[#10132A]">{formatCurrency(y.contract_obligations)}</td>
                  {hasGrants && <td className="px-3 py-2 text-right font-mono text-[#10132A]">{formatCurrency(y.grant_obligations)}</td>}
                  {hasOther && <td className="px-3 py-2 text-right font-mono text-[#10132A]">{formatCurrency(y.other_obligations)}</td>}
                  <td className="px-3 py-2 text-right font-mono text-amber-700">{formatCurrency(y.total_obligations)}</td>
                  <td className="px-3 py-2 text-[11px] text-[#64748B]">
                    {y.top_agencies.filter((a) => a.amount !== 0).slice(0, 3).map((a) => `${shortAgency(a.name)} ${formatCurrency(a.amount)}`).join(" · ") || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Actions for the selected year */}
      {year && (
        <div>
          <div className="flex items-baseline justify-between gap-3 flex-wrap mb-2">
            <h3 className="text-[12px] text-[#1A3656] uppercase tracking-[0.08em]">
              Largest contract actions, FY{year.fiscal_year}
            </h3>
            <p className="text-[11px] text-[#94A3B8]">
              {actions.length > 0
                ? `Showing ${actions.length} of ${year.listed_action_count} actions${year.min_action_amount ? ` of ${formatCurrency(year.min_action_amount)} or more` : ""} on file here (${formatCurrency(year.listed_action_total)} of ${formatCurrency(year.total_obligations)} obligated)`
                : `No individual actions${year.min_action_amount ? ` of ${formatCurrency(year.min_action_amount)} or more` : ""} on file for this year`}
            </p>
          </div>

          {actions.length > 0 && (
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#F5F7FA] text-left text-[#64748B] text-[11px]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Action date</th>
                    <th className="px-3 py-2 font-medium text-right">Obligation</th>
                    <th className="px-3 py-2 font-medium">Agency</th>
                    <th className="px-3 py-2 font-medium">Award</th>
                    <th className="px-3 py-2 font-medium">Description</th>
                    <th className="px-3 py-2 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {actions.map((a) => {
                    const open = openAction === a.id;
                    return (
                      <FragmentRow key={a.id}>
                        <tr className={open ? "bg-amber-50/40" : "hover:bg-[#F5F7FA]"}>
                          <td className="px-3 py-2 whitespace-nowrap text-[#64748B]">{formatDate(a.action_date)}</td>
                          <td className="px-3 py-2 text-right font-mono text-amber-700 whitespace-nowrap">{formatCurrency(a.amount)}</td>
                          <td className="px-3 py-2 text-[#10132A] max-w-[220px]">
                            {a.agency_id ? (
                              <Link href={`/entity/${a.agency_id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">{shortAgency(a.awarding_agency)}</Link>
                            ) : shortAgency(a.awarding_agency)}
                            {a.awarding_sub_agency && a.awarding_sub_agency !== a.awarding_agency && (
                              <span className="block text-[10px] text-[#94A3B8]">{shortAgency(a.awarding_sub_agency)}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] text-[#10132A] whitespace-nowrap">
                            {a.award_id}
                            {a.modification_number && a.modification_number !== "0" && (
                              <span className="block text-[10px] text-[#94A3B8] font-sans">mod {a.modification_number}</span>
                            )}
                            {a.award_category !== "contract" && (
                              <span className="block text-[10px] text-[#94A3B8] font-sans uppercase">{a.award_category}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-[#64748B] max-w-[320px]">
                            <span className="line-clamp-2">{a.description || a.psc_description || a.naics_description || "—"}</span>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <button
                              onClick={() => setOpenAction(open ? null : a.id)}
                              className="text-[11px] text-[#2563EB] hover:text-[#1A3656]"
                            >
                              {open ? "Hide" : "Details"}
                            </button>
                          </td>
                        </tr>
                        {open && (
                          <tr>
                            <td colSpan={6} className="px-3 py-3">
                              <AwardDetailPanel gid={a.generated_internal_id} awardId={a.award_id} />
                            </td>
                          </tr>
                        )}
                      </FragmentRow>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// React fragments cannot carry a key inside a <tbody> map without the
// long-form import; this tiny wrapper keeps the JSX readable.
function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
