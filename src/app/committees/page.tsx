// src/app/committees/page.tsx
// Committee influence scores — ranks congressional committees by how
// much tracked direct contribution money their current members have
// received, how many industries' donors reach them, and how broad the
// donor base is.
//
// The influence score is a composite rank (not a dollar figure) to
// avoid presenting partial donation totals as if they were complete.
// Aggregation happens in SQL (get_committee_influence_data, migration 293);
// see src/lib/queries/committees.ts for what each figure measures.

import Link from "next/link";
import { getCommitteeInfluenceData } from "@/lib/queries/committees";

// Re-render hourly so the page picks up get_committee_influence_data once
// migration 293 is applied, instead of keeping the build-time "unavailable"
// render until the next deploy.
export const revalidate = 3600;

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

function chamberLabel(chamber: string | null): string {
  if (chamber === "house") return "House";
  if (chamber === "senate") return "Senate";
  return "Joint";
}

export default async function CommitteesPage() {
  const data = await getCommitteeInfluenceData();

  // Filter to committees that have at least some direct-receipt data
  const ranked = data.rows.filter((c) => c.totalDonationsToMembers > 0);

  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-[14px] font-normal text-[#1A3656] mb-2">
          Committee Influence Scores
        </h1>
        <p className="text-[11px] text-[#64748B] max-w-3xl leading-relaxed">
          Ranks congressional committees by a composite influence score
          that weighs tracked direct contributions received by current
          committee members, breadth of the donor base, and the number of
          industries whose donors reach the committee. Scores are relative
          ranks — not dollar figures — because the donation data covers
          only PurchasingPolicy-tracked contributions, not full FEC cycle
          totals.
        </p>
        <p className="text-[11px] text-[#7A1D1D] max-w-3xl leading-relaxed mt-2">
          Caveat: every dollar figure is a current member&apos;s tracked
          receipts across all cycles, not receipts while serving on the
          committee. The membership records carry no dates
          {data.available && <> ({data.summary.membershipsWithDates} of {fmtNumber(data.summary.membershipRows)} rows)</>}, and there is no
          non-member baseline, so a high figure says the committee&apos;s
          members raise a lot, not that the committee seat attracted it.
          Independent expenditures for or against members are shown
          separately and are never counted as receipts.
        </p>
      </div>

      {!data.available ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-[12px] text-amber-900 mb-8">
          Committee figures are unavailable: {data.unavailableReason}. The
          previous in-page calculation read at most 1,000 membership and
          donation rows and is no longer shown.
        </div>
      ) : (
        <>
          {/* Summary stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                Committees Ranked
              </p>
              <p className="text-[18px] text-[#1A3656]">{ranked.length}</p>
              <p className="text-[10px] text-[#94A3B8] mt-1">
                {fmtNumber(data.summary.membershipRows)} membership records
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                Members With Tracked Receipts
              </p>
              <p className="text-[18px] text-[#1A3656]">
                {fmtNumber(data.summary.membersWithDonations)}
                <span className="text-[11px] text-[#94A3B8]"> of {fmtNumber(data.summary.distinctMembers)}</span>
              </p>
              <p className="text-[10px] text-[#94A3B8] mt-1">each member counted once</p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                Tracked Direct Receipts of Members
              </p>
              <p className="text-[18px] text-[#1A3656]" title="Countable direct contributions to current committee members across all cycles, each member counted once however many committees they sit on. Excludes independent expenditures, conduit memos, self-transfers and unverified name matches.">
                {fmtCurrency(data.summary.directTotal)}
              </p>
              <p className="text-[10px] text-[#94A3B8] mt-1">all cycles, distinct members</p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                Score Formula
              </p>
              <p className="text-[11px] text-[#64748B] mt-1">
                50% log(direct receipts) + 25% log(count) + 15% sector diversity + 10% size
              </p>
            </div>
          </div>

          {data.summary.membersDropped > 0 && (
            <p className="text-[11px] text-[#64748B] mb-6 max-w-3xl leading-relaxed">
              Data note: {fmtNumber(data.summary.membersDropped)} membership
              records put a member in a committee of the other chamber (for
              example, senators listed on the House Appropriations Committee,
              system code hsap00). Those records are set aside here: each
              committee counts only members whose own chamber, taken from
              their voting record, matches the committee&apos;s chamber from
              its congress.gov system code (hs = House, ss = Senate). The
              underlying rows still need repair.
            </p>
          )}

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
                <div className="col-span-2 text-right" title="Countable direct contributions to the committee's members, all cycles, each member once.">
                  Members&apos; Tracked Direct Receipts
                </div>
                <div className="col-span-1 text-right" title="Independent expenditures spent FOR the committee's members. Outside spending, not receipts.">
                  IE For Members
                </div>
                <div className="col-span-1 text-right" title="Members' tracked direct receipts divided by the number of members in the committee's chamber, including members with no tracked receipts.">
                  Per Member
                </div>
                <div className="col-span-2">Top Donor Sectors</div>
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
                    <span className="ml-2 text-[9px] text-[#94A3B8] uppercase">
                      {chamberLabel(c.chamber)}
                      {c.systemCode ? ` · ${c.systemCode}` : ""}
                    </span>
                    {c.topMembers.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.topMembers.slice(0, 3).map((m) => (
                          <Link
                            key={m.id}
                            href={`/entity/${m.id}`}
                            className="text-[9px] text-[#64748B] hover:text-[#2563EB] bg-[#F1F5F9] rounded px-1.5 py-0.5"
                            title={`${m.name}: ${fmtCurrency(m.total)} tracked direct receipts, all cycles`}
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
                    {c.membersDropped > 0 && (
                      <span className="text-[9px] text-[#B45309] block" title="Membership records whose member sits in the other chamber; set aside.">
                        {c.membersDropped} other-chamber
                      </span>
                    )}
                  </div>

                  {/* Direct receipts */}
                  <div className="col-span-2 text-right text-[11px] text-[#64748B]">
                    {fmtCurrency(c.totalDonationsToMembers)}
                    <span className="text-[9px] text-[#94A3B8] block">
                      {fmtNumber(c.donationCount)} records
                    </span>
                  </div>

                  {/* IE for members */}
                  <div className="col-span-1 text-right text-[11px] text-orange-700">
                    {c.ieSupport > 0 ? fmtCurrency(c.ieSupport) : "—"}
                    {c.ieOppose > 0 && (
                      <span className="text-[9px] text-red-800 block" title="Independent expenditures spent AGAINST the committee's members.">
                        {fmtCurrency(c.ieOppose)} against
                      </span>
                    )}
                  </div>

                  {/* Per member */}
                  <div className="col-span-1 text-right text-[11px] text-[#64748B]">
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
        </>
      )}

      <p className="text-[10px] text-[#94A3B8] mt-6">
        All dollar figures are tracked direct contributions that pass the
        standard exclusions (no conduit memos, self-transfers, unverified
        name matches, quarantined or superseded rows) — not full FEC cycle
        totals — summed over each member&apos;s whole tracked history, not
        their committee tenure. Independent expenditures are reported
        separately. Influence scores are relative composite ranks, not
        absolute measures of influence. See individual entity profiles for
        methodology disclosures and source citations.
      </p>
    </main>
  );
}
