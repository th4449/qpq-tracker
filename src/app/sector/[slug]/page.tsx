// src/app/sector/[slug]/page.tsx
// Individual sector dashboard — deep view into a single industry's
// influence network. All aggregation pushed to get_sector_dashboard() RPC.

import { TYPE_LABELS, statusLabel } from "@/lib/outcome-labels";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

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
  topDonors: { id: string; name: string; type: string; total: number }[];
  topRecipients: { id: string; name: string; type: string; total: number }[];
  totalFlow: number;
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

  if (error) {
    console.error("get_sector_dashboard RPC error:", error);
    return notFound();
  }

  const rpc = data as SectorDashboard;
  if (!rpc || rpc.entityCount === 0) return notFound();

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
          Overview of tracked entities, donation flows, and policy outcomes
          in the {displayName.toLowerCase()} sector. All figures represent
          QPQ-tracked activity only.
        </p>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Entities
          </p>
          <p className="text-[18px] text-[#1A3656]">{rpc.entityCount}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Total Tracked Flow
          </p>
          <p className="text-[18px] text-[#1A3656]">{fmtCurrency(Number(rpc.totalFlow))}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Relationships
          </p>
          <p className="text-[18px] text-[#1A3656]">{rpc.relationshipCount}</p>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">
            Policy Outcomes
          </p>
          <p className="text-[18px] text-[#1A3656]">{rpc.outcomes.length}</p>
        </div>
      </div>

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
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top Donors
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
                  <span className="text-[11px] text-[#64748B] w-24 text-right">
                    {fmtCurrency(Number(d.total))}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Top recipients */}
        <section>
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top Recipients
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
                  <span className="text-[11px] text-[#64748B] w-24 text-right">
                    {fmtCurrency(Number(r.total))}
                  </span>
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
        All dollar figures represent tracked QPQ donations only — not the
        full FEC cycle totals. See individual entity profiles for full
        methodology disclosures and source citations.
      </p>
    </main>
  );
}
