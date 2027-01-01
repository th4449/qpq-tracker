// src/app/regulations/page.tsx
//
// Which federal regulations attract the most lobbying. Ranks rule families
// by the number of entities whose LDA filing or docket record names the
// rule, shows the lobbying clients connected to each, and breaks the
// picture down by sector. Every number is computed in SQL over the full
// tables (migration 291).
//
// This page used to be titled "Regulation Cost Tracker" and promised cost
// estimates parsed from rule abstracts. No row in policy_outcomes carries
// estimated_cost_from_abstract or eo12866_significant, so the cost framing
// was removed rather than rendered as $0.

import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { sectorHref } from "@/lib/sector-links";
import {
  getMostLobbiedRegulations,
  getRegulationLobbyingStats,
  getSectorLobbyingSummaries,
  type PositionType,
} from "@/lib/queries/regulation-costs";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Most-Lobbied Regulations",
  description:
    "Which federal regulations attract the most lobbying. See which companies and trade groups lobbied on each rule, as reported in Senate LDA filings.",
};

function fmtDollar(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  if (n === 0) return "$0";
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

// Rule tags without a sector page (housing, immigration) render as a plain
// card rather than a link to a 404.
function SectorCard({ href, className, children }: { href: string | null; className: string; children: ReactNode }) {
  return href ? (
    <Link href={href} prefetch={false} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

const SECTOR_LABELS: Record<string, string> = {
  defense: "Defense",
  energy_fossil_fuels: "Energy / Fossil Fuels",
  energy: "Energy",
  pharmaceuticals: "Pharmaceuticals",
  finance_banking: "Finance / Banking",
  insurance: "Insurance",
  tech_ai: "Tech / AI",
  crypto: "Crypto",
  utilities: "Utilities",
  sugar: "Sugar",
  corn: "Corn / Ethanol",
  agriculture: "Agriculture",
  housing: "Housing",
  immigration: "Immigration",
  labor: "Labor",
  environment: "Environment",
  israel_lobby: "Israel Lobby",
  fara: "Foreign Agents",
  trump_inc: "Trump Inc.",
  think_tanks: "Think Tanks",
};

const ACTION_COLORS: Record<string, string> = {
  proposed: "bg-blue-100 text-blue-800",
  finalized: "bg-green-100 text-green-800",
  withdrawn: "bg-amber-100 text-amber-800",
  repealed: "bg-red-100 text-red-800",
  amended: "bg-stone-100 text-stone-700",
  executive_action: "bg-purple-100 text-purple-800",
};

// What each stance edge type means on this page. lobbied_for is an LDA
// filing that lists the rule: it says the client lobbied on it, not which
// way, so it is rendered direction-neutral.
const POSITION_LABEL: Record<PositionType, string> = {
  lobbied_for: "Lobbied on (direction not disclosed)",
  advocated_for: "Supported",
  opposed: "Opposed",
  commented_on: "Commented in the docket",
};

const POSITION_MARK: Record<PositionType, string> = {
  lobbied_for: "",
  advocated_for: "+ ",
  opposed: "− ",
  commented_on: "· ",
};

const POSITION_CLASS: Record<PositionType, string> = {
  lobbied_for: "bg-[#8B2D1B]/8 text-[#8B2D1B]",
  advocated_for: "bg-green-50 text-green-800",
  opposed: "bg-amber-50 text-amber-800",
  commented_on: "bg-[#F5F7FA] text-[#1A3656]",
};

export default async function RegulationLobbyingPage() {
  const [regulations, sectorSummaries, stats] = await Promise.all([
    getMostLobbiedRegulations(30),
    getSectorLobbyingSummaries(),
    getRegulationLobbyingStats(),
  ]);

  const sectorCards = sectorSummaries
    .filter((s) => s.namedEntities > 0)
    .slice(0, 12);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <Link
        href="/"
        className="text-[12px] text-[#64748B] hover:text-[#2563EB] mb-4 inline-block transition-colors"
      >
        &larr; Back to Influence Map
      </Link>

      {/* Hero */}
      <div
        className="rounded-xl overflow-hidden mb-10 px-6 sm:px-10 py-8 sm:py-12"
        style={{ background: "#1F1410" }}
      >
        <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#D4A574] mb-2">
          Regulation Lobbying Tracker
        </div>
        <h1 className="text-[28px] sm:text-[38px] tracking-[-0.02em] text-white leading-[1.15] mb-4 font-display">
          Regulations that attract the most lobbying
        </h1>
        <p className="text-[15px] text-white/70 max-w-2xl leading-relaxed mb-8">
          Companies and trade groups report the rules they lobby on in their
          Senate LDA filings. We match those filings, docket records and
          curated stances to the Federal Register rules we track. Then we rank
          the rules by how many entities named them. An LDA amount covers every
          issue on the filing, so no dollar figure here is spend on a single
          rule.
        </p>

        {/* Summary stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-[24px] sm:text-[30px] tabular-nums text-[#D4A574] leading-none font-display">
              {fmtDollar(stats.namedClientsLdaSpendAllIssues)}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              Clients&apos; LDA spend, all issues
            </div>
            <div className="text-[10px] text-white/40 mt-1 leading-snug">
              Whole LDA totals of the {stats.namedClientsWithFilings.toLocaleString()} clients
              whose filings name a tracked rule, each counted once. Not spend on
              these rules.
            </div>
          </div>
          <div>
            <div className="text-[24px] sm:text-[30px] tabular-nums text-white leading-none font-display">
              {stats.familyCount.toLocaleString()}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              Rules tracked
            </div>
            <div className="text-[10px] text-white/40 mt-1 leading-snug">
              {stats.documentCount.toLocaleString()} Federal Register documents; a rule,
              its versions and its corrections count once.
            </div>
          </div>
          <div>
            <div className="text-[24px] sm:text-[30px] tabular-nums text-white leading-none font-display">
              {stats.familiesWithNamedPositions.toLocaleString()}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              Rules named in a filing or record
            </div>
            <div className="text-[10px] text-white/40 mt-1 leading-snug">
              Rules an LDA filing, docket record or curated stance names.
            </div>
          </div>
          <div>
            <div className="text-[24px] sm:text-[30px] tabular-nums text-white leading-none font-display">
              {stats.namedEntities.toLocaleString()}
            </div>
            <div className="text-[10px] text-white/50 uppercase tracking-[0.12em] mt-1">
              Entities with a recorded position
            </div>
            <div className="text-[10px] text-white/40 mt-1 leading-snug">
              {stats.namedEdges.toLocaleString()} filing, docket and stance records.
            </div>
          </div>
        </div>

        {stats.familiesKeywordOnly > 0 && (
          <p className="text-[12px] text-white/50 mt-6 max-w-3xl leading-relaxed">
            A further {stats.familiesKeywordOnly.toLocaleString()} rules are linked to{" "}
            {stats.keywordOnlyEntities.toLocaleString()} clients only by a keyword
            shared between a filing&apos;s issue text and the rule&apos;s subject
            (for example &ldquo;NDAA&rdquo;). Those matches are not ranked or
            added into any dollar figure on this page.
          </p>
        )}
      </div>

      {/* Sector breakdown */}
      {sectorCards.length > 0 && (
        <section className="mb-10">
          <h2 className="text-[22px] tracking-[-0.015em] text-[#1F1A17] mb-1 font-display">
            Lobbying on regulations by sector
          </h2>
          <p className="text-[13px] text-[#64748B] mb-5">
            Sectors are the tags on the rules themselves. Each card counts a
            client once however many of the sector&apos;s rules it named.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sectorCards.map((s) => (
              <SectorCard
                key={s.sector}
                href={sectorHref(s.sector)}
                className="block rounded-lg border border-[#8B2D1B]/12 bg-[#FBF7EF] px-5 py-4 hover:border-[#8B2D1B]/30 transition-colors"
              >
                <div className="text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B] font-semibold mb-1">
                  {SECTOR_LABELS[s.sector] ?? s.sector}
                </div>
                <div
                  className="text-[22px] tabular-nums text-[#6B1A1A] leading-none mb-1"
                  style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
                >
                  {s.clientsWithFilings > 0 ? fmtDollar(s.clientsLdaSpendAllIssues) : "—"}
                </div>
                <div className="text-[10px] text-[#8B2D1B]/70 mb-2 leading-snug">
                  {s.clientsWithFilings > 0
                    ? `Clients' LDA spend across all issues (${s.clientsWithFilings.toLocaleString()} ${
                        s.clientsWithFilings === 1 ? "client" : "clients"
                      }, each once). Not spend on these rules.`
                    : "No LDA filing names a rule in this sector."}
                </div>
                <div className="text-[11px] text-[#3A3530]/70 leading-snug">
                  {s.familyCount.toLocaleString()} rules tracked &middot;{" "}
                  {s.familiesWithNamedPositions.toLocaleString()} named in a filing or record
                  &middot; {s.namedEntities.toLocaleString()} entities with a position
                  {s.keywordOnlyEntities > 0 &&
                    ` · ${s.keywordOnlyEntities.toLocaleString()} keyword matches not counted`}
                </div>
                {s.topRegulationTitle && (
                  <div className="text-[11px] text-[#3A3530]/60 mt-2 leading-snug">
                    Most-named: {s.topRegulationTitle.length > 70
                      ? s.topRegulationTitle.slice(0, 70) + "…"
                      : s.topRegulationTitle}{" "}
                    ({s.topRegulationNamedCount})
                  </div>
                )}
              </SectorCard>
            ))}
          </div>
        </section>
      )}

      {/* Most-lobbied regulations */}
      <section>
        <h2 className="text-[22px] tracking-[-0.015em] text-[#1F1A17] mb-2 font-display">
          Most-lobbied regulations
        </h2>
        <p className="text-[13px] text-[#64748B] mb-6">
          Rules ranked by the number of entities whose LDA filing, docket
          record or curated stance names them. &ldquo;Lobbied on&rdquo; means
          the filing lists the rule. LDA filings do not disclose which way a
          client lobbied. Click a rule for the full position list.
        </p>

        {regulations.length === 0 && (
          <p className="text-[13px] text-[#94A3B8] italic">
            No regulation is named in a lobbying filing or docket record yet.
          </p>
        )}

        <div className="space-y-4">
          {regulations.map((reg) => (
            <Link
              key={reg.familyKey}
              href={`/bill/${reg.id}`}
              prefetch={false}
              className="block rounded-lg border border-[#D9DEE4] bg-white px-5 py-4 hover:border-[#8B2D1B]/30 hover:shadow-sm transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    {reg.ruleAction && (
                      <span
                        className={`text-[9px] px-2 py-0.5 rounded uppercase tracking-wide font-medium ${ACTION_COLORS[reg.ruleAction] ?? "bg-stone-100 text-stone-700"}`}
                      >
                        {reg.ruleAction.replace(/_/g, " ")}
                      </span>
                    )}
                    {reg.sectors.map((s) => (
                      <span
                        key={s}
                        className="text-[9px] px-2 py-0.5 rounded bg-[#F5F7FA] text-[#64748B]"
                      >
                        {SECTOR_LABELS[s] ?? s}
                      </span>
                    ))}
                    {reg.documentCount > 1 && (
                      <span className="text-[9px] px-2 py-0.5 rounded bg-[#F5F7FA] text-[#64748B]">
                        {reg.documentCount} documents
                      </span>
                    )}
                  </div>
                  <h3 className="text-[15px] text-[#1F1A17] leading-snug mb-2">
                    {reg.title.length > 120
                      ? reg.title.slice(0, 120) + "…"
                      : reg.title}
                  </h3>

                  {/* Who took a position */}
                  <div className="flex flex-wrap gap-1.5">
                    {reg.positions.slice(0, 6).map((p) => (
                      <span
                        key={p.entityId}
                        title={POSITION_LABEL[p.relationshipType]}
                        className={`text-[10px] px-2 py-0.5 rounded ${POSITION_CLASS[p.relationshipType]}`}
                      >
                        {POSITION_MARK[p.relationshipType]}
                        {p.entityName.length > 30
                          ? p.entityName.slice(0, 30) + "…"
                          : p.entityName}
                      </span>
                    ))}
                    {reg.namedCount > 6 && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#F5F7FA] text-[#64748B]">
                        +{reg.namedCount - 6} more
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#94A3B8] mt-2">
                    {reg.lobbiedCount > 0 && `${reg.lobbiedCount} lobbied on`}
                    {reg.supportedCount > 0 && ` · ${reg.supportedCount} supported`}
                    {reg.opposedCount > 0 && ` · ${reg.opposedCount} opposed`}
                    {reg.commentedCount > 0 && ` · ${reg.commentedCount} commented`}
                    {reg.keywordMatchCount > 0 &&
                      ` · ${reg.keywordMatchCount} keyword matches not counted`}
                  </div>
                </div>

                {/* Right side stats */}
                <div className="text-right flex-shrink-0 max-w-[180px]">
                  <div className="text-[18px] tabular-nums text-[#1F1A17] leading-none font-display">
                    {reg.namedCount}
                  </div>
                  <div className="text-[10px] text-[#64748B] uppercase tracking-wide mt-0.5">
                    {reg.namedCount === 1 ? "entity named it" : "entities named it"}
                  </div>
                  {reg.clientsWithFilings > 0 && (
                    <div className="mt-2">
                      <div className="text-[13px] tabular-nums text-[#8B2D1B] leading-none">
                        {fmtDollar(reg.clientsLdaSpendAllIssues)}
                      </div>
                      <div className="text-[9px] text-[#8B2D1B]/70 leading-snug mt-0.5">
                        {reg.clientsWithFilings}{" "}
                        {reg.clientsWithFilings === 1 ? "client's" : "clients'"} LDA spend
                        across all issues, not on this rule
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Methodology footer */}
      <div className="mt-12 pt-6 border-t border-[#D9DEE4] text-[11px] text-[#64748B] leading-relaxed max-w-3xl">
        <p className="mb-2">
          <strong>What is counted.</strong> Regulations are policy outcomes of
          type &ldquo;regulation&rdquo;: Federal Register rules plus curated
          state and federal dockets. A rule, its proposed and final versions
          and its corrections are grouped by Regulation Identifier Number and
          title and counted once. A position is a relationship of type
          lobbied_for, advocated_for, opposed, advocated_against or
          commented_on pointing at the rule. Positions inferred from PAC
          donations (tagged editorial_inference) or from an entity&apos;s
          sector are excluded. Relationships
          that record the issuing agency (issued_rule, proposed_rule,
          shaped_policy) are not positions.
        </p>
        <p className="mb-2">
          <strong>Named versus keyword match.</strong> A position counts when
          its source names the rule: an LDA filing that lists it among the
          client&apos;s specific issues, a docket filing, or a curated stance
          with a citation. Relationships created by matching a keyword in a
          filing&apos;s issue text to a rule&apos;s subject are reported as
          &ldquo;keyword matches&rdquo; and are neither ranked nor added into
          any dollar figure.
        </p>
        <p className="mb-2">
          <strong>Dollar figures.</strong> Every amount on this page is the
          sum of the whole LDA totals of the clients whose filings name the
          rule (or a rule in the sector), each client counted once per card.
          Filings superseded by an amendment or flagged excluded are skipped.
          An LDA amount covers every issue on a filing, so none of these
          figures is spend on a particular rule. Cost estimates for the rules
          themselves are not in the database and are not shown. The lobbying
          shown is publicly disclosed, and no violation of law is alleged.
        </p>
        <p>
          Sources include{" "}
          <a
            href="https://lda.senate.gov/"
            className="underline hover:text-[#2563EB]"
            target="_blank"
            rel="noopener"
          >
            Senate LDA
          </a>
          ,{" "}
          <a
            href="https://www.federalregister.gov/"
            className="underline hover:text-[#2563EB]"
            target="_blank"
            rel="noopener"
          >
            Federal Register
          </a>
          , and{" "}
          <a
            href="https://www.reginfo.gov/"
            className="underline hover:text-[#2563EB]"
            target="_blank"
            rel="noopener"
          >
            OIRA RegInfo
          </a>
          .
        </p>
      </div>
    </div>
  );
}
