// src/app/leaderboard/page.tsx
// Leaderboard with ranked tables for top donors, top recipients, top PAC
// spenders, most connected entities, bills with most connections, most
// voted-on bills, and FARA registrants by country.
// Editorial transparency aesthetic — clean tables, data-forward.

import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";

import type { Metadata } from "next";

// Force dynamic rendering — full-table aggregations exceed Vercel's
// 60-second static generation timeout as the database grows.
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

  // Top donors by total amount given.
  // Use fetchAll to paginate past Supabase's 1,000-row default limit.
  // Federal contracts now live in the government_contracts table and are no
  // longer mixed in here. The remaining metadata-type filters strip out a
  // handful of seed rows (enforcement fines, federal subsidies, etc.) that
  // were not real political donations.
  const { data: allDonations } = await fetchAll(
    supabase
      .from("donations")
      .select("donor_id, recipient_id, amount, metadata")
  );

  // Filter non-political types in JS (enforcement fines, federal
  // subsidies, post office investments). PostgREST .not() drops null
  // metadata.type rows and .or() with JSON paths is fragile.
  const EXCLUDED_TYPES = new Set([
    "enforcement_fine",
    "federal_subsidy",
    "post_office_investment",
  ]);
  const donorTotals = new Map<string, number>();
  const recipientTotals = new Map<string, number>();
  for (const d of (allDonations ?? [])) {
    if (EXCLUDED_TYPES.has((d as { metadata?: { type?: string } | null })?.metadata?.type ?? "")) continue;
    donorTotals.set(d.donor_id, (donorTotals.get(d.donor_id) || 0) + Number(d.amount));
    recipientTotals.set(d.recipient_id, (recipientTotals.get(d.recipient_id) || 0) + Number(d.amount));
  }
  const topDonorIds = Array.from(donorTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);
  const topRecipientIds = Array.from(recipientTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);

  // Most connected entities (by relationship count)
  const { data: relationships } = await fetchAll(
    supabase.from("relationships").select("source_entity_id, target_entity_id")
  );

  const degreeMap = new Map<string, number>();
  for (const r of relationships ?? []) {
    degreeMap.set(r.source_entity_id, (degreeMap.get(r.source_entity_id) || 0) + 1);
    if (r.target_entity_id) {
      degreeMap.set(r.target_entity_id, (degreeMap.get(r.target_entity_id) || 0) + 1);
    }
  }
  const topConnectedIds = Array.from(degreeMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15);

  // Most voted-on bills
  const { data: voteRows } = await fetchAll(
    supabase.from("votes").select("outcome_id")
  );

  const voteCountMap = new Map<string, number>();
  for (const v of voteRows ?? []) {
    voteCountMap.set(v.outcome_id, (voteCountMap.get(v.outcome_id) || 0) + 1);
  }
  const topBillIds = Array.from(voteCountMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  // Bills with most connections (relationships to/from policy outcomes)
  const { data: outcomeRels } = await fetchAll(
    supabase.from("relationships").select("target_outcome_id").not("target_outcome_id", "is", null)
  );

  const outcomeRelMap = new Map<string, number>();
  for (const r of outcomeRels ?? []) {
    if (r.target_outcome_id) {
      outcomeRelMap.set(r.target_outcome_id, (outcomeRelMap.get(r.target_outcome_id) || 0) + 1);
    }
  }
  const topOutcomeRelIds = Array.from(outcomeRelMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  // Top PAC spenders — filter for PAC entity types among donors
  // First, collect all entity IDs we need
  const allEntityIds = new Set<string>();
  for (const [id] of topDonorIds) allEntityIds.add(id);
  for (const [id] of topRecipientIds) allEntityIds.add(id);
  for (const [id] of topConnectedIds) allEntityIds.add(id);

  // Fetch entity details in chunks
  const entityMap = new Map<string, { name: string; type: string }>();
  const idArr = Array.from(allEntityIds);
  for (let i = 0; i < idArr.length; i += 50) {
    const chunk = idArr.slice(i, i + 50);
    const { data } = await supabase
      .from("entities")
      .select("id, name, type")
      .in("id", chunk);
    for (const e of data ?? []) entityMap.set(e.id, { name: e.name, type: e.type });
  }

  // Build top PAC spenders list from donors that are type "pac"
  const topPacSpenders = topDonorIds
    .filter(([id]) => entityMap.get(id)?.type === "pac")
    .slice(0, 10);

  // Fetch bill names for both rankings
  const allOutcomeIds = new Set<string>();
  for (const [id] of topBillIds) allOutcomeIds.add(id);
  for (const [id] of topOutcomeRelIds) allOutcomeIds.add(id);

  const outcomeMap = new Map<string, { title: string; status: string | null }>();
  if (allOutcomeIds.size > 0) {
    const oArr = Array.from(allOutcomeIds);
    for (let i = 0; i < oArr.length; i += 50) {
      const chunk = oArr.slice(i, i + 50);
      const { data } = await supabase
        .from("policy_outcomes")
        .select("id, title, status")
        .in("id", chunk);
      for (const o of data ?? []) outcomeMap.set(o.id, { title: o.title, status: o.status });
    }
  }

  // FARA registrants by country
  const { data: faraEntities } = await supabase
    .from("entities")
    .select("metadata")
    .contains("sectors", ["fara"])
    .limit(5000);

  const countryCount = new Map<string, number>();
  for (const e of faraEntities ?? []) {
    const raw = (e.metadata as Record<string, unknown>)?.country as string || "";
    const country = raw.trim();
    if (country && country.toLowerCase() !== "unknown") {
      countryCount.set(country, (countryCount.get(country) || 0) + 1);
    }
  }
  const topCountries = Array.from(countryCount.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);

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
          {topDonorIds.length > 0 ? (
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
                  {topDonorIds.map(([id, total], i) => {
                    const ent = entityMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-[#F5F7FA] transition-colors">
                        <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                            {ent?.name || id}
                          </Link>
                          {ent && (
                            <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[ent.type] || ""}`}>
                              {TYPE_LABELS[ent.type] || ent.type}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(total)}</td>
                      </tr>
                    );
                  })}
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
          {topRecipientIds.length > 0 ? (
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
                  {topRecipientIds.map(([id, total], i) => {
                    const ent = entityMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-[#F5F7FA] transition-colors">
                        <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                            {ent?.name || id}
                          </Link>
                          {ent && (
                            <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[ent.type] || ""}`}>
                              {TYPE_LABELS[ent.type] || ent.type}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(total)}</td>
                      </tr>
                    );
                  })}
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
          {topPacSpenders.length > 0 ? (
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
                  {topPacSpenders.map(([id, total], i) => {
                    const ent = entityMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-[#F5F7FA] transition-colors">
                        <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                            {ent?.name || id}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{formatCurrency(total)}</td>
                      </tr>
                    );
                  })}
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
          {topConnectedIds.length > 0 ? (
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
                  {topConnectedIds.map(([id, count], i) => {
                    const ent = entityMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-[#F5F7FA] transition-colors">
                        <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors">
                            {ent?.name || id}
                          </Link>
                          {ent && (
                            <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded ${TYPE_COLORS[ent.type] || ""}`}>
                              {TYPE_LABELS[ent.type] || ent.type}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{count}</td>
                      </tr>
                    );
                  })}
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
          {topOutcomeRelIds.length > 0 ? (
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
                  {topOutcomeRelIds.map(([id, count], i) => {
                    const o = outcomeMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-[#F5F7FA] transition-colors">
                        <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            {o && <StatusBadge status={o.status} />}
                            <Link href={`/bill/${id}`} className="text-[#10132A] hover:text-[#2563EB] transition-colors truncate">
                              {o?.title || id}
                            </Link>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{count}</td>
                      </tr>
                    );
                  })}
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
          {topBillIds.length > 0 ? (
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
                  {topBillIds.map(([id, count], i) => {
                    const o = outcomeMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-[#F5F7FA] transition-colors">
                        <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            {o && <StatusBadge status={o.status} />}
                            <span className="text-[#10132A] truncate">
                              {o?.title || id}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{count}</td>
                      </tr>
                    );
                  })}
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
          {topCountries.length > 0 ? (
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
                  {topCountries.map(([country, count], i) => (
                    <tr key={country} className="hover:bg-[#F5F7FA] transition-colors">
                      <td className="px-4 py-2.5 text-[#D9DEE4] font-mono text-[12px]">{i + 1}</td>
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/search?q=${encodeURIComponent(country)}&type=fara`}
                          className="text-[#10132A] hover:text-[#2563EB] transition-colors"
                        >
                          {country}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[#10132A]">{count}</td>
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
