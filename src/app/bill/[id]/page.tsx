// src/app/bill/[id]/page.tsx
// Bill profile page showing votes, donors behind the vote, and the
// full money map for any piece of legislation. This is the core
// "follow the money" view: for a given bill, who voted, and who
// paid the people who voted.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(date: string | null): string {
  if (!date) return "Unknown";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase
    .from("policy_outcomes")
    .select("title")
    .eq("id", id)
    .maybeSingle();

  if (!data) return { title: "Bill Not Found" };
  return {
    title: `${data.title} - Money Map`,
    description: `See who voted on ${data.title} and who funded the voters.`,
  };
}

export default async function BillProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  // Fetch the bill/policy outcome
  const { data: bill } = await supabase
    .from("policy_outcomes")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!bill) notFound();

  // Fetch all votes on this bill
  const { data: votes } = await supabase
    .from("votes")
    .select("id, member_entity_id, chamber, vote_position, vote_date, roll_number")
    .eq("outcome_id", id)
    .order("vote_position");

  // Get unique voter IDs
  const voterIds = Array.from(new Set((votes ?? []).map((v) => v.member_entity_id).filter(Boolean)));

  // Look up voter names and types
  const voterMap = new Map<string, { name: string; type: string; party?: string; state?: string }>();
  if (voterIds.length > 0) {
    for (let i = 0; i < voterIds.length; i += 50) {
      const chunk = voterIds.slice(i, i + 50);
      const { data: voters } = await supabase
        .from("entities")
        .select("id, name, type, metadata")
        .in("id", chunk);
      for (const v of voters ?? []) {
        const meta = v.metadata as Record<string, unknown> ?? {};
        voterMap.set(v.id, {
          name: v.name,
          type: v.type,
          party: meta.party as string | undefined,
          state: meta.state as string | undefined,
        });
      }
    }
  }

  // Fetch ALL donations received by ALL voters on this bill
  // This is the money map: who funded the people who voted
  type DonationRow = {
    id: string;
    donor_id: string;
    recipient_id: string;
    amount: number;
    date: string | null;
    cycle: number | null;
    type: string | null;
  };
  const allDonations: DonationRow[] = [];

  if (voterIds.length > 0) {
    for (let i = 0; i < voterIds.length; i += 50) {
      const chunk = voterIds.slice(i, i + 50);
      const { data: donations } = await supabase
        .from("donations")
        .select("id, donor_id, recipient_id, amount, date, cycle, type")
        .in("recipient_id", chunk)
        .order("amount", { ascending: false })
        .limit(500);
      if (donations) allDonations.push(...(donations as DonationRow[]));
    }
  }

  // Get unique donor IDs and look up their names
  const donorIds = Array.from(new Set(allDonations.map((d) => d.donor_id).filter(Boolean)));
  const donorMap = new Map<string, { name: string; type: string }>();
  if (donorIds.length > 0) {
    for (let i = 0; i < donorIds.length; i += 50) {
      const chunk = donorIds.slice(i, i + 50);
      const { data: donors } = await supabase
        .from("entities")
        .select("id, name, type")
        .in("id", chunk);
      for (const d of donors ?? []) {
        donorMap.set(d.id, { name: d.name, type: d.type });
      }
    }
  }

  // Aggregate donations by donor across all voters
  const donorAggMap = new Map<string, {
    name: string;
    type: string;
    totalAmount: number;
    recipientCount: number;
    recipients: Set<string>;
  }>();

  for (const d of allDonations) {
    const existing = donorAggMap.get(d.donor_id);
    const donor = donorMap.get(d.donor_id);
    const recipientName = voterMap.get(d.recipient_id)?.name ?? d.recipient_id;
    if (existing) {
      existing.totalAmount += Number(d.amount);
      existing.recipients.add(recipientName);
      existing.recipientCount = existing.recipients.size;
    } else {
      donorAggMap.set(d.donor_id, {
        name: donor?.name ?? d.donor_id,
        type: donor?.type ?? "unknown",
        totalAmount: Number(d.amount),
        recipientCount: 1,
        recipients: new Set([recipientName]),
      });
    }
  }

  // Sort donors by total amount
  const topDonors = Array.from(donorAggMap.entries())
    .map(([donorId, info]) => ({
      donorId,
      ...info,
      recipientNames: Array.from(info.recipients).slice(0, 5),
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .slice(0, 100);

  // Vote summary
  const yeaVotes = (votes ?? []).filter((v) => v.vote_position === "yea");
  const nayVotes = (votes ?? []).filter((v) => v.vote_position === "nay");
  const otherVotes = (votes ?? []).filter((v) => v.vote_position !== "yea" && v.vote_position !== "nay");
  const totalDonorMoney = topDonors.reduce((sum, d) => sum + d.totalAmount, 0);

  // Status color
  const statusClass =
    bill.status && /passed|enacted/i.test(bill.status)
      ? "bg-green-50 text-green-700"
      : bill.status && /failed|rejected|vetoed/i.test(bill.status)
      ? "bg-red-50 text-red-700"
      : "bg-[#F5F7FA] text-[#64748B]";

  const meta = bill.metadata as Record<string, unknown> ?? {};

  return (
    <div className="max-w-5xl mx-auto">
      <Link
        href="/"
        className="text-[12px] text-[#64748B] hover:text-[#2563EB] mb-4 inline-block transition-colors"
      >
        &larr; Back to Influence Map
      </Link>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-[22px] font-semibold text-[#10132A]">{bill.title}</h1>
          {bill.status && (
            <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${statusClass}`}>
              {bill.status}
            </span>
          )}
        </div>
        {bill.description && (
          <p className="text-[#64748B] mb-3">{bill.description}</p>
        )}
        {(meta.bill_number || meta.congress) && (
          <p className="text-sm text-[#64748B]">
            {[meta.bill_number, meta.congress ? `${meta.congress}th Congress` : null]
              .filter(Boolean)
              .join(" \u00B7 ")}
          </p>
        )}
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Total votes</p>
          <p className="text-lg font-semibold text-[#10132A]">{votes?.length ?? 0}</p>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Yea</p>
          <p className="text-lg font-semibold text-green-700">{yeaVotes.length}</p>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Nay</p>
          <p className="text-lg font-semibold text-red-700">{nayVotes.length}</p>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Money behind the vote</p>
          <p className="text-lg font-semibold text-orange-700">{formatCurrency(totalDonorMoney)}</p>
        </div>
      </div>

      <div className="space-y-10">
        {/* Money Map: Top donors to voters on this bill */}
        {topDonors.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1">Money Behind This Bill</h2>
            <p className="text-sm text-[#64748B] mb-3">
              Donors who gave money to legislators who voted on this bill, ranked by total contributions
            </p>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium text-right">Total Given</th>
                    <th className="px-4 py-2.5 font-medium text-right">Voters Funded</th>
                    <th className="px-4 py-2.5 font-medium">Recipients</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {topDonors.map((d) => {
                    const typeLabel =
                      d.type === "person" ? "Individual" :
                      d.type === "pac" ? "PAC" :
                      d.type === "organization" ? "Organization" : d.type;
                    return (
                      <tr key={d.donorId} className="hover:bg-[#F5F7FA]">
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${d.donorId}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {d.name}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-[#64748B] capitalize">{typeLabel}</td>
                        <td className="px-4 py-2.5 text-right font-mono">{formatCurrency(d.totalAmount)}</td>
                        <td className="px-4 py-2.5 text-right">{d.recipientCount}</td>
                        <td className="px-4 py-2.5 text-xs text-[#64748B] max-w-[250px] truncate">
                          {d.recipientNames.join(", ")}
                          {d.recipientCount > 5 ? ` +${d.recipientCount - 5} more` : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Votes: Yea */}
        {yeaVotes.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              Voted Yea <span className="text-sm font-normal text-[#64748B]">({yeaVotes.length})</span>
            </h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-green-50 text-left text-green-800">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Legislator</th>
                    <th className="px-4 py-2.5 font-medium">Party</th>
                    <th className="px-4 py-2.5 font-medium">State</th>
                    <th className="px-4 py-2.5 font-medium">Chamber</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {yeaVotes.map((v) => {
                    const voter = voterMap.get(v.member_entity_id);
                    return (
                      <tr key={v.id} className="hover:bg-[#F5F7FA]">
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${v.member_entity_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {voter?.name ?? v.member_entity_id}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-[#64748B]">{voter?.party ?? ""}</td>
                        <td className="px-4 py-2.5 text-[#64748B]">{voter?.state ?? ""}</td>
                        <td className="px-4 py-2.5 text-[#64748B] capitalize">{v.chamber}</td>
                        <td className="px-4 py-2.5 text-[#64748B]">{formatDate(v.vote_date)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Votes: Nay */}
        {nayVotes.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              Voted Nay <span className="text-sm font-normal text-[#64748B]">({nayVotes.length})</span>
            </h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-red-50 text-left text-red-800">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Legislator</th>
                    <th className="px-4 py-2.5 font-medium">Party</th>
                    <th className="px-4 py-2.5 font-medium">State</th>
                    <th className="px-4 py-2.5 font-medium">Chamber</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {nayVotes.map((v) => {
                    const voter = voterMap.get(v.member_entity_id);
                    return (
                      <tr key={v.id} className="hover:bg-[#F5F7FA]">
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${v.member_entity_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {voter?.name ?? v.member_entity_id}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-[#64748B]">{voter?.party ?? ""}</td>
                        <td className="px-4 py-2.5 text-[#64748B]">{voter?.state ?? ""}</td>
                        <td className="px-4 py-2.5 text-[#64748B] capitalize">{v.chamber}</td>
                        <td className="px-4 py-2.5 text-[#64748B]">{formatDate(v.vote_date)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Other votes (not present, abstained, etc.) */}
        {otherVotes.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              Other <span className="text-sm font-normal text-[#64748B]">({otherVotes.length})</span>
            </h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Legislator</th>
                    <th className="px-4 py-2.5 font-medium">Position</th>
                    <th className="px-4 py-2.5 font-medium">Chamber</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {otherVotes.map((v) => {
                    const voter = voterMap.get(v.member_entity_id);
                    return (
                      <tr key={v.id} className="hover:bg-[#F5F7FA]">
                        <td className="px-4 py-2.5">
                          <Link href={`/entity/${v.member_entity_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {voter?.name ?? v.member_entity_id}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-[#64748B]">{v.vote_position}</td>
                        <td className="px-4 py-2.5 text-[#64748B] capitalize">{v.chamber}</td>
                        <td className="px-4 py-2.5 text-[#64748B]">{formatDate(v.vote_date)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Empty state */}
        {(votes?.length ?? 0) === 0 && topDonors.length === 0 && (
          <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded bg-white">
            <p>No votes or financial data recorded for this bill yet.</p>
            <p className="text-xs mt-2">Run the ingestion pipelines to populate data.</p>
          </div>
        )}
      </div>
    </div>
  );
}
