// src/app/lobbying/revolving-door/page.tsx
// Revolving Door Explorer — former government officials who are now
// registered lobbyists, from the covered-position field each lobbyist must
// disclose on Senate LDA filings.

import type { Metadata } from "next";
import Link from "next/link";
import { getRevolvingDoor, getRevolvingDoorStats } from "@/lib/queries/lobbying";
import { RevolvingDoorClient } from "./RevolvingDoorClient";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Revolving Door Explorer",
  description:
    "Former government officials now working as federal lobbyists. Track who left government and which industries they now serve.",
};

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export default async function RevolvingDoorPage() {
  const [revolvingDoor, stats] = await Promise.all([getRevolvingDoor(150), getRevolvingDoorStats()]);
  const sweep = stats?.sweep ?? [];

  // Coverage comes from the years the LDA sweep has read (2023 on). The
  // stats' first_year is the oldest filing on record, and a few stray
  // filings from 2001-2018 made the card read "2001–2026" while all but
  // three of the 147,405 filings are from swept years.
  const sweptYears = sweep.map((s) => s.year);
  const coverFirst = sweptYears.length ? Math.min(...sweptYears) : stats?.first_year ?? null;
  const coverLast = sweptYears.length ? Math.max(...sweptYears) : stats?.last_year ?? null;
  const hasOlderStrays =
    sweptYears.length > 0 && stats?.first_year != null && coverFirst != null && stats.first_year < coverFirst;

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
          Every registered lobbyist must disclose covered government positions
          held in the prior 20 years. The disclosure goes on their Lobbying
          Disclosure Act registration or the first quarterly report that names
          them. This page reads that field directly from the Senate&rsquo;s
          filings.
        </p>
      </div>

      {/* Stats */}
      <div className="flex flex-wrap items-center gap-4 mb-6">
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">Former officials on record</p>
          <p className="text-[18px] text-[#10132A]">{(stats?.former_officials ?? 0).toLocaleString()}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">Filings naming them</p>
          <p className="text-[18px] text-[#10132A]">{(stats?.filings ?? 0).toLocaleString()}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">Lobbying firms</p>
          <p className="text-[18px] text-[#10132A]">{(stats?.registrants ?? 0).toLocaleString()}</p>
        </div>
        {coverFirst && coverLast && (
          <div className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-3">
            <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">Filing years covered</p>
            <p className="text-[18px] text-[#10132A]">
              {coverFirst === coverLast ? coverFirst : `${coverFirst}–${coverLast}`}
            </p>
            {hasOlderStrays && (
              <p className="text-[10px] text-[#94A3B8]">Plus a few older filings</p>
            )}
          </div>
        )}
      </div>

      {/* Client component with search/filter */}
      <RevolvingDoorClient data={revolvingDoor} total={stats?.former_officials ?? revolvingDoor.length} />

      {/* Methodology */}
      <div className="mt-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <p className="text-[11px] text-[#64748B] uppercase tracking-wider mb-2">Methodology</p>
        <div className="text-[10px] text-[#94A3B8] leading-relaxed space-y-2">
          <p>
            Source: Senate Office of Public Records, Lobbying Disclosure Act filings
            (
            <a
              href="https://lda.senate.gov/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:underline"
            >
              lda.senate.gov
            </a>
            ). A lobbyist appears here when a filing lists a covered government
            position for them (2 U.S.C. 1603(b)(6)). The position text is quoted
            as filed. The branch label is derived from that text and is a rough
            grouping, not a disclosed field. Filings count each quarterly report
            naming the lobbyist. The list shows the {revolvingDoor.length} former
            officials named on the most filings, out of{" "}
            {(stats?.former_officials ?? revolvingDoor.length).toLocaleString()} on
            record. Search covers only those {revolvingDoor.length}. A
            person&rsquo;s own filings link to the Senate record.
          </p>
          {sweep.length > 0 && (
            <p>
              Coverage of the filing archive:{" "}
              {sweep
                .map((s) =>
                  s.completed_at
                    ? `${s.year} complete (${formatDate(s.completed_at)})`
                    : s.total_pages
                      ? `${s.year} ${Math.min(100, Math.round(((s.next_page - 1) / s.total_pages) * 100))}% swept`
                      : `${s.year} starting`,
                )
                .join(" · ")}
              . Years not listed have not been swept yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
