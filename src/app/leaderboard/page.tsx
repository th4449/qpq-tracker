// src/app/leaderboard/page.tsx
// Leaderboard with ranked tables for top donors, top recipients,
// most connected entities, and most voted-on bills. All data is
// fetched server-side from Supabase.

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Leaderboard",
  description: "Rankings of top political donors, recipients, and most connected entities.",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
};

const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government Body",
  legislative_body: "Legislative Body",
  think_tank: "Think Tank",
};

export default async function LeaderboardPage() {
  const supabase = await createClient();

  // Top donors by total amount given
  const { data: allDonations } = await supabase
    .from("donations")
    .select("donor_id, recipient_id, amount");

  const donorTotals = new Map<string, number>();
  for (const d of allDonations ?? []) {
    donorTotals.set(d.donor_id, (donorTotals.get(d.donor_id) || 0) + Number(d.amount));
  }
  const topDonorIds = Array.from(donorTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);

  // Top recipients by total amount received
  const recipientTotals = new Map<string, number>();
  for (const d of allDonations ?? []) {
    recipientTotals.set(d.recipient_id, (recipientTotals.get(d.recipient_id) || 0) + Number(d.amount));
  }
  const topRecipientIds = Array.from(recipientTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);

  // Most connected entities (by relationship count)
  const { data: relationships } = await supabase
    .from("relationships")
    .select("source_entity_id, target_entity_id");

  const degreeMap = new Map<string, number>();
  for (const r of relationships ?? []) {
    degreeMap.set(r.source_entity_id, (degreeMap.get(r.source_entity_id) || 0) + 1);
    if (r.target_entity_id) {
      degreeMap.set(r.target_entity_id, (degreeMap.get(r.target_entity_id) || 0) + 1);
    }
  }
  const topConnectedIds = Array.from(degreeMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);

  // Most voted-on bills
  const { data: voteRows } = await supabase
    .from("votes")
    .select("outcome_id");

  const voteCountMap = new Map<string, number>();
  for (const v of voteRows ?? []) {
    voteCountMap.set(v.outcome_id, (voteCountMap.get(v.outcome_id) || 0) + 1);
  }
  const topBillIds = Array.from(voteCountMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  // Bulk fetch entity names for all IDs we need
  const allEntityIds = new Set<string>();
  for (const [id] of topDonorIds) allEntityIds.add(id);
  for (const [id] of topRecipientIds) allEntityIds.add(id);
  for (const [id] of topConnectedIds) allEntityIds.add(id);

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

  // Fetch bill names
  const outcomeMap = new Map<string, string>();
  if (topBillIds.length > 0) {
    const { data } = await supabase
      .from("policy_outcomes")
      .select("id, title")
      .in("id", topBillIds.map(([id]) => id));
    for (const o of data ?? []) outcomeMap.set(o.id, o.title);
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-2">Leaderboard</h1>
      <p className="text-slate-600 mb-8">
        Rankings showing who is spending the most and where the money is going.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Top Donors */}
        <section>
          <h2 className="text-lg font-medium mb-3">Top Donors</h2>
          {topDonorIds.length > 0 ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right">Total Given</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topDonorIds.map(([id, total], i) => {
                    const ent = entityMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-slate-50">
                        <td className="px-4 py-2 text-slate-400">{i + 1}</td>
                        <td className="px-4 py-2">
                          <Link href={`/entity/${id}`} className="text-blue-600 hover:underline">
                            {ent?.name || id}
                          </Link>
                          {ent && (
                            <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${TYPE_COLORS[ent.type] || ""}`}>
                              {TYPE_LABELS[ent.type] || ent.type}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right font-mono">{formatCurrency(total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg p-6 text-center">
              No donation data yet. Run the FEC ingestion pipelines first.
            </p>
          )}
        </section>

        {/* Top Recipients */}
        <section>
          <h2 className="text-lg font-medium mb-3">Top Recipients</h2>
          {topRecipientIds.length > 0 ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right">Total Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topRecipientIds.map(([id, total], i) => {
                    const ent = entityMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-slate-50">
                        <td className="px-4 py-2 text-slate-400">{i + 1}</td>
                        <td className="px-4 py-2">
                          <Link href={`/entity/${id}`} className="text-blue-600 hover:underline">
                            {ent?.name || id}
                          </Link>
                          {ent && (
                            <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${TYPE_COLORS[ent.type] || ""}`}>
                              {TYPE_LABELS[ent.type] || ent.type}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right font-mono">{formatCurrency(total)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg p-6 text-center">
              No donation data yet.
            </p>
          )}
        </section>

        {/* Most Connected */}
        <section>
          <h2 className="text-lg font-medium mb-3">Most Connected</h2>
          {topConnectedIds.length > 0 ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium text-right">Connections</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topConnectedIds.map(([id, count], i) => {
                    const ent = entityMap.get(id);
                    return (
                      <tr key={id} className="hover:bg-slate-50">
                        <td className="px-4 py-2 text-slate-400">{i + 1}</td>
                        <td className="px-4 py-2">
                          <Link href={`/entity/${id}`} className="text-blue-600 hover:underline">
                            {ent?.name || id}
                          </Link>
                          {ent && (
                            <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${TYPE_COLORS[ent.type] || ""}`}>
                              {TYPE_LABELS[ent.type] || ent.type}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right font-mono">{count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg p-6 text-center">
              No relationship data yet.
            </p>
          )}
        </section>

        {/* Most Voted-On Bills */}
        <section>
          <h2 className="text-lg font-medium mb-3">Most Voted-On Bills</h2>
          {topBillIds.length > 0 ? (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-8">#</th>
                    <th className="px-4 py-2.5 font-medium">Bill</th>
                    <th className="px-4 py-2.5 font-medium text-right">Votes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topBillIds.map(([id, count], i) => (
                    <tr key={id} className="hover:bg-slate-50">
                      <td className="px-4 py-2 text-slate-400">{i + 1}</td>
                      <td className="px-4 py-2 text-slate-900">
                        {outcomeMap.get(id) || id}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">{count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg p-6 text-center">
              No vote data yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
