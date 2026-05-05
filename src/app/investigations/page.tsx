// src/app/investigations/page.tsx
// Index page listing all curated investigation paths.
// Each card links to a step-by-step guided investigation.

import type { Metadata } from "next";
import Link from "next/link";
import { getAllInvestigations } from "@/lib/investigations";

export const metadata: Metadata = {
  title: "Investigations",
  description:
    "Curated investigation paths that trace the flow of money from donors through PACs and lobbyists to policy outcomes. Follow the story step by step.",
};

const SECTOR_LABELS: Record<string, string> = {
  crypto: "Crypto",
  israel_lobby: "Israel Lobby",
  pharma: "Pharma",
  defense: "Defense",
};

export default function InvestigationsPage() {
  const investigations = getAllInvestigations();

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          Investigations
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl leading-relaxed">
          Curated investigations that trace the flow of money from donors
          through PACs and lobbyists to policy outcomes. Each investigation
          walks you through a corruption pattern step by step, connecting the
          dots between entities in our database.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {investigations.map((inv) => (
          <Link
            key={inv.slug}
            href={`/investigations/${inv.slug}`}
            className="group block bg-white border border-[#D9DEE4] rounded-lg overflow-hidden hover:shadow-md transition-shadow"
          >
            <div
              className="h-1.5"
              style={{ backgroundColor: inv.accentColor }}
            />
            <div className="p-5">
              <div className="flex items-center gap-2 mb-2">
                <span
                  className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium"
                  style={{
                    backgroundColor: `${inv.accentColor}18`,
                    color: inv.accentColor,
                  }}
                >
                  {SECTOR_LABELS[inv.sector] || inv.sector}
                </span>
                <span className="text-[10px] text-[#94A3B8]">
                  {inv.stops.length} stops
                </span>
              </div>
              <h2 className="text-[16px] font-normal text-[#10132A] mb-1 group-hover:text-[#2563EB] transition-colors">
                {inv.title}
              </h2>
              <p className="text-[12px] text-[#64748B] mb-0.5">
                {inv.subtitle}
              </p>
              <p className="text-[12px] text-[#94A3B8] mt-3 leading-relaxed line-clamp-3">
                {inv.description}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
