"use client";

// src/app/regulatory/RegulatoryClient.tsx
// Client component for the Regulatory Capture page. Two views: one agency in
// detail (officials, their industry ties, edge-linked dismissed enforcement,
// industry contacts, public commenters) and a sortable table of every agency
// at once.

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AgencyData } from "./page";
import type { RegulatoryTotals } from "./totals";

function relLabel(type: string): string {
  const labels: Record<string, string> = {
    worked_for: "Former employer",
    employed_by: "Employer",
    invested_in: "Financial interest",
    owns_stock_in: "Stockholder",
    founded: "Founded",
    owned_by: "Owner",
    lobbied_for: "Lobbied by",
    contracted_with: "Contractor",
    instrument_of: "Instrument of",
    enabled: "Enabled",
    opposed: "Opposed",
    advocated_for: "Advocated for",
    advocated_against: "Advocated against",
    donated_to: "Donated to",
    is_target_of: "Targeted by",
    investigated_by: "Investigated by",
    oversees: "Oversees",
    held_office: "Held office",
    provided_secured_financing_to: "Secured lender",
    lent_to: "Lender",
    took_regulatory_action: "Regulatory action",
    subject_of_regulatory_action: "Subject of regulatory action",
    met_with: "Met with",
    partnered_with: "Partner",
  };
  return labels[type] ?? type.replace(/_/g, " ");
}

function tieTagColor(type: string): string {
  if (type === "worked_for" || type === "employed_by") return "text-red-700 bg-red-50 border-red-200";
  if (type === "invested_in" || type === "owns_stock_in") return "text-amber-700 bg-amber-50 border-amber-200";
  return "text-[#64748B] bg-[#F5F7FA] border-[#D9DEE4]";
}

function sectorLabel(slug: string): string {
  const labels: Record<string, string> = {
    crypto: "Crypto",
    energy_fossil_fuels: "Energy",
    defense: "Defense",
    pharmaceuticals: "Pharma",
    tech_ai: "Tech / AI",
    finance_banking: "Finance",
    insurance: "Insurance",
    corn: "Corn / Ethanol",
    sugar: "Sugar",
    insider_trading: "Insider Trading",
    utilities: "Utilities",
    agriculture: "Agriculture",
    chemicals: "Chemicals",
    enforcement: "Enforcement",
    conservative_policy: "Policy",
    media: "Media",
    trump_inc: "Trump Inc",
    fara: "FARA",
  };
  return labels[slug] ?? slug.replace(/_/g, " ");
}

function tieCount(a: AgencyData): number {
  return a.leaders.reduce((m, l) => m + l.ties.length, 0);
}

function hasTrackedData(a: AgencyData): boolean {
  return (
    a.leaders.length > 0 ||
    a.dismissed.length > 0 ||
    a.influence_count > 0 ||
    a.commenter_count > 0 ||
    a.rules_issued > 0
  );
}

type SortKey = "name" | "officials" | "ties" | "dismissed" | "influence" | "commenters" | "rules";

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: "name", label: "Agency", numeric: false },
  { key: "officials", label: "Officials", numeric: true },
  { key: "ties", label: "Industry ties", numeric: true },
  { key: "dismissed", label: "Dismissed actions", numeric: true },
  { key: "influence", label: "Industry contacts", numeric: true },
  { key: "commenters", label: "Public commenters", numeric: true },
  { key: "rules", label: "Rules issued", numeric: true },
];

function sortValue(a: AgencyData, key: SortKey): number | string {
  switch (key) {
    case "name":
      return a.name.toLowerCase();
    case "officials":
      return a.leaders.length;
    case "ties":
      return tieCount(a);
    case "dismissed":
      return a.dismissed.length;
    case "influence":
      return a.influence_count;
    case "commenters":
      return a.commenter_count;
    case "rules":
      return a.rules_issued;
  }
}

export function RegulatoryClient({
  agencies,
  totals,
  initialAgencyId,
  initialView,
}: {
  agencies: AgencyData[];
  totals: RegulatoryTotals;
  initialAgencyId: string | null;
  initialView: "detail" | "all";
}) {
  // Default to the agency with the most tracked officials and ties, not the
  // first name alphabetically.
  const defaultAgencyId = useMemo(() => {
    if (initialAgencyId && agencies.some((a) => a.id === initialAgencyId)) return initialAgencyId;
    let best: AgencyData | null = null;
    let bestScore = -1;
    for (const a of agencies) {
      const score = a.leaders.length * 10 + tieCount(a) * 3 + a.dismissed.length;
      if (score > bestScore) {
        best = a;
        bestScore = score;
      }
    }
    return best?.id ?? agencies[0]?.id ?? "";
  }, [agencies, initialAgencyId]);

  const [view, setView] = useState<"detail" | "all">(initialView);
  const [selectedId, setSelectedId] = useState<string>(defaultAgencyId);
  const [tableFilter, setTableFilter] = useState("");
  const [onlyTracked, setOnlyTracked] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("officials");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const selected = agencies.find((a) => a.id === selectedId) ?? null;

  // Site-wide totals count each person, tie and dismissed action once. The
  // per-agency figures in the table count a person under every agency they
  // appear under, so they do not add up to these.
  const totalLeaders = totals.officials;
  const totalIndustryTies = totals.industry_ties;
  const totalDismissed = totals.dismissed;
  const totalCommenters = totals.commenters;

  const tableRows = useMemo(() => {
    const q = tableFilter.trim().toLowerCase();
    const rows = agencies.filter((a) => {
      if (onlyTracked && !hasTrackedData(a)) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.sectors.some((s) => sectorLabel(s).toLowerCase().includes(q))
      );
    });
    const dir = sortDir === "asc" ? 1 : -1;
    return rows.sort((a, b) => {
      const va = sortValue(a, sortKey);
      const vb = sortValue(b, sortKey);
      if (va === vb) return a.name.localeCompare(b.name);
      return va < vb ? -dir : dir;
    });
  }, [agencies, tableFilter, onlyTracked, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  function openAgency(id: string) {
    setSelectedId(id);
    setView("detail");
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">
          Regulatory Capture
        </h1>
        <p className="text-[15px] text-[#64748B] leading-relaxed max-w-3xl">
          Regulatory capture is when an agency meant to regulate an industry
          serves that industry&rsquo;s interests instead. This page lists the
          recorded indicators for each tracked agency. Look at one agency in
          detail, or compare every tracked agency at once.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">{agencies.length}</div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">Agencies</div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">{totalLeaders.toLocaleString()}</div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">Officials tracked</div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-red-600">{totalIndustryTies}</div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">Industry ties</div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-amber-600">{totalDismissed}</div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">Dismissed actions</div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">{totalCommenters.toLocaleString()}</div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">Public commenters</div>
        </div>
      </div>

      {/* View tabs */}
      <div className="flex gap-1 mb-6 border-b border-[#D9DEE4]">
        {(
          [
            { key: "detail", label: "Agency detail" },
            { key: "all", label: `All agencies (${agencies.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setView(tab.key)}
            className={`px-4 py-2.5 text-[13px] font-medium border-b-2 transition-colors ${
              view === tab.key
                ? "border-[#2563EB] text-[#10132A]"
                : "border-transparent text-[#64748B] hover:text-[#10132A]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {view === "all" && (
        <section className="mb-10">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-3">
            <input
              type="text"
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              placeholder="Filter by agency or sector..."
              aria-label="Filter agencies"
              className="flex-1 text-[13px] px-3 py-2 rounded-md border border-[#D9DEE4] bg-white text-[#10132A] placeholder-[#94A3B8] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
            <label className="flex items-center gap-2 text-[12px] text-[#64748B]">
              <input
                type="checkbox"
                checked={onlyTracked}
                onChange={(e) => setOnlyTracked(e.target.checked)}
              />
              Only agencies with tracked data
            </label>
          </div>
          <p className="text-[11px] text-[#94A3B8] mb-3">
            Showing {tableRows.length} of {agencies.length} agencies. Click a column to sort, a row to
            open the agency.
          </p>
          <div className="overflow-x-auto border border-[#D9DEE4] rounded-lg bg-white">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="bg-[#F5F7FA] text-[10px] uppercase tracking-wide text-[#64748B]">
                  {COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      className={`px-3 py-2 font-semibold ${c.numeric ? "text-right" : "text-left"}`}
                    >
                      <button
                        onClick={() => toggleSort(c.key)}
                        className={`hover:text-[#10132A] ${sortKey === c.key ? "text-[#10132A]" : ""}`}
                      >
                        {c.label}
                        {sortKey === c.key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.map((a) => {
                  const ties = tieCount(a);
                  return (
                    <tr
                      key={a.id}
                      onClick={() => openAgency(a.id)}
                      className="border-t border-[#E8ECF0] hover:bg-blue-50/40 cursor-pointer"
                    >
                      <td className="px-3 py-2">
                        <div className="text-[#10132A] font-medium">{a.name}</div>
                        {a.sectors.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {a.sectors.slice(0, 3).map((s) => (
                              <span key={s} className="text-[9px] text-[#64748B] bg-[#F5F7FA] px-1 py-0.5 rounded">
                                {sectorLabel(s)}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.leaders.length || "—"}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${ties > 0 ? "text-red-600" : ""}`}>
                        {ties || "—"}
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums ${a.dismissed.length > 0 ? "text-amber-600" : ""}`}>
                        {a.dismissed.length || "—"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.influence_count || "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.commenter_count || "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{a.rules_issued.toLocaleString() || "—"}</td>
                    </tr>
                  );
                })}
                {tableRows.length === 0 && (
                  <tr>
                    <td colSpan={COLUMNS.length} className="px-3 py-6 text-center text-[#64748B]">
                      No agencies match.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-[#94A3B8] mt-3">
            Officials are people with an employed_by or held_office record naming the agency.
            Industry ties are those officials&rsquo; recorded relationships outside government.
            Dismissed actions are enforcement outcomes on record as dismissed and linked to the
            agency by a cited relationship. Industry contacts are entities with a recorded lobbying,
            contracting, or oversight relationship to the agency. Public commenters come from
            regulations.gov comment records. Rules issued come from the Federal Register and
            regulations.gov. The totals at the top of the page count each person once. This table
            counts a person under every agency they appear under, so its columns add up to more.
          </p>
        </section>
      )}

      {view === "detail" && (
        <>
          {/* Agency selector dropdown */}
          <div className="mb-6">
            <label
              htmlFor="agency-select"
              className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] block mb-2"
            >
              Select agency
            </label>
            <select
              id="agency-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full sm:w-auto text-[15px] border border-[#D9DEE4] rounded-lg px-4 py-2.5 bg-white text-[#10132A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
            >
              {agencies.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.leaders.length > 0 ? ` (${a.leaders.length} ${a.leaders.length === 1 ? "official" : "officials"})` : ""}
                </option>
              ))}
            </select>
          </div>

          {selected && <AgencyDetail agency={selected} />}
        </>
      )}

      {/* Indicators explanation */}
      <section className="mb-10">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Indicators tracked
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Revolving door</div>
            <div className="text-xs text-[#64748B]">Former industry executives in agency leadership, and former regulators moving to industry positions</div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Enforcement decline</div>
            <div className="text-xs text-[#64748B]">Reduced enforcement actions, dismissed cases, deferred prosecution agreements, and declining fine amounts</div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Industry funding</div>
            <div className="text-xs text-[#64748B]">Campaign contributions from regulated entities to legislators who oversee the agency</div>
          </div>
          <div className="border border-[#D9DEE4] rounded p-4">
            <div className="text-sm font-medium text-[#10132A] mb-1">Advisory capture</div>
            <div className="text-xs text-[#64748B]">Industry representatives dominating advisory committees and public comment processes</div>
          </div>
        </div>
      </section>

      {/* Academic framework */}
      <section className="mb-10 border-l-2 border-[#D9DEE4] pl-5">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          What is regulatory capture
        </h2>
        <div className="text-[14px] text-[#10132A] leading-relaxed space-y-3">
          <p>
            A regulatory agency is created to act in the public interest.
            Regulatory capture occurs when it instead advances the commercial or
            political concerns of the industry it is charged with regulating. The concept
            was formalized by economist George Stigler in his 1971 paper
            &ldquo;The Theory of Economic Regulation,&rdquo; for which he later
            received the Nobel Prize.
          </p>
          <p>
            The academic literature identifies several predictable consequences of
            capture. Enforcement actions decline in frequency and severity.
            Rule-making increasingly favors incumbent firms over new entrants and
            consumers. Personnel move freely between the regulator and the
            regulated (the &ldquo;revolving door&rdquo;). Industry representatives
            dominate advisory panels and public comment processes. On this page,
            an indicator is a recorded fact, not a finding that any agency or
            official is captured or has broken a law.
          </p>
        </div>
      </section>

      {/* Further reading */}
      <section className="pt-6 border-t border-[#D9DEE4]">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Further reading
        </h2>
        <div className="text-[13px] text-[#64748B] space-y-1.5">
          <p>Stigler, G. J. (1971). &ldquo;The Theory of Economic Regulation.&rdquo; Bell Journal of Economics and Management Science, 2(1), 3-21.</p>
          <p>Peltzman, S. (1976). &ldquo;Toward a More General Theory of Regulation.&rdquo; Journal of Law and Economics, 19(2), 211-240.</p>
          <p>Carpenter, D. &amp; Moss, D. A. (2013). &ldquo;Preventing Regulatory Capture.&rdquo; Cambridge University Press.</p>
          <p>Kwak, J. (2013). &ldquo;Cultural Capture and the Financial Crisis.&rdquo; In Preventing Regulatory Capture, Cambridge University Press.</p>
        </div>
      </section>
    </div>
  );
}

function SourceLink({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[10px] text-[#2563EB] hover:underline"
    >
      source
    </a>
  );
}

function AgencyDetail({ agency }: { agency: AgencyData }) {
  return (
    <div className="border border-[#D9DEE4] rounded-lg overflow-hidden mb-10">
      {/* Agency header */}
      <div className="bg-[#F5F7FA] px-6 py-5 border-b border-[#D9DEE4]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Link
              href={`/entity/${agency.id}`}
              prefetch={false}
              className="text-[18px] font-semibold text-[#10132A] hover:text-[#2563EB] transition-colors"
            >
              {agency.name}
            </Link>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {agency.sectors.map((s) => (
                <span key={s} className="text-[10px] bg-white text-[#64748B] px-2 py-0.5 rounded border border-[#D9DEE4]">
                  {sectorLabel(s)}
                </span>
              ))}
            </div>
          </div>
          <div className="flex gap-2 flex-shrink-0 flex-wrap justify-end">
            {agency.leaders.length > 0 && (
              <span className="text-[10px] font-medium text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                {agency.leaders.length} {agency.leaders.length === 1 ? "official" : "officials"}
              </span>
            )}
            {agency.dismissed.length > 0 && (
              <span className="text-[10px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                {agency.dismissed.length} dismissed
              </span>
            )}
            {agency.rules_issued > 0 && (
              <span className="text-[10px] font-medium text-[#64748B] bg-white px-2 py-0.5 rounded border border-[#D9DEE4]">
                {agency.rules_issued.toLocaleString()} rules issued
              </span>
            )}
          </div>
        </div>
        {agency.description && (
          <p className="text-[13px] text-[#64748B] mt-3 leading-relaxed">{agency.description}</p>
        )}
      </div>

      <div className="p-6 space-y-6">
        {/* Leaders & Revolving Door */}
        {agency.leaders.length > 0 ? (
          <div>
            <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              Leadership &amp; revolving door
            </h3>
            <div className="space-y-4">
              {agency.leaders.map((leader) => (
                <div key={leader.id} className="border border-[#E8ECF0] rounded-lg p-4 bg-[#FAFBFC]">
                  <div className="flex items-start justify-between gap-3 mb-1">
                    <div>
                      <Link
                        href={`/entity/${leader.id}`}
                        prefetch={false}
                        className="text-[15px] font-medium text-[#10132A] hover:text-[#2563EB] transition-colors"
                      >
                        {leader.name}
                      </Link>
                      {leader.role && (
                        <p className="text-[12px] text-[#64748B] mt-0.5">
                          {leader.role} <SourceLink url={leader.source_url} />
                        </p>
                      )}
                      {leader.editorial && (
                        <span className="inline-block mt-1 text-[9px] px-1.5 py-0.5 rounded border border-[#D9DEE4] bg-white text-[#64748B]">
                          Editorial inference
                        </span>
                      )}
                    </div>
                    {leader.ties.length > 0 && (
                      <span className="text-[10px] font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200 flex-shrink-0">
                        {leader.ties.length} industry {leader.ties.length === 1 ? "tie" : "ties"}
                      </span>
                    )}
                  </div>

                  {leader.ties.length > 0 ? (
                    <div className="mt-3 space-y-3">
                      {leader.ties.map((tie, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border flex-shrink-0 mt-0.5 ${tieTagColor(tie.type)}`}>
                            {relLabel(tie.type)}
                          </span>
                          <div className="text-[13px] min-w-0">
                            {tie.target_id ? (
                              <Link href={`/entity/${tie.target_id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                                {tie.target_name}
                              </Link>
                            ) : (
                              <span className="text-[#10132A]">{tie.target_name}</span>
                            )}{" "}
                            <SourceLink url={tie.source_url} />
                            {tie.description && (
                              <p className="text-[12px] text-[#64748B] mt-0.5 leading-relaxed">{tie.description}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] text-[#64748B] italic mt-2">
                      No industry connections recorded yet.
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-center py-6 border border-dashed border-[#D9DEE4] rounded-lg">
            <p className="text-[13px] text-[#64748B]">No officials tracked for this agency yet.</p>
            <p className="text-[11px] text-[#64748B] mt-1">
              Officials appear here once a cited employed_by or held_office record names the agency.
            </p>
          </div>
        )}

        {/* Dismissed enforcement actions */}
        {agency.dismissed.length > 0 && (
          <div>
            <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
              Dismissed enforcement actions
            </h3>
            <div className="space-y-2">
              {agency.dismissed.map((action) => (
                <div key={action.id} className="flex items-start gap-2 text-[13px]">
                  <span className="text-amber-600 mt-0.5 flex-shrink-0">&#x2715;</span>
                  <div>
                    <Link href={`/bill/${action.id}`} prefetch={false} className="text-[#10132A] hover:text-[#2563EB]">
                      {action.name}
                    </Link>
                    {action.description && action.name !== action.description && (
                      <p className="text-[12px] text-[#64748B]">{action.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Industry contacts */}
        {agency.influence.length > 0 && (
          <div>
            <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
              Industry contacts
              {agency.influence_count > agency.influence.length && (
                <span className="text-[#94A3B8] normal-case tracking-normal font-normal">
                  {" "}
                  · showing {agency.influence.length} of {agency.influence_count}
                </span>
              )}
            </h3>
            <div className="space-y-1.5">
              {agency.influence.map((l, i) => (
                <div key={`${l.id}-${i}`} className="flex items-center gap-2 text-[13px]">
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border text-[#64748B] bg-[#F5F7FA] border-[#D9DEE4] flex-shrink-0">
                    {relLabel(l.rel_type)}
                  </span>
                  <Link href={`/entity/${l.id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                    {l.name}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Public commenters from regulations.gov */}
        {agency.commenters.length > 0 && (
          <div>
            <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
              Public comment activity
              {agency.commenter_count > agency.commenters.length && (
                <span className="text-[#94A3B8] normal-case tracking-normal font-normal">
                  {" "}
                  · showing {agency.commenters.length} of {agency.commenter_count.toLocaleString()}
                </span>
              )}
            </h3>
            <p className="text-[12px] text-[#64748B] mb-3">
              Organizations that submitted public comments on this agency&rsquo;s proposed rules via regulations.gov
            </p>
            <div className="space-y-1.5">
              {agency.commenters.map((c) => (
                <div key={c.id} className="flex items-start gap-2 text-[13px]">
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border text-green-700 bg-green-50 border-green-200 flex-shrink-0 mt-0.5">
                    commented
                  </span>
                  <div className="min-w-0">
                    <Link href={`/entity/${c.id}`} prefetch={false} className="text-[#2563EB] hover:underline">
                      {c.name}
                    </Link>
                    {c.description && (
                      <p className="text-[11px] text-[#64748B] mt-0.5 truncate">{c.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
