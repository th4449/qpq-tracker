// src/app/investigations/build/page.tsx
// "Build Your Own Investigation" — a public tool that lets users
// search for entities, select them, and instantly see all connections
// (donations, relationships, outcomes) between them. Uses the
// investigation data engine under the hood.

import type { Metadata } from "next";
import { InvestigationBuilder } from "./InvestigationBuilder";

export const metadata: Metadata = {
  title: "Build Your Own Investigation",
  description:
    "Select entities from our database and instantly see how they are connected through donations, relationships, and policy outcomes.",
};

export default function BuildInvestigationPage() {
  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          Build Your Own Investigation
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl leading-relaxed">
          Search for entities — politicians, PACs, companies, lobbyists —
          and see how they connect. Add entities to your investigation and
          we will show you every donation, relationship, and policy outcome
          that links them.
        </p>
      </div>

      <InvestigationBuilder />

      {/* Methodology disclaimer */}
      <div className="mt-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <p className="text-[11px] text-[#64748B] uppercase tracking-wider mb-2">
          Methodology
        </p>
        <div className="text-[10px] text-[#94A3B8] leading-relaxed space-y-2">
          <p>
            Results show connections found in the QPQ database. Dollar figures
            represent tracked donations only, not full FEC cycle totals.
            Relationships are based on public records and do not imply
            wrongdoing. Not all connections in our database may be shown —
            results are limited to the most significant connections by amount
            and recency.
          </p>
        </div>
      </div>
    </div>
  );
}
