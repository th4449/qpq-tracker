// src/app/leaderboard/page.tsx
// Leaderboard with ranked tables for top donors, top recipients, top PAC
// spenders, most connected entities, bills with most connections, most
// voted-on bills, and FARA registrants by country.
// Editorial transparency aesthetic — clean tables, data-forward.
//
// All heavy aggregation is pushed to database RPC functions so the page
// loads in < 1 second regardless of table size.

import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";

import type { Metadata } from "next";

// Force dynamic rendering so every request gets fresh data.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Leaderboard",
  description: "Rankings of top political donors, recipients, PAC spenders, and most connected entities.",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-50 text-blue-700",
  organization: "bg-green-50 text-green-700",
  pac: "bg-orange-50 text-orange-700",
  government_body: "bg-red-50 text-red-700",
  legislative_body: "bg-purple-50 text-purple-700",
  think_tank: "bg-teal-50 text-teal-700",
};

const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Org",
  pac: "PAC",
  government_body: "Agency",
  legislative_body: "Legislature",
  think_tank: "Think Tank",
};

export default async function LeaderboardPage() {
  const supabase = createServiceClient();

  // All aggregation happens in database RPC functions — no fetchAll needed.
  const [
    donorsRes,
    recipientsRes,
    pacSpendersRes,
    connectedRes,
    votedBillsRes,
    connectedBillsRes,
    faraRes,
  ] = await Promise.all([
    supabase.rpc("get_top_donors", { n: 15 }),
    supabase.rpc("get_top_recipients", { n: 15 }),
    supabase.rpc("get_top_pac_spenders", { n: 10 }),
    supabase.rpc("get_top_connected", { n: 15 }),
    supabase.rpc("get_top_voted_bills", { n: 10 }),
    supabase.rpc("get_top_connected_bills", { n: 10 }),
    supabase.rpc("get_fara_by_country", { n: 20 }),
  ]);

  // Log any RPC errors so they show up in Vercel function logs
  if (donorsRes.error) console.error("get_top_donors error:", donorsRes.error);
  if (recipientsRes.error) console.error("get_top_recipients error:", recipientsRes.error);
  if (pacSpendersRes.error) console.error("get_top_pac_spenders error:", pacSpendersRes.error);
  if (connectedRes.error) console.error("get_top_connected error:", connectedRes.error);
  if (votedBillsRes.error) console.error("get_top_voted_bills error:", votedBillsRes.error);
  if (connectedBillsRes.error) console.error("get_top_connected_bills error:", connectedBillsRes.error);
  if (faraRes.error) console.error("get_fara_by_country error:", faraRes.error);

  const topDonors = donorsRes.data;
  const topRecipients = recipientsRes.data;
  const topPacSpenders = pacSpendersRes.data;
  const topConnected = connectedRes.data;
  const topVotedBills = votedBillsRes.data;
  const topConnectedBills = connectedBillsRes.data;
  const faraByCountry = faraRes.data;

  // Helper to render a status badge
  function StatusBadge({ status }: { status: string | null }) {
    const color = !status ? "bg-[#F5F7FA] text-[#64748B]"
      : /passed|enacted/i.test(status) ? "bg-emerald-50 text-emerald-700"
      : /failed|rejected|vetoed/i.test(status) ? "bg-red-50 text-red-700"
      : "bg-[#F5F7FA] text-[#64748B]";
    return (
      <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${color}`}>
        {status || "pending"}
      </span>
    );
  }

  return (
    <div>
      <div className="mb-10">
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#10132A] mb-2">Leaderboards</h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl mb-3">
          Rankings showing who spends the most, who receives the most, and where influence concentrates.
        </p>
        <div className="border border-[#E4D9C8] bg-[#FBF6EC] rounded px-4 py-3 max-w-3xl text-[12px] text-[#5C4A2C] leading-relaxed">
          <span className="font-medium text-[#3F2F18]">Methodology.</span>{" "}
          The dollar figures below are <span className="font-medium">QPQ-tracked totals</span> &mdash;
          sums of donations we have ingested from FEC, OpenSecrets, ReadTheDonation, and LDA filings.
          They are not the same as a committee&apos;s full FEC cycle receipts or disbursements.
          For an entity like the Trump 47 Committee whose joint-fundraising structure spans many
          subsidiary committees, the official cycle total reported by the FEC may exceed our
          tracked figure. Click any entity to see the per-PAC breakdown and a link to its FEC
          committee profile for the official totals.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Top Donors */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top Donors
          </h2>
          {(topDonors ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Sum of donations FROM this entity to recipients we track. May undercount the FEC cycle total.">Tracked giving</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topDonors ?? []).map((row: { entity_id: string; entity_name: string; entity_type: string; total_amount: number }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                        <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[row.entity_type] || ""}`}>
                          {TYPE_LABELS[row.entity_type] || row.entity_type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(row.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No donation data yet.
            </p>
          )}
        </section>

        {/* Top Recipients */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top Recipients
          </h2>
          {(topRecipients ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Sum of donations TO this entity from donors we track. May undercount the FEC cycle total if Schedule A inflows have not been ingested.">Tracked receipts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topRecipients ?? []).map((row: { entity_id: string; entity_name: string; entity_type: string; total_amount: number }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                        <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[row.entity_type] || ""}`}>
                          {TYPE_LABELS[row.entity_type] || row.entity_type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(row.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No donation data yet.
            </p>
          )}
        </section>

        {/* Top PAC Spenders */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Top PAC Spenders
          </h2>
          {(topPacSpenders ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">PAC</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Sum of donations FROM this PAC to candidates we track. Includes both direct contributions and independent expenditures.">Tracked PAC giving</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topPacSpenders ?? []).map((row: { entity_id: string; entity_name: string; total_amount: number }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(row.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No PAC spending data yet.
            </p>
          )}
        </section>

        {/* Most Connected */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Most Connected
          </h2>
          {(topConnected ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right">Connections</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topConnected ?? []).map((row: { entity_id: string; entity_name: string; entity_type: string; degree: number }, i: number) => (
                    <tr key={row.entity_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${row.entity_id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                          {row.entity_name}
                        </Link>
                        <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[row.entity_type] || ""}`}>
                          {TYPE_LABELS[row.entity_type] || row.entity_type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.degree}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No relationship data yet.
            </p>
          )}
        </section>

        {/* Bills with Most Connections */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Bills with Most Connections
          </h2>
          {(topConnectedBills ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Bill</th>
                    <th className="px-4 py-2.5 font-medium text-right">Links</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topConnectedBills ?? []).map((row: { outcome_id: string; outcome_title: string; outcome_status: string | null; connection_count: number }, i: number) => (
                    <tr key={row.outcome_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={row.outcome_status} />
                          <Link href={`/bill/${row.outcome_id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors truncate">
                            {row.outcome_title}
                          </Link>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.connection_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No bill connection data yet.
            </p>
          )}
        </section>

        {/* Most Voted-On Bills */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Most Voted-On Bills
          </h2>
          {(topVotedBills ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Bill</th>
                    <th className="px-4 py-2.5 font-medium text-right">Votes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(topVotedBills ?? []).map((row: { outcome_id: string; outcome_title: string; outcome_status: string | null; vote_count: number }, i: number) => (
                    <tr key={row.outcome_id} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={row.outcome_status} />
                          <span className="text-[#10132A] truncate">
                            {row.outcome_title}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.vote_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No vote data yet.
            </p>
          )}
        </section>

        {/* FARA Registrants by Country */}
        <section>
          <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            FARA Registrants by Country
          </h2>
          {(faraByCountry ?? []).length > 0 ? (
            <div className="border border-[#D9DEE4] rounded overflow-hidden shadow-sm">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Country</th>
                    <th className="px-4 py-2.5 font-medium text-right">Registrations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(faraByCountry ?? []).map((row: { country: string; registration_count: number }, i: number) => (
                    <tr key={row.country} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/search?q=${encodeURIComponent(row.country)}&type=fara`}
                          className="text-[#10132A] hover:text-[#2563EB] transition-colors"
                        >
                          {row.country}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{row.registration_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[13px] text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg p-6 text-center">
              No FARA data yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
