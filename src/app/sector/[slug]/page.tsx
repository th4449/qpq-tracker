// src/app/sector/[slug]/page.tsx
// Individual sector dashboard — deep view into a single industry's
// influence network. All aggregation pushed to get_sector_dashboard() RPC.

import { TYPE_LABELS, statusLabel } from "@/lib/outcome-labels";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { getIeCycleLabel } from "@/lib/queries/ie-cycles";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

// No build-time renders: each page renders on first request, then is cached.
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
}

// Entity type badge colors
const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
};

function fmtCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

type SectorDashboard = {
  entityCount: number;
  typeCounts: Record<string, number>;
  // total = countable direct giving (293) — or, pre-293, every donation row
  // including oppose IEs, which is why amounts are hidden in that case.
  topDonors: { id: string; name: string; type: string; total: number; ie_support?: number; ie_oppose?: number; intra_sector?: number }[];
  topRecipients: { id: string; name: string; type: string; total: number; intra_sector?: number }[];
  totalFlow: number;
  // Present from migration 293 onwards.
  definition?: string;
  totalDirectReceived?: number;
  totalDirectGiven?: number;
  totalIeSupport?: number;
  totalIeOppose?: number;
  totalIntraSector?: number;
  totalCandidateCommitteeReceiptsExcluded?: number;
  relationshipCount: number;
  outcomes: {
    id: string;
    title: string;
    type: string | null;
    status: string | null;
    date: string | null;
    officialUrl: string | null;
  }[];
  entities: { id: string; name: string; type: string }[];
};

export default async function SectorDashboardPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = createServiceClient();

  const { data, error } = await supabase.rpc("get_sector_dashboard", {
    p_sector: slug,
  });

  // A failed read throws; only a sector with no entities is a 404. Turning
  // the error into notFound() let ISR cache a 404 for an hour after an
  // outage. A thrown error renders uncached, and ISR keeps serving the last
  // good page.
  if (error) throw new Error(`get_sector_dashboard failed: ${error.message}`);

  const rpc = data as SectorDashboard;
  if (!rpc || rpc.entityCount === 0) return notFound();

  // Until migration 293 is applied, get_sector_dashboard() is the
  // migration-075 version: its totals count oppose independent expenditures
  // as giving and receipts, count transfers between sector members on both
  // sides, and apply none of the standard exclusions. Those numbers are not
  // rendered; the names still are.
  const v293 = rpc.definition === "v293_direct_only_external_donors";
  const ieCycleLabel =
    v293 && (Number(rpc.totalIeSupport ?? 0) > 0 || Number(rpc.totalIeOppose ?? 0) > 0)
      ? await getIeCycleLabel(supabase, { sector: slug })
      : null;

  const displayName = slug
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  return (
    <main className="max-w-6xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <Link
          href="/sectors"
          className="text-[11px] text-[#2563EB] hover:underline mb-2 inline-block"
        >
          ← All Sectors
        </Link>
        <h1 className="text-[14px] font-normal text-[#1A3656] mb-2">
          {displayName} Sector Dashboard
        </h1>
        <p className="text-[11px] text-[#64748B] max-w-2xl leading-relaxed">
          Tracked entities, donation flows, and policy outcomes in the{" "}
          {displayName.toLowerCase()} sector. All figures cover QPQ-tracked
          activity only.
        </p>
      </div>

      {/* Summary stats — every money tile names what it measures and each
          kind (direct receipts, direct giving, IE support, IE oppose) is
          its own number. */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-4">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Entities
          </p>
          <p className="text-[18px] text-[#1A3656]">{rpc.entityCount}</p>
        </div>
        {v293 ? (
          <>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                Tracked direct receipts
              </p>
              <p className="text-[18px] text-blue-700" title="Countable direct contributions to the sector's organizations and PACs from donors not tagged with the sector. Same definition as the figure on /sectors. Excludes transfers between sector members, independent expenditures, and the receipts of candidate, party and leadership committees carrying a sector tag.">
                {fmtCurrency(Number(rpc.totalDirectReceived ?? 0))}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                Tracked direct giving
              </p>
              <p className="text-[18px] text-green-700" title="Countable direct contributions FROM sector entities to recipients outside the sector. Independent expenditures and transfers to other sector members are not included.">
                {fmtCurrency(Number(rpc.totalDirectGiven ?? 0))}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                IE supporting candidates
              </p>
              <p className="text-[18px] text-orange-700" title="Independent expenditures spent FOR candidates by sector entities. Outside spending paid to vendors, not money given to a candidate.">
                {fmtCurrency(Number(rpc.totalIeSupport ?? 0))}
              </p>
              {ieCycleLabel && <p className="text-[10px] text-[#94A3B8] mt-0.5">{ieCycleLabel}</p>}
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
                IE opposing candidates
              </p>
              <p className="text-[18px] text-red-800" title="Independent expenditures spent AGAINST candidates by sector entities. Money spent to defeat candidates; never counted as giving or receipts.">
                {fmtCurrency(Number(rpc.totalIeOppose ?? 0))}
              </p>
              {ieCycleLabel && <p className="text-[10px] text-[#94A3B8] mt-0.5">{ieCycleLabel}</p>}
            </div>
          </>
        ) : (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 col-span-2 lg:col-span-4">
            <p className="text-[10px] text-amber-900 uppercase tracking-wider">
              Tracked flow
            </p>
            <p className="text-[12px] text-amber-900 leading-snug">
              Not shown yet. The current calculation counts money spent against
              candidates as giving and transfers between sector members twice,
              so its total is not shown.
            </p>
          </div>
        )}
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Relationships
          </p>
          <p className="text-[18px] text-[#1A3656]">{rpc.relationshipCount}</p>
        </div>
      </div>
      <p className="text-[11px] text-[#64748B] mb-8 max-w-3xl leading-relaxed">
        Policy outcomes tracked: {rpc.outcomes.length}.{" "}
        {v293 && (
          <>
            Tracked direct receipts here equal the figure for this sector on{" "}
            <Link href="/sectors" className="text-[#2563EB] hover:underline">/sectors</Link>
            {" "}(same definition, same exclusions).{" "}
            {Number(rpc.totalIntraSector ?? 0) > 0 && (
              <>
                {fmtCurrency(Number(rpc.totalIntraSector))} of transfers between
                sector members is set aside from both receipts and giving.{" "}
              </>
            )}
            {Number(rpc.totalCandidateCommitteeReceiptsExcluded ?? 0) > 0 && (
              <>
                {fmtCurrency(Number(rpc.totalCandidateCommitteeReceiptsExcluded))} received
                by candidate, party or leadership committees that carry this
                sector tag is excluded. Those committees are not sector
                organizations.{" "}
              </>
            )}
            The entity list below still includes every tagged entity. That
            is why its count can exceed the set the money figures cover.
          </>
        )}
      </p>

      {/* Entity breakdown by type */}
      <section className="mb-8">
        <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Entity Breakdown
        </h2>
        <div className="flex flex-wrap gap-2 mb-4">
          {Object.entries(rpc.typeCounts)
            .sort((a, b) => Number(b[1]) - Number(a[1]))
            .map(([type, count]) => (
              <span
                key={type}
                className={`inline-block px-3 py-1 rounded-full text-[11px] ${
                  TYPE_COLORS[type] || "bg-gray-100 text-gray-800"
                }`}
              >
                {type.replace("_", " ")} ({count})
              </span>
            ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        {/* Top donors */}
        <section>
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3" title="Sector entities ranked by countable direct giving to recipients outside the sector.">
            Top Donors (by tracked direct giving)
          </h2>
          <div className="rounded-lg border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
            {rpc.topDonors.length === 0 ? (
              <p className="p-4 text-[11px] text-[#94A3B8]">No tracked donations</p>
            ) : (
              rpc.topDonors.map((d, i) => (
                <div key={d.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="text-[10px] text-[#94A3B8] w-5 text-right">
                    {i + 1}.
                  </span>
                  <Link
                    href={`/entity/${d.id}`}
                    prefetch={false}
                    className="text-[11px] text-[#2563EB] hover:underline flex-1"
                  >
                    {d.name}
                  </Link>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] ${
                      TYPE_COLORS[d.type] || "bg-gray-100 text-gray-800"
                    }`}
                  >
                    {d.type.replace("_", " ")}
                  </span>
                  {v293 ? (
                    <span className="text-[11px] text-[#64748B] w-40 text-right" title="Countable direct contributions from this entity to recipients outside the sector. IE support / IE oppose shown separately where present.">
                      {fmtCurrency(Number(d.total))} direct
                      {Number(d.ie_support ?? 0) > 0 && (
                        <span className="block text-[10px] text-orange-700">{fmtCurrency(Number(d.ie_support))} IE support</span>
                      )}
                      {Number(d.ie_oppose ?? 0) > 0 && (
                        <span className="block text-[10px] text-red-800">{fmtCurrency(Number(d.ie_oppose))} IE oppose</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#94A3B8] w-24 text-right italic">amount not shown</span>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Top recipients */}
        <section>
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3" title="Sector organizations and PACs ranked by countable direct receipts from donors outside the sector. Candidate, party and leadership committees carrying the sector tag are not listed.">
            Top Recipients (by tracked direct receipts)
          </h2>
          <div className="rounded-lg border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
            {rpc.topRecipients.length === 0 ? (
              <p className="p-4 text-[11px] text-[#94A3B8]">No tracked donations</p>
            ) : (
              rpc.topRecipients.map((r, i) => (
                <div key={r.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="text-[10px] text-[#94A3B8] w-5 text-right">
                    {i + 1}.
                  </span>
                  <Link
                    href={`/entity/${r.id}`}
                    prefetch={false}
                    className="text-[11px] text-[#2563EB] hover:underline flex-1"
                  >
                    {r.name}
                  </Link>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] ${
                      TYPE_COLORS[r.type] || "bg-gray-100 text-gray-800"
                    }`}
                  >
                    {r.type.replace("_", " ")}
                  </span>
                  {v293 ? (
                    <span className="text-[11px] text-[#64748B] w-40 text-right" title="Countable direct contributions to this entity from donors not tagged with the sector. Transfers from other sector members shown separately where present.">
                      {fmtCurrency(Number(r.total))} direct receipts
                      {Number(r.intra_sector ?? 0) > 0 && (
                        <span className="block text-[10px] text-[#94A3B8]">+ {fmtCurrency(Number(r.intra_sector))} from sector members</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#94A3B8] w-24 text-right italic">amount not shown</span>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Policy outcomes */}
      {rpc.outcomes.length > 0 && (
        <section className="mb-8">
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Related Policy Outcomes
          </h2>
          <div className="rounded-lg border border-[#E2E8F0] bg-white divide-y divide-[#F1F5F9]">
            {rpc.outcomes.slice(0, 20).map((o) => (
              <div key={o.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <p className="text-[12px] text-[#1A3656]">{o.title}</p>
                    <div className="flex items-center gap-2 mt-1">
                      {o.type && (
                        <span className="text-[10px] text-[#94A3B8] capitalize">
                          {TYPE_LABELS[o.type] ?? o.type.replace(/_/g, " ")}
                        </span>
                      )}
                      {o.status && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] ${
                            o.status === "enacted" || o.status === "passed"
                              ? "bg-green-50 text-green-700"
                              : o.status === "failed" || o.status === "dismissed"
                              ? "bg-red-50 text-red-700"
                              : "bg-gray-50 text-gray-700"
                          }`}
                        >
                          {statusLabel(o.status, o.type)}
                        </span>
                      )}
                      {o.date && (
                        <span className="text-[10px] text-[#94A3B8]">
                          {new Date(o.date).toLocaleDateString("en-US", {
                            month: "short",
                            year: "numeric",
                            timeZone: "UTC",
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                  {o.officialUrl && (
                    <a
                      href={o.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-[#2563EB] hover:underline whitespace-nowrap"
                    >
                      Source →
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* All entities in sector */}
      <section className="mb-8">
        <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          All Entities ({rpc.entityCount})
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {rpc.entities.map((e) => (
            <Link
              key={e.id}
              href={`/entity/${e.id}`}
              prefetch={false}
              className="flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-white p-3 hover:border-[#2563EB] hover:shadow-sm transition-all"
            >
              <span
                className={`w-2 h-2 rounded-full flex-shrink-0 ${
                  TYPE_COLORS[e.type]?.split(" ")[0] || "bg-gray-300"
                }`}
              />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] text-[#1A3656] truncate">{e.name}</p>
                <p className="text-[10px] text-[#94A3B8] capitalize">
                  {e.type.replace("_", " ")}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <p className="text-[10px] text-[#94A3B8] mt-6">
        All dollar figures are QPQ Tracker donation rows that
        pass the standard exclusions (no conduit memos, self-transfers,
        unverified name matches, quarantined or superseded rows). They are not full
        FEC cycle totals. Direct contributions, independent expenditures
        supporting and independent expenditures opposing are separate
        figures and are never added together. See individual entity profiles
        for methodology disclosures and source citations.
      </p>
    </main>
  );
}
