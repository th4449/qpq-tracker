// src/app/deregulation/page.tsx
//
// Cross-industry deregulation tracker. Shows rules withdrawn, repealed,
// or amended — the "industry pays, rule dies" pattern — with the
// lobbying and donation money connected to each rollback. Unlike the
// sector pages this cuts across all industries.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

import type { Metadata } from "next";
import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import {
  getDeregulationNetwork,
  type RolledBackRule,
  type DeregulationAdvocate,
} from "@/lib/queries/deregulation";
import { formatUsd, METRIC_DESCRIPTIONS } from "@/lib/utils/money-labels";

export const metadata: Metadata = {
  title: "Deregulation Tracker",
  description:
    "Track which rules have been withdrawn, repealed, or amended and which industries, PACs, and lobbyists pushed for each rollback.",
};

export default async function DeregulationPage() {
  const supabase = createServiceClient();
  const network = await getDeregulationNetwork(supabase);

  const totalRules =
    network.stats.totalWithdrawn +
    network.stats.totalRepealed +
    network.stats.totalAmended;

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
              Rules that have been withdrawn, repealed, or amended across all
              industries. Each card shows the entities that lobbied for or
              against the rollback. This page surfaces the &ldquo;industry
              pays, rule dies&rdquo; pattern that cuts across sectors.
            </p>
          </div>
        </div>

        {/* Summary tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
          <StatTile
            label="Rules withdrawn"
            value={network.stats.totalWithdrawn}
            tone="warn"
          />
          <StatTile
            label="Rules repealed"
            value={network.stats.totalRepealed}
            tone="warn"
          />
          <StatTile
            label="Rules amended"
            value={network.stats.totalAmended}
            tone="neutral"
          />
          <div className="border border-[#D9DEE4] rounded px-4 py-3 bg-white">
            <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-1">
              Advocate lobbying spend
            </p>
            <p
              className="text-[18px] font-mono text-[#7A1D1D]"
              title={METRIC_DESCRIPTIONS.lobbying_client_spend}
            >
              {formatUsd(network.stats.totalLobbyingSpend)}
            </p>
          </div>
        </div>
      </header>

      {/* Sector breakdown */}
      {network.sectorBreakdown.length > 1 && (
        <section className="mb-10">
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Rollbacks by sector
          </h2>
          <div className="flex flex-wrap gap-2">
            {network.sectorBreakdown.map((s) => (
              <span
                key={s.sector}
                className="text-[12px] border border-[#D9DEE4] rounded-full px-3 py-1 bg-white text-[#10132A]"
              >
                {sectorLabel(s.sector)} — {s.count}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Two-column layout: rules + advocates */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
        {/* Rules list — takes 2 cols */}
        <div className="lg:col-span-2">
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            {totalRules > 0
              ? `${totalRules} rules rolled back or amended`
              : "No rolled-back rules found yet"}
          </h2>
          <div className="space-y-3">
            {network.rules.slice(0, 50).map((rule) => (
              <RuleCard key={rule.id} rule={rule} />
            ))}
          </div>
          {network.rules.length === 0 && (
            <p className="text-[13px] text-[#94A3B8] italic mt-4">
              No withdrawn, repealed, or amended rules have been ingested
              yet. Run the Federal Register ingestion script to populate
              this page.
            </p>
          )}
        </div>

        {/* Top advocates sidebar */}
        <div>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top deregulation advocates
          </h2>
          <AdvocateTable rows={network.topAdvocates} />
        </div>
      </div>

      {/* Methodology footnote */}
      <section className="border-t border-[#D9DEE4] pt-6">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
          Methodology
        </h2>
        <p className="text-[12px] text-[#64748B] leading-relaxed max-w-3xl">
          This page surfaces policy outcomes where metadata.rule_action is
          &ldquo;withdrawn,&rdquo; &ldquo;repealed,&rdquo; or
          &ldquo;amended&rdquo; — as classified by the Federal Register
          ingestion script from the document action field. Advocate counts
          come from relationship rows of type lobbied_for, advocated_for,
          commented_on, and shaped_policy pointing at these outcomes.
          Lobbying dollar figures are LDA-reported totals from Senate
          quarterly filings and may understate actual spending. Click any
          entity or rule to see its full profile.
        </p>
      </section>
    </div>
  );
}

// -- Helper components -------------------------------------------------------

function StatTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "warn" | "neutral";
}) {
  const cls = tone === "warn" ? "text-amber-700" : "text-[#10132A]";
  return (
    <div className="border border-[#D9DEE4] rounded px-4 py-3 bg-white">
      <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-1">
        {label}
      </p>
      <p className={`text-[22px] font-mono ${cls}`}>{value}</p>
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

  return (
    <div className="border border-[#D9DEE4] rounded-lg px-4 py-3 bg-white hover:shadow-sm transition-shadow">
      <div className="flex items-start gap-2 mb-1">
        <Link
          href={`/bill/${rule.id}`}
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

      <div className="flex items-center gap-3 text-[11px] text-[#94A3B8] mb-2">
        {rule.agency && <span>{rule.agency}</span>}
        {rule.sector && (
          <span className="border border-[#D9DEE4] rounded px-1.5 py-0.5">
            {sectorLabel(rule.sector)}
          </span>
        )}
        {rule.advocateCount > 0 && (
          <span>{rule.advocateCount} entities took a position</span>
        )}
      </div>

      {rule.topAdvocates.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {rule.topAdvocates.map((a) => (
            <Link
              key={a.id}
              href={`/entity/${a.id}`}
              className={`text-[11px] px-2 py-0.5 rounded-full border ${
                a.side === "supporting"
                  ? "border-green-200 bg-green-50 text-green-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              } hover:underline`}
              title={`${a.side === "supporting" ? "Advocated for" : "Opposed"} this rollback`}
            >
              {a.side === "supporting" ? "+" : "−"} {a.name}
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
        No advocate data yet.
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
              title="Number of rolled-back rules this entity lobbied for or advocated for"
            >
              Rules
            </th>
            <th
              className="px-3 py-2 font-medium text-right"
              title={METRIC_DESCRIPTIONS.lobbying_client_spend}
            >
              Lobbying
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#D9DEE4]/50">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-[#F5F7FA]">
              <td className="px-3 py-2">
                <Link
                  href={`/entity/${r.id}`}
                  className="text-[#2563EB] hover:text-[#1A3656] hover:underline"
                >
                  {r.name}
                </Link>
                <span className="ml-1 text-[10px] text-[#94A3B8] uppercase">
                  {r.type}
                </span>
              </td>
              <td className="px-3 py-2 text-right font-mono">
                {r.rulesInfluenced}
              </td>
              <td className="px-3 py-2 text-right font-mono">
                {r.lobbyingSpend > 0
                  ? formatUsd(r.lobbyingSpend, { compact: true })
                  : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Sector slug → display name (same labels as SankeyFilterPanel)
function sectorLabel(s: string): string {
  const labels: Record<string, string> = {
    crypto: "Crypto",
    defense: "Defense",
    energy_fossil_fuels: "Energy",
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
    untagged: "Untagged",
  };
  return labels[s] ?? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
