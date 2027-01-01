// src/app/deregulation/page.tsx
//
// Cross-industry deregulation tracker. Lists completed rollbacks (final
// rules that repeal or rescind a rule, and issued rules that were
// withdrawn), who issued each, and the lobbying clients and other entities
// whose records touch it. Petition notices and proposals are not rollbacks;
// withdrawn proposals are counted apart (migration 397). Every count and
// total is computed in SQL over all rolled-back rules (migration 291).
//
// This page makes no claim about sequence or cause: an LDA filing says a
// client lobbied on an issue, not which way, and none of the lobbying
// links here is dated before the rule's publication.

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import {
  getDeregulationNetwork,
  type RolledBackRule,
  type DeregulationAdvocate,
  type DeregulationStats,
  type StanceType,
} from "@/lib/queries/deregulation";
import { formatUsd, METRIC_DESCRIPTIONS } from "@/lib/utils/money-labels";

export const metadata: Metadata = {
  title: "Deregulation Tracker",
  description:
    "Rules repealed or withdrawn across all industries, who issued each, and which lobbying clients' filings touch them.",
};

const STANCE_LABEL: Record<StanceType, string> = {
  lobbied_for: "Lobbied on the rule (direction not disclosed)",
  advocated_for: "Supported",
  opposed: "Opposed",
  commented_on: "Commented in the docket",
};

const STANCE_MARK: Record<StanceType, string> = {
  lobbied_for: "",
  advocated_for: "+ ",
  opposed: "− ",
  commented_on: "· ",
};

const STANCE_CLASS: Record<StanceType, string> = {
  lobbied_for: "border-[#8B2D1B]/20 bg-[#8B2D1B]/5 text-[#8B2D1B]",
  advocated_for: "border-green-200 bg-green-50 text-green-800",
  opposed: "border-amber-200 bg-amber-50 text-amber-800",
  commented_on: "border-[#D9DEE4] bg-[#F5F7FA] text-[#1A3656]",
};

function fmtDate(d: string | null): string | null {
  if (!d) return null;
  const dt = new Date(d + "T00:00:00Z");
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function DeregulationPage() {
  const supabase = createServiceClient();
  const network = await getDeregulationNetwork(supabase, {
    ruleLimit: 50,
    advocateLimit: 20,
  });
  const { stats } = network;

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <div className="mb-3">
        <Link
          href="/"
          className="text-[12px] text-[#64748B] hover:text-[#2563EB]"
        >
          ← Back to Home
        </Link>
      </div>

      {/* Hero */}
      <header className="mb-10 pb-6 border-b border-[#D9DEE4]">
        <div className="flex items-start gap-4">
          <span className="text-[36px] leading-none">⚖️</span>
          <div className="flex-1">
            <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[#10132A] mb-1">
              Deregulation Tracker
            </h1>
            <p className="text-[14px] text-[#64748B] max-w-3xl leading-relaxed">
              Final rules that repeal or rescind a rule, and issued rules that
              were withdrawn, across all industries. Petitions and proposals
              are not counted. Each card shows who issued the rule and which
              lobbying clients&apos; LDA filings or docket records touch it. LDA filings disclose that a
              client lobbied on an issue, not which way. So nothing here is
              read as support for or against a rollback.
            </p>
          </div>
        </div>

        {/* Summary tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
          <StatTile label="Rules repealed" value={stats.totalRepealed} tone="warn" />
          <StatTile label="Issued rules withdrawn" value={stats.totalWithdrawn} tone="warn" />
          {stats.totalAmended > 0 && (
            <StatTile label="Rules amended to roll back" value={stats.totalAmended} tone="warn" />
          )}
          <StatTile
            label="Proposals withdrawn"
            value={stats.withdrawnProposals}
            tone="neutral"
            note="Not counted as rollbacks"
          />
          <div className="border border-[#D9DEE4] rounded px-4 py-3 bg-white">
            <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-1">
              Rules named in an LDA filing or docket
            </p>
            <p className="text-[22px] font-mono text-[#10132A]">
              {stats.rulesWithNamedPositions.toLocaleString()}
            </p>
            <p className="text-[10px] text-[#94A3B8] leading-snug mt-1">
              {stats.rulesKeywordOnly > 0
                ? `${stats.rulesKeywordOnly.toLocaleString()} more linked to ${stats.keywordOnlyEntities.toLocaleString()} clients only by a keyword in a filing's issue text`
                : "No keyword-only matches"}
            </p>
          </div>
        </div>
      </header>

      {/* Sector breakdown */}
      {network.sectorBreakdown.length > 1 && (
        <section className="mb-10">
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1">
            Rollbacks by sector
          </h2>
          <p className="text-[11px] text-[#94A3B8] mb-3">
            Sector tags on the rules themselves, matched from each rule&apos;s
            title and summary. A rule tagged with two sectors appears under
            both. Untagged rules match no sector&apos;s terms.
          </p>
          <div className="flex flex-wrap gap-2">
            {network.sectorBreakdown.map((s) => (
              <span
                key={s.sector}
                className="text-[12px] border border-[#D9DEE4] rounded-full px-3 py-1 bg-white text-[#10132A]"
              >
                {sectorLabel(s.sector)} — {s.count.toLocaleString()}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Two-column layout: rules + lobbying clients */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
        {/* Rules list — takes 2 cols */}
        <div className="lg:col-span-2">
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1">
            {stats.total > 0
              ? `${stats.total.toLocaleString()} rules rolled back`
              : "No rolled-back rules found"}
          </h2>
          {stats.total > 0 && (
            <p className="text-[11px] text-[#94A3B8] mb-3">
              Showing {Math.min(network.rules.length, stats.total).toLocaleString()}: rules
              named in a filing or record first, then rules with keyword
              matches, then the most recently published.
            </p>
          )}
          <div className="space-y-3">
            {network.rules.map((rule) => (
              <RuleCard key={rule.id} rule={rule} />
            ))}
          </div>
          {network.rules.length === 0 && (
            <p className="text-[13px] text-[#94A3B8] italic mt-4">
              No repealed or withdrawn rules on record.
            </p>
          )}
        </div>

        {/* Lobbying clients sidebar */}
        <div>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1">
            Entities linked to the most rolled-back rules
          </h2>
          <p className="text-[11px] text-[#94A3B8] mb-3">
            Government bodies excluded. &ldquo;Rules&rdquo; counts distinct
            rolled-back rules; &ldquo;named&rdquo; means a filing or record
            names the rule, &ldquo;keyword&rdquo; a keyword match only.
          </p>
          <AdvocateTable rows={network.topAdvocates} />
        </div>
      </div>

      {/* Methodology footnote */}
      <Methodology stats={stats} />
    </div>
  );
}

// -- Helper components -------------------------------------------------------

function StatTile({
  label,
  value,
  tone,
  note,
}: {
  label: string;
  value: number;
  tone: "warn" | "neutral";
  note?: string;
}) {
  const cls = tone === "warn" ? "text-amber-700" : "text-[#10132A]";
  return (
    <div className="border border-[#D9DEE4] rounded px-4 py-3 bg-white">
      <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-1">
        {label}
      </p>
      <p className={`text-[22px] font-mono ${cls}`}>{value.toLocaleString()}</p>
      {note && <p className="text-[10px] text-[#94A3B8] leading-snug mt-1">{note}</p>}
    </div>
  );
}

function RuleCard({ rule }: { rule: RolledBackRule }) {
  const actionColor =
    rule.ruleAction === "repealed"
      ? "bg-red-100 text-red-800"
      : rule.ruleAction === "withdrawn"
        ? "bg-amber-100 text-amber-800"
        : "bg-stone-100 text-stone-700";

  const published = fmtDate(rule.publishedOn);
  const effective = fmtDate(rule.effectiveOn);

  return (
    <div className="border border-[#D9DEE4] rounded-lg px-4 py-3 bg-white hover:shadow-sm transition-shadow">
      <div className="flex items-start gap-2 mb-1">
        <Link
          href={`/bill/${rule.id}`}
          prefetch={false}
          className="text-[14px] text-[#10132A] hover:text-[#2563EB] hover:underline leading-snug flex-1"
        >
          {rule.title.length > 120
            ? rule.title.slice(0, 120) + "…"
            : rule.title}
        </Link>
        <span
          className={`text-[10px] px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${actionColor}`}
        >
          {rule.ruleAction}
        </span>
      </div>

      <div className="flex items-center gap-3 flex-wrap text-[11px] text-[#94A3B8] mb-2">
        {rule.issuedBy.length > 0 && (
          <span>
            <span className="text-[#64748B]">Issued by</span>{" "}
            {rule.issuedBy.join(", ")}
          </span>
        )}
        {published && <span>Published {published}</span>}
        {effective && effective !== published && <span>Effective {effective}</span>}
        {rule.sectors.map((s) => (
          <span key={s} className="border border-[#D9DEE4] rounded px-1.5 py-0.5">
            {sectorLabel(s)}
          </span>
        ))}
      </div>

      {(rule.namedCount > 0 || rule.keywordMatchCount > 0) && (
        <div className="text-[11px] text-[#64748B] mb-2">
          {rule.namedCount > 0 && (
            <span>
              {rule.namedCount.toLocaleString()}{" "}
              {rule.namedCount === 1 ? "entity" : "entities"} named this rule in a filing or
              record
              {rule.lobbiedCount > 0 && ` (${rule.lobbiedCount} lobbied on it`}
              {rule.supportedCount > 0 && `, ${rule.supportedCount} supported`}
              {rule.opposedCount > 0 && `, ${rule.opposedCount} opposed`}
              {rule.commentedCount > 0 && `, ${rule.commentedCount} commented`}
              {rule.lobbiedCount > 0 && ")"}
            </span>
          )}
          {rule.namedCount > 0 && rule.keywordMatchCount > 0 && " · "}
          {rule.keywordMatchCount > 0 && (
            <span className="text-[#94A3B8]">
              {rule.keywordMatchCount.toLocaleString()}{" "}
              {rule.keywordMatchCount === 1 ? "client's filing shares" : "clients' filings share"} a
              keyword with this rule (keyword match, not a named reference)
            </span>
          )}
        </div>
      )}

      {rule.topEntities.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {rule.topEntities.map((a) => (
            <Link
              key={a.id}
              href={`/entity/${a.id}`}
              prefetch={false}
              className={`text-[11px] px-2 py-0.5 rounded-full border hover:underline ${
                a.evidence === "named"
                  ? STANCE_CLASS[a.relationshipType]
                  : "border-dashed border-[#D9DEE4] bg-white text-[#94A3B8]"
              }`}
              title={
                a.evidence === "named"
                  ? STANCE_LABEL[a.relationshipType]
                  : "Keyword match between an LDA filing's issue text and this rule; the filing does not name the rule"
              }
            >
              {a.evidence === "named" ? STANCE_MARK[a.relationshipType] : "~ "}
              {a.name.length > 36 ? a.name.slice(0, 36) + "…" : a.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function AdvocateTable({ rows }: { rows: DeregulationAdvocate[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-[12px] text-[#94A3B8] italic">
        No entity outside government has a filing or record touching a
        rolled-back rule yet.
      </p>
    );
  }
  return (
    <div className="border border-[#D9DEE4] rounded overflow-hidden">
      <table className="w-full text-[12px]">
        <thead className="bg-[#1A3656] text-left text-white/80">
          <tr>
            <th className="px-3 py-2 font-medium">Entity</th>
            <th
              className="px-3 py-2 font-medium text-right"
              title="Distinct rolled-back rules this entity's filings or records touch: named in a filing or record / keyword match only"
            >
              Rules
            </th>
            <th
              className="px-3 py-2 font-medium text-right"
              title={METRIC_DESCRIPTIONS.lobbying_client_spend}
            >
              LDA spend, all issues
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#D9DEE4]/50">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-[#F5F7FA]">
              <td className="px-3 py-2">
                <Link
                  href={`/entity/${r.id}`}
                  prefetch={false}
                  className="text-[#2563EB] hover:text-[#1A3656] hover:underline"
                >
                  {r.name}
                </Link>
                <span className="ml-1 text-[10px] text-[#94A3B8] uppercase">
                  {r.type}
                </span>
              </td>
              <td className="px-3 py-2 text-right font-mono whitespace-nowrap">
                {r.ruleCount}
                <span className="block text-[9px] text-[#94A3B8] font-sans">
                  {r.namedRuleCount} named · {r.keywordRuleCount} keyword
                </span>
              </td>
              <td
                className="px-3 py-2 text-right font-mono"
                title="This client's whole LDA total across every issue it reported, not spend on these rules"
              >
                {r.hasFilings ? formatUsd(r.ldaSpendAllIssues, { compact: true }) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[10px] text-[#94A3B8] px-3 py-2 border-t border-[#D9DEE4]/50 leading-snug">
        LDA spend is each client&apos;s whole reported total across all issues
        (filings superseded by an amendment or flagged excluded are skipped).
        It is not spend on these rules.
      </p>
    </div>
  );
}

function Methodology({ stats }: { stats: DeregulationStats }) {
  const links = stats.namedEdges + stats.keywordEdges;
  return (
    <section className="border-t border-[#D9DEE4] pt-6">
      <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
        Methodology
      </h2>
      <div className="text-[12px] text-[#64748B] leading-relaxed max-w-3xl space-y-2">
        <p>
          <strong>Rules.</strong> A rule counts as rolled back when a final
          rule repeals, rescinds or removes it, or when the agency withdraws a
          rule it had issued. The type comes from each Federal Register
          document&apos;s action field. Petition notices, proposals (including
          proposals to withdraw or rescind), corrections, delays, stays and FAA
          airspace changes are not counted. An amendment counts only when an
          editor marks it as a rollback. The{" "}
          {stats.withdrawnProposals.toLocaleString()} withdrawn proposals are
          shown apart: a proposal withdrawn before it took effect changes no
          rule in force. Counts cover every such rule in the database, not only
          the rules listed on this page. &ldquo;Issued by&rdquo; is the agency
          list on the Federal Register record.
        </p>
        <p>
          <strong>Sectors.</strong> Tags come from terms in each rule&apos;s
          title and summary, such as &ldquo;pipeline safety&rdquo; for energy
          or &ldquo;DFARS&rdquo; for defense. The issuing agency is not used.
          A rule that matches no sector&apos;s terms is untagged.
        </p>
        <p>
          <strong>Positions.</strong> Relationship rows of type lobbied_for,
          advocated_for, opposed, advocated_against and commented_on pointing
          at a rolled-back rule, from entities that are not government or
          legislative bodies. Rows inferred from PAC donations (tagged
          editorial_inference) are excluded, as are the issuing-agency rows
          (shaped_policy, issued_rule, proposed_rule), which are shown as
          &ldquo;Issued by&rdquo; instead. lobbied_for is rendered
          &ldquo;lobbied on&rdquo;: an LDA filing lists the issues a client
          lobbied on, not which way.
        </p>
        <p>
          <strong>Named versus keyword match.</strong> A position is
          &ldquo;named&rdquo; when the LDA filing, docket record or curated
          stance names the rule. Rows created by matching a keyword in a
          filing&apos;s issue text to a rule&apos;s subject are shown as
          keyword matches, styled apart, and never counted as a position on
          the rule. At present {stats.rulesWithNamedPositions.toLocaleString()}{" "}
          rolled-back {stats.rulesWithNamedPositions === 1 ? "rule is" : "rules are"} named
          in a filing or record and {stats.rulesKeywordOnly.toLocaleString()} have keyword
          matches only ({stats.keywordEdges.toLocaleString()} rows from{" "}
          {stats.keywordOnlyEntities.toLocaleString()} clients).
        </p>
        <p>
          <strong>Dollar figures.</strong> The only amounts on this page are
          each client&apos;s whole LDA total across all issues, with filings
          superseded by an amendment or flagged excluded skipped. Summed once
          per client, the {stats.namedClientsWithFilings.toLocaleString()} clients whose
          filings name a rolled-back rule report{" "}
          {formatUsd(stats.namedClientsLdaSpendAllIssues)} in all-issue LDA spend. The{" "}
          {stats.keywordClientsWithFilings.toLocaleString()} keyword-matched clients report{" "}
          {formatUsd(stats.keywordClientsLdaSpendAllIssues)}. Neither figure is
          spend on these rules.
        </p>
        <p>
          <strong>Sequence.</strong> {stats.edgesDatedBeforePublication.toLocaleString()} of
          the {links.toLocaleString()} position and keyword rows carry a date before the
          rule&apos;s publication. There is no comparison group of rules that
          were not rolled back. Thus this page makes no claim that lobbying
          preceded or caused any rollback. The lobbying shown is publicly
          disclosed, and no violation of law is alleged.
        </p>
      </div>
    </section>
  );
}

// Sector slug → display name (same labels as SankeyFilterPanel)
function sectorLabel(s: string): string {
  const labels: Record<string, string> = {
    crypto: "Crypto",
    defense: "Defense",
    energy_fossil_fuels: "Energy",
    energy: "Energy",
    finance_banking: "Finance",
    insurance: "Insurance",
    israel_lobby: "Israel Lobby",
    pharmaceuticals: "Pharma",
    tech_ai: "Tech / AI",
    utilities: "Utilities",
    sugar: "Sugar",
    corn: "Corn",
    agriculture: "Agriculture",
    chemicals: "Chemicals",
    housing: "Housing",
    immigration: "Immigration",
    labor: "Labor",
    environment: "Environment",
    trump_inc: "Trump Inc.",
    untagged: "Untagged",
  };
  return labels[s] ?? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
