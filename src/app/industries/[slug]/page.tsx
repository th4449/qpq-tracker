// src/app/industries/[slug]/page.tsx
//
// P7-T6 — industry traversal page. Click an industry, see the donor →
// PAC → candidate → outcome chain plus an editorial money-trail
// narrative. The user can click any entity to drill in.

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import {
  getIndustryNetwork,
  composeIndustryNarrative,
  getIndustryGraphData,
  type IndustryMember,
  type IndustryOutcome,
} from "@/lib/queries/industry";
import { IndustryGraph } from "./IndustryGraph";
import { formatUsd, METRIC_DESCRIPTIONS } from "@/lib/utils/money-labels";

// Same SECTOR_DEFS shape as /sectors page. Keep them aligned so naming
// matches across the site.
const SECTOR_DEFS: Record<string, {
  name: string;
  description: string;
  icon: string;
}> = {
  crypto: {
    name: "Crypto / Digital Assets",
    description:
      "Cryptocurrency exchanges, blockchain companies, and the super PACs Fairshake, Defend American Jobs, and Protect Progress that fund crypto-aligned candidates.",
    icon: "₿",
  },
  israel_lobby: {
    name: "Israel Lobby",
    description:
      "Pro-Israel PACs, lobbying organizations, and think tanks. AIPAC, United Democracy Project, DMFI, and J Street.",
    icon: "✡",
  },
  energy_fossil_fuels: {
    name: "Energy / Fossil Fuels",
    description:
      "Oil, gas, coal, and petrochemical companies plus trade associations like API.",
    icon: "⛽",
  },
  defense: {
    name: "Defense / Military-Industrial",
    description:
      "Lockheed Martin, Boeing, RTX, Northrop Grumman, General Dynamics, BAE Systems, and the revolving door between the Pentagon and the contractors.",
    icon: "✈",
  },
  pharmaceuticals: {
    name: "Pharmaceuticals",
    description:
      "Pharmaceutical manufacturers and their lobbying arm PhRMA. Active on drug pricing, FDA approval, Medicare Part D.",
    icon: "℞",
  },
  tech_ai: {
    name: "Tech / AI",
    description:
      "Big Tech, AI labs, and their PACs lobbying on antitrust, content moderation, AI regulation, and TikTok.",
    icon: "⌘",
  },
  finance_banking: {
    name: "Finance / Banking",
    description:
      "Major banks, broker-dealers, and the financial services lobby. Active on Basel III, Dodd-Frank, CFPB rules.",
    icon: "$",
  },
  insurance: {
    name: "Insurance",
    description:
      "Health insurers, P&C carriers, and AHIP. Active on prior authorization, ACA marketplace, Medicare Advantage.",
    icon: "🏥",
  },
  utilities: {
    name: "Utilities",
    description:
      "Electric and gas utilities, FERC-regulated transmission, and nuclear power. Active on grid reliability and clean energy.",
    icon: "⚡",
  },
  sugar: {
    name: "Sugar",
    description: "The sugar program, sugar quota, and the US sugar lobby.",
    icon: "🍬",
  },
  corn: {
    name: "Corn / Ethanol",
    description: "Renewable Fuel Standard, E15, corn ethanol producers and their PACs.",
    icon: "🌽",
  },
  agriculture: {
    name: "Agriculture",
    description:
      "USDA-regulated agriculture, the Farm Bill, crop insurance, pesticide, and fertilizer lobby.",
    icon: "🌾",
  },
  housing: {
    name: "Housing",
    description:
      "HUD, FHA, mortgage lenders, GSEs, and the real estate / mortgage lobby.",
    icon: "🏠",
  },
  immigration: {
    name: "Immigration",
    description:
      "Immigration advocacy and enforcement contractors. H-1B, H-2, asylum, border, ICE.",
    icon: "🛂",
  },
  labor: {
    name: "Labor",
    description:
      "Labor unions, NLRB, gig-worker classification, OSHA, and minimum-wage policy.",
    icon: "🔨",
  },
  environment: {
    name: "Environment",
    description:
      "Environmental advocacy, NEPA, endangered species, hazardous waste, climate regulation.",
    icon: "🌳",
  },
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const def = SECTOR_DEFS[slug];
  if (!def) return { title: "Industry" };
  return {
    title: `${def.name} influence map`,
    description: def.description,
  };
}

export default async function IndustryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const def = SECTOR_DEFS[slug];
  if (!def) notFound();

  const supabase = createServiceClient();
  const network = await getIndustryNetwork(supabase, slug);
  const narrative = composeIndustryNarrative(network);
  const graphData = await getIndustryGraphData(supabase, network);

  if (network.member_count === 0) notFound();

  return (
    <div className="max-w-6xl mx-auto px-6 py-10">
      <div className="mb-3">
        <Link
          href="/sectors"
          className="text-[12px] text-[#64748B] hover:text-[#2563EB]"
        >
          ← Back to sectors
        </Link>
      </div>

      {/* Hero */}
      <header className="mb-10 pb-6 border-b border-[#D9DEE4]">
        <div className="flex items-start gap-4">
          <span className="text-[36px] leading-none">{def.icon}</span>
          <div className="flex-1">
            <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-[#10132A] mb-1">
              {def.name}
            </h1>
            <p className="text-[14px] text-[#64748B] max-w-3xl leading-relaxed">
              {def.description}
            </p>
          </div>
        </div>

        {/* Industry summary tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
          <SummaryTile
            label="Tracked PAC receipts"
            value={network.total_pac_receipts}
            tooltip={METRIC_DESCRIPTIONS.tracked_receipts}
            tone="received"
          />
          <SummaryTile
            label="Tracked PAC giving"
            value={network.total_pac_giving}
            tooltip={METRIC_DESCRIPTIONS.tracked_pac_giving}
            tone="given"
          />
          <SummaryTile
            label="Independent expenditures"
            value={network.total_independent_expenditures}
            tooltip={METRIC_DESCRIPTIONS.independent_expenditures}
            tone="ie"
          />
          <SummaryTile
            label="LDA lobbying spend"
            value={network.total_lobbying}
            tooltip={METRIC_DESCRIPTIONS.lobbying_client_spend}
            tone="warn"
          />
        </div>
      </header>

      {/* Money trail narrative */}
      <section className="mb-12">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          How money flowed in this sector
        </h2>
        <div className="space-y-3 max-w-3xl">
          <p className="text-[15px] text-[#10132A] leading-relaxed">
            <span className="text-[#7A1D1D] font-serif text-[18px] mr-2">I</span>
            {narrative.act1}
          </p>
          <p className="text-[15px] text-[#10132A] leading-relaxed">
            <span className="text-[#7A1D1D] font-serif text-[18px] mr-2">II</span>
            {narrative.act2}
          </p>
          <p className="text-[15px] text-[#10132A] leading-relaxed">
            <span className="text-[#7A1D1D] font-serif text-[18px] mr-2">III</span>
            {narrative.act3}
          </p>
        </div>
      </section>

      {/* Interactive network graph */}
      <IndustryGraph data={graphData} />

      {/* Four ranked cohort tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-12">
        <CohortTable
          heading="Top sector PACs (by tracked giving)"
          rows={network.pacs}
          tooltip={METRIC_DESCRIPTIONS.tracked_pac_giving}
        />
        <CohortTable
          heading="Top donors to sector PACs"
          rows={network.top_donors}
          tooltip={METRIC_DESCRIPTIONS.tracked_receipts}
        />
        <CohortTable
          heading="Top recipients of sector PAC spending"
          rows={network.top_recipients}
          tooltip={METRIC_DESCRIPTIONS.tracked_donations_to_candidate}
        />
        <OutcomeTable
          heading="Policy outcomes the sector touched"
          rows={network.top_outcomes}
        />
      </div>

      {/* Methodology footnote */}
      <section className="border-t border-[#D9DEE4] pt-6">
        <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
          Methodology
        </h2>
        <p className="text-[12px] text-[#64748B] leading-relaxed max-w-3xl">
          Industry-level totals are computed by summing donations and lobbying
          filings where the donor, recipient, or client is tagged with the
          <span className="font-mono"> {slug} </span>
          sector. Numbers reflect QPQ-tracked totals only and may understate
          the official FEC cycle totals where the inflow ingest is incomplete.
          Click any entity to see its full profile with the breakdown of
          tracked vs FEC cycle totals.
        </p>
      </section>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tooltip,
  tone,
}: {
  label: string;
  value: number;
  tooltip: string;
  tone: "received" | "given" | "ie" | "warn";
}) {
  const toneClass =
    tone === "received" ? "text-blue-700" :
    tone === "given" ? "text-green-700" :
    tone === "ie" ? "text-orange-700" :
    "text-[#7A1D1D]";
  return (
    <div className="border border-[#D9DEE4] rounded px-4 py-3 bg-white">
      <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-1">{label}</p>
      <p className={`text-[18px] font-mono ${toneClass}`} title={tooltip}>
        {formatUsd(value)}
      </p>
    </div>
  );
}

function CohortTable({
  heading,
  rows,
  tooltip,
}: {
  heading: string;
  rows: IndustryMember[];
  tooltip: string;
}) {
  return (
    <section>
      <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
        {heading}
      </h3>
      {rows.length === 0 ? (
        <p className="text-[12px] text-[#94A3B8] italic">No tracked entities yet.</p>
      ) : (
        <div className="border border-[#D9DEE4] rounded overflow-hidden">
          <table className="w-full text-[13px]">
            <thead className="bg-[#1A3656] text-left text-white/80">
              <tr>
                <th className="px-3 py-2 font-medium w-8">#</th>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium text-right" title={tooltip}>
                  Tracked $
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9DEE4]/50">
              {rows.map((r, i) => (
                <tr key={r.id} className="hover:bg-[#F5F7FA]">
                  <td className="px-3 py-2 text-[#94A3B8]">{i + 1}</td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/entity/${r.id}`}
                      className="text-[#2563EB] hover:text-[#1A3656] hover:underline"
                    >
                      {r.name}
                    </Link>
                    <span className="ml-2 text-[10px] text-[#94A3B8] uppercase">
                      {r.type}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {formatUsd(r.tracked_dollars, { compact: true })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function OutcomeTable({
  heading,
  rows,
}: {
  heading: string;
  rows: IndustryOutcome[];
}) {
  return (
    <section>
      <h3 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
        {heading}
      </h3>
      {rows.length === 0 ? (
        <p className="text-[12px] text-[#94A3B8] italic">No outcomes mapped yet.</p>
      ) : (
        <div className="border border-[#D9DEE4] rounded overflow-hidden">
          <table className="w-full text-[13px]">
            <thead className="bg-[#1A3656] text-left text-white/80">
              <tr>
                <th className="px-3 py-2 font-medium w-8">#</th>
                <th className="px-3 py-2 font-medium">Outcome</th>
                <th className="px-3 py-2 font-medium text-right">Positions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9DEE4]/50">
              {rows.map((o, i) => (
                <tr key={o.id} className="hover:bg-[#F5F7FA]">
                  <td className="px-3 py-2 text-[#94A3B8]">{i + 1}</td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/bill/${o.id}`}
                      className="text-purple-700 hover:underline"
                    >
                      {o.title.slice(0, 80)}
                    </Link>
                    <div className="text-[10px] text-[#94A3B8] mt-0.5">
                      {o.type} · {o.status}
                      {o.rule_action ? ` · ${o.rule_action}` : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {o.position_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
