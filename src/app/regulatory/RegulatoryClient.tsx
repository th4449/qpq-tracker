"use client";

// src/app/regulatory/RegulatoryClient.tsx
// Client component for the Regulatory Capture page. Provides an agency
// dropdown selector and renders the selected agency's leaders, industry
// ties, dismissed enforcement actions, and lobbying pressure.

import { useState } from "react";
import Link from "next/link";
import type { AgencyData } from "./page";

function relLabel(type: string): string {
  const labels: Record<string, string> = {
    worked_for: "Former employer",
    invested_in: "Financial interest",
    lobbied_for: "Lobbied by",
    instrument_of: "Instrument of",
    enabled: "Dismissed enforcement",
    opposed: "Limited jurisdiction",
  };
  return labels[type] ?? type.replace(/_/g, " ");
}

function tieTagColor(type: string): string {
  if (type === "worked_for") return "text-red-700 bg-red-50 border-red-200";
  if (type === "invested_in") return "text-amber-700 bg-amber-50 border-amber-200";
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
  };
  return labels[slug] ?? slug.replace(/_/g, " ");
}

export function RegulatoryClient({ agencies }: { agencies: AgencyData[] }) {
  const [selectedId, setSelectedId] = useState<string>(
    agencies.length > 0 ? agencies[0].id : ""
  );

  const selected = agencies.find((a) => a.id === selectedId) ?? null;

  // Summary stats across all agencies
  const totalLeaders = agencies.reduce((n, a) => n + a.leaders.length, 0);
  const totalIndustryTies = agencies.reduce(
    (n, a) => n + a.leaders.reduce((m, l) => m + l.industryTies.length, 0),
    0
  );
  const totalDismissed = agencies.reduce((n, a) => n + a.dismissedActions.length, 0);

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">
          Regulatory Capture
        </h1>
        <p className="text-[15px] text-[#64748B] leading-relaxed max-w-3xl">
          When the agencies meant to regulate an industry instead serve that
          industry&rsquo;s interests. Select an agency to see its leaders, their
          industry connections, and evidence of capture.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">{agencies.length}</div>
          <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">Agencies</div>
        </div>
        <div className="border border-[#D9DEE4] rounded-lg p-3 text-center">
          <div className="text-xl font-semibold text-[#10132A]">{totalLeaders}</div>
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
      </div>

      {/* Agency selector dropdown */}
      <div className="mb-6">
        <label htmlFor="agency-select" className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] block mb-2">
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
              {a.leaders.length > 0 ? ` (${a.leaders.length} officials)` : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Selected agency detail */}
      {selected && (
        <div className="border border-[#D9DEE4] rounded-lg overflow-hidden mb-10">
          {/* Agency header */}
          <div className="bg-[#F5F7FA] px-6 py-5 border-b border-[#D9DEE4]">
            <div className="flex items-start justify-between">
              <div>
                <Link
                  href={`/entity/${selected.id}`}
                  className="text-[18px] font-semibold text-[#10132A] hover:text-[#2563EB] transition-colors"
                >
                  {selected.name}
                </Link>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {selected.sectors.map((s) => (
                    <span key={s} className="text-[10px] bg-white text-[#64748B] px-2 py-0.5 rounded border border-[#D9DEE4]">
                      {sectorLabel(s)}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                {selected.leaders.length > 0 && (
                  <span className="text-[10px] font-medium text-[#2563EB] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {selected.leaders.length} {selected.leaders.length === 1 ? "official" : "officials"}
                  </span>
                )}
                {selected.dismissedActions.length > 0 && (
                  <span className="text-[10px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    {selected.dismissedActions.length} dismissed
                  </span>
                )}
              </div>
            </div>
            {selected.description && (
              <p className="text-[13px] text-[#64748B] mt-3 leading-relaxed">{selected.description}</p>
            )}
          </div>

          <div className="p-6 space-y-6">
            {/* Leaders & Revolving Door */}
            {selected.leaders.length > 0 ? (
              <div>
                <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
                  Leadership &amp; revolving door
                </h3>
                <div className="space-y-4">
                  {selected.leaders.map((leader) => (
                    <div key={leader.id} className="border border-[#E8ECF0] rounded-lg p-4 bg-[#FAFBFC]">
                      <div className="flex items-start justify-between mb-1">
                        <div>
                          <Link
                            href={`/entity/${leader.id}`}
                            className="text-[15px] font-medium text-[#10132A] hover:text-[#2563EB] transition-colors"
                          >
                            {leader.name}
                          </Link>
                          {leader.role && (
                            <p className="text-[12px] text-[#64748B] mt-0.5">{leader.role}</p>
                          )}
                        </div>
                        {leader.industryTies.length > 0 && (
                          <span className="text-[10px] font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200 flex-shrink-0">
                            {leader.industryTies.length} industry {leader.industryTies.length === 1 ? "tie" : "ties"}
                          </span>
                        )}
                      </div>

                      {leader.industryTies.length > 0 ? (
                        <div className="mt-3 space-y-3">
                          {leader.industryTies.map((tie, i) => (
                            <div key={i} className="flex items-start gap-2">
                              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border flex-shrink-0 mt-0.5 ${tieTagColor(tie.type)}`}>
                                {relLabel(tie.type)}
                              </span>
                              <div className="text-[13px] min-w-0">
                                {tie.targetId ? (
                                  <Link href={`/entity/${tie.targetId}`} className="text-[#2563EB] hover:underline">
                                    {tie.targetName}
                                  </Link>
                                ) : (
                                  <span className="text-[#10132A]">{tie.targetName}</span>
                                )}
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
                <p className="text-[11px] text-[#64748B] mt-1">Agency leader data is being added across all sectors.</p>
              </div>
            )}

            {/* Dismissed enforcement actions */}
            {selected.dismissedActions.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
                  Dismissed enforcement actions
                </h3>
                <div className="space-y-2">
                  {selected.dismissedActions.map((action, i) => (
                    <div key={i} className="flex items-start gap-2 text-[13px]">
                      <span className="text-amber-600 mt-0.5 flex-shrink-0">&#x2715;</span>
                      <div>
                        <span className="text-[#10132A]">{action.name}</span>
                        {action.description && action.name !== action.description && (
                          <p className="text-[12px] text-[#64748B]">{action.description}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Lobbyists / industry influence */}
            {selected.lobbyists.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
                  Industry influence
                </h3>
                <div className="space-y-1.5">
                  {selected.lobbyists.map((l, i) => (
                    <div key={i} className="flex items-center gap-2 text-[13px]">
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border text-[#64748B] bg-[#F5F7FA] border-[#D9DEE4] flex-shrink-0">
                        {relLabel(l.relType)}
                      </span>
                      <Link href={`/entity/${l.id}`} className="text-[#2563EB] hover:underline">
                        {l.name}
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Public commenters from regulations.gov */}
            {selected.commenters.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
                  Public comment activity
                </h3>
                <p className="text-[12px] text-[#64748B] mb-3">
                  Organizations that submitted public comments on this agency&rsquo;s proposed rules via regulations.gov
                </p>
                <div className="space-y-1.5">
                  {selected.commenters.map((c) => (
                    <div key={c.id} className="flex items-start gap-2 text-[13px]">
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border text-green-700 bg-green-50 border-green-200 flex-shrink-0 mt-0.5">
                        commented
                      </span>
                      <div className="min-w-0">
                        <Link href={`/entity/${c.id}`} className="text-[#2563EB] hover:underline">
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

            {/* Other actions */}
            {selected.otherActions.length > 0 && (
              <div>
                <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
                  Other actions
                </h3>
                <div className="space-y-1.5">
                  {selected.otherActions.map((a, i) => (
                    <div key={i} className="flex items-center gap-2 text-[13px]">
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border text-[#64748B] bg-[#F5F7FA] border-[#D9DEE4] flex-shrink-0">
                        {relLabel(a.relType)}
                      </span>
                      {a.targetId ? (
                        <Link href={`/entity/${a.targetId}`} className="text-[#2563EB] hover:underline">
                          {a.name}
                        </Link>
                      ) : (
                        <span className="text-[#10132A]">{a.name}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* All agencies quick list */}
      <section className="mb-10">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          All tracked agencies
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {agencies.map((a) => {
            const hasCapture = a.leaders.some((l) => l.industryTies.length > 0) || a.dismissedActions.length > 0;
            return (
              <button
                key={a.id}
                onClick={() => { setSelectedId(a.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                className={`text-left border rounded-lg p-3 transition-colors ${
                  a.id === selectedId
                    ? "border-[#2563EB] bg-blue-50/50"
                    : "border-[#D9DEE4] bg-white hover:border-[#2563EB]/40"
                }`}
              >
                <div className="text-[13px] font-medium text-[#10132A]">{a.name}</div>
                <div className="text-[11px] text-[#64748B] mt-1">
                  {a.leaders.length > 0 ? `${a.leaders.length} officials` : "No officials yet"}
                  {a.dismissedActions.length > 0 && (
                    <span className="text-amber-600"> · {a.dismissedActions.length} dismissed</span>
                  )}
                  {hasCapture && (
                    <span className="text-red-600"> · capture indicators</span>
                  )}
                </div>
                <div className="flex gap-1 mt-1.5">
                  {a.sectors.slice(0, 3).map((s) => (
                    <span key={s} className="text-[9px] text-[#64748B] bg-[#F5F7FA] px-1 py-0.5 rounded">
                      {sectorLabel(s)}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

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
            Regulatory capture occurs when a regulatory agency, created to act in
            the public interest, instead advances the commercial or political
            concerns of the industry it is charged with regulating. The concept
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
            dominate advisory panels and public comment processes.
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
