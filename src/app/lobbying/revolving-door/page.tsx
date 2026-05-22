// src/app/lobbying/revolving-door/page.tsx
// Revolving Door Explorer — shows former government officials who are
// now registered lobbyists. Data from LobbyView covered position fields.

import type { Metadata } from "next";
import Link from "next/link";
import { getRevolvingDoor } from "@/lib/queries/lobbying";
import { RevolvingDoorClient } from "./RevolvingDoorClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Revolving Door Explorer",
  description:
    "Former government officials now working as federal lobbyists. Track who left government and which industries they now serve.",
};

export default async function RevolvingDoorPage() {
  const revolvingDoor = await getRevolvingDoor(100);

  return (
    <div className="max-w-5xl mx-auto">
      {/* Breadcrumb */}
      <div className="mb-4">
        <Link
          href="/lobbying"
          className="text-[12px] text-[#94A3B8] hover:text-[#64748B] transition-colors"
        >
          Lobbying
        </Link>
        <span className="text-[12px] text-[#CBD5E1] mx-2">/</span>
        <span className="text-[12px] text-[#64748B]">Revolving Door</span>
      </div>

      {/* Header */}
      <div className="mb-6">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          Revolving Door Explorer
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl leading-relaxed">
          Former government officials who are now registered federal lobbyists.
          These individuals held covered positions in government before moving
          to the private sector to lobby on behalf of paying clients.
        </p>
      </div>

      {/* Stats */}
      <div className="flex items-center gap-4 mb-6">
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Former Officials
          </p>
          <p className="text-[18px] text-[#10132A]">
            {revolvingDoor.length}
          </p>
        </div>
      </div>

      {/* Client component with search/filter */}
      <RevolvingDoorClient data={revolvingDoor} />

      {/* Methodology */}
      <div className="mt-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <p className="text-[11px] text-[#64748B] uppercase tracking-wider mb-2">
          Methodology
        </p>
        <div className="text-[10px] text-[#94A3B8] leading-relaxed space-y-2">
          <p>
            Revolving door data is derived from the{" "}
            <a
              href="https://www.lobbyview.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
            >
              LobbyView
            </a>{" "}
            dataset (MIT/NSF, CC-BY-4.0). A lobbyist is flagged as
            a former government official when their lobbying disclosure
            indicates a covered position in government. Covered positions
            include senior executive service, political appointees, and
            congressional staff above a salary threshold. This data does not
            capture all government-to-lobbying transitions — only those
            disclosed in LDA filings.
          </p>
        </div>
      </div>
    </div>
  );
}
