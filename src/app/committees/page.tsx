// src/app/committees/page.tsx
// Committee influence scores — ranks congressional committees by how
// much tracked donation money flows to their members, how many
// industries target them, and how broad the donor base is.
//
// The influence score is a composite rank (not a dollar figure) to
// avoid presenting partial donation totals as if they were complete.

import Link from "next/link";
import { getCommitteeInfluenceScores } from "@/lib/queries/committees";

function fmtCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function fmtNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

// Normalize sector slug for display
function sectorLabel(slug: string): string {
  return slug
    .replace(/_/g, " ")
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export default async function CommitteesPage() {
  const committees = await getCommitteeInfluenceScores();

  // Filter to committees that have at least some donation data
  const ranked = committees.filter((c) => c.totalDonationsToMembers > 0);

  // Summary stats
  const totalTracked = ranked.reduce(
    (sum, c) => sum + c.totalDonationsToMembers,
    0
  );
  const totalMembers = new Set(
    ranked.flatMap((c) => c.topMembers.map((m) => m.id))
  ).size;

  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[14px] font-normal text-[#1A3656] mb-2">
          Committee Influence Scores
        </h1>
        <p className="text-[11px] text-[#64748B] max-w-3xl leading-relaxed">
          Ranks congressional committees by a composite influence score
          that weighs tracked donations flowing to committee members,
          breadth of the donor base, and the number of industries
          targeting the committee. Scores are relative ranks — not
          dollar figures — because our donation data covers only
          QPQ-tracked contributions, not full FEC cycle totals. See
          individual entity profiles for methodology disclosures and
          source citations.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Committees Ranked
          </p>
          <p className="text-[18px] text-[#1A3656]">{ranked.length}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Members With Donations
          </p>
          <p className="text-[18px] text-[#1A3656]">{fmtNumber(totalMembers)}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Total Tracked Flow
          </p>
          <p className="text-[18px] text-[#1A3656]">
            {fmtCurrency(totalTracked)}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Score Formula
          </p>
          <p className="text-[11px] text-[#64748B] mt-1">
            50% log(donations) + 25% log(count) + 15% sector diversity + 10% size
          </p>
        </div>
      </div>

      {/* Rankings table */}
      <section>
        <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Rankings
        </h2>
        <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
          {/* Table header */}
          <div className="grid grid-cols-12 gap-2 px-4 py-2 bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] text-[#94A3B8] uppercase tracking-wider">
            <div className="col-span-1">#</div>
            <div className="col-span-3">Committee</div>
            <div className="col-span-1 text-right">Score</div>
            <div className="col-span-1 text-right">Members</div>
            <div className="col-span-2 text-right">
              Tracked Donations
            </div>
            <div className="col-span-2 text-right">Avg / Member</div>
            <div className="col-span-2">Top Sectors</div>
          </div>

          {/* Rows */}
          {ranked.map((c, i) => (
            <div
              key={c.id}
              className="grid grid-cols-12 gap-2 px-4 py-3 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] transition-colors"
            >
              {/* Rank */}
              <div className="col-span-1 text-[11px] text-[#94A3B8]">
                {i + 1}.
              </div>

              {/* Committee name + top members */}
              <div className="col-span-3">
                <Link
                  href={`/entity/${c.id}`}
                  className="text-[12px] text-[#2563EB] hover:underline"
                >
                  {c.name}
                </Link>
                {c.topMembers.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.topMembers.slice(0, 3).map((m) => (
                      <Link
                        key={m.id}
                        href={`/entity/${m.id}`}
                        className="text-[9px] text-[#64748B] hover:text-[#2563EB] bg-[#F1F5F9] rounded px-1.5 py-0.5"
                      >
                        {m.name.split(" ").slice(-1)[0]} {fmtCurrency(m.total)}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Score */}
              <div className="col-span-1 text-right">
                <span className="text-[12px] text-[#1A3656]">
                  {c.influenceScore.toFixed(0)}
                </span>
              </div>

              {/* Members */}
              <div className="col-span-1 text-right text-[11px] text-[#64748B]">
                {c.memberCount}
                {c.membersWithDonations < c.memberCount && (
                  <span className="text-[9px] text-[#94A3B8] block">
                    ({c.membersWithDonations} w/ data)
                  </span>
                )}
              </div>

              {/* Total donations */}
              <div className="col-span-2 text-right text-[11px] text-[#64748B]">
                {fmtCurrency(c.totalDonationsToMembers)}
                <span className="text-[9px] text-[#94A3B8] block">
                  {fmtNumber(c.donationCount)} records
                </span>
              </div>

              {/* Avg per member */}
              <div className="col-span-2 text-right text-[11px] text-[#64748B]">
                {fmtCurrency(c.avgPerMember)}
              </div>

              {/* Top sectors */}
              <div className="col-span-2">
                <div className="flex flex-wrap gap-1">
                  {c.topDonorSectors.slice(0, 3).map((s) => (
                    <Link
                      key={s}
                      href={`/sector/${s}`}
                      className="text-[9px] bg-[#EFF6FF] text-[#2563EB] rounded px-1.5 py-0.5 hover:bg-[#DBEAFE]"
                    >
                      {sectorLabel(s)}
                    </Link>
                  ))}
                  {c.topDonorSectors.length === 0 && (
                    <span className="text-[9px] text-[#94A3B8]">—</span>
                  )}
                </div>
              </div>
            </div>
          ))}

          {ranked.length === 0 && (
            <div className="px-4 py-8 text-center text-[11px] text-[#94A3B8]">
              No committee data available yet.
            </div>
          )}
        </div>
      </section>

      <p className="text-[10px] text-[#94A3B8] mt-6">
        All dollar figures represent tracked QPQ donations only — not full
        FEC cycle totals. Influence scores are relative composite ranks,
        not absolute measures of influence. See individual entity profiles
        for full methodology disclosures and source citations.
      </p>
    </main>
  );
}
