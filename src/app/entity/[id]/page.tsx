// src/app/entity/[id]/page.tsx
// Entity profile page showing all information about a single entity.
// Fetches the entity, its donations (given and received), relationships,
// votes, and connected policy outcomes from Supabase.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Color mapping for entity type badges
const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
};

// Human-readable labels for entity types
const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government Body",
  legislative_body: "Legislative Body",
  think_tank: "Think Tank",
};

// Human-readable labels for relationship types
const REL_LABELS: Record<string, string> = {
  donated_to: "Donated to",
  lobbied_for: "Lobbied for",
  voted_on: "Voted on",
  employed_by: "Employed by",
  appointed: "Appointed",
  advocated_for: "Advocated for",
  opposed: "Opposed",
  enabled: "Enabled",
  benefited: "Benefited",
  gave_money_to: "Gave money to",
  part_of_coalition_with: "Coalition with",
  instrument_of: "Instrument of",
  opposed_candidate_due_to_position_on: "Opposed candidate over",
  supported_candidate_due_to_position_on: "Supported candidate over",
  priority_bill_for: "Priority bill for",
  worked_for: "Worked for",
  invested_in: "Invested in",
  funded_research_at: "Funded research at",
  published_research_for: "Published research for",
};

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
    .from("entities")
    .select("name, type")
    .eq("id", id)
    .maybeSingle();

  if (!data) return { title: "Entity Not Found" };
  return {
    title: `${data.name} - ${TYPE_LABELS[data.type] || data.type}`,
    description: `Profile of ${data.name} showing all connections, donations, and policy outcomes.`,
  };
}

export default async function EntityProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  // Fetch the entity
  const { data: entity } = await supabase
    .from("entities")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!entity) notFound();

  // Fetch donations given by this entity
  const { data: donationsGiven } = await supabase
    .from("donations")
    .select("id, amount, date, cycle, type, recipient_id")
    .eq("donor_id", id)
    .order("amount", { ascending: false })
    .limit(50);

  // Fetch donations received by this entity
  const { data: donationsReceived } = await supabase
    .from("donations")
    .select("id, amount, date, cycle, type, donor_id")
    .eq("recipient_id", id)
    .order("amount", { ascending: false })
    .limit(50);

  // Look up names for donation counterparts
  const counterpartIds = new Set<string>();
  for (const d of donationsGiven ?? []) if (d.recipient_id) counterpartIds.add(d.recipient_id);
  for (const d of donationsReceived ?? []) if (d.donor_id) counterpartIds.add(d.donor_id);

  const nameMap = new Map<string, string>();
  if (counterpartIds.size > 0) {
    // Chunk the IDs to avoid URL length limits
    const idArr = Array.from(counterpartIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const chunk = idArr.slice(i, i + 50);
      const { data: names } = await supabase
        .from("entities")
        .select("id, name")
        .in("id", chunk);
      for (const n of names ?? []) nameMap.set(n.id, n.name);
    }
  }

  // Fetch relationships where this entity is the source
  const { data: relsAsSource } = await supabase
    .from("relationships")
    .select("id, target_entity_id, target_outcome_id, relationship_type, description, date, source_url")
    .eq("source_entity_id", id)
    .limit(100);

  // Fetch relationships where this entity is the target
  const { data: relsAsTarget } = await supabase
    .from("relationships")
    .select("id, source_entity_id, relationship_type, description, date, source_url")
    .eq("target_entity_id", id)
    .limit(100);

  // Look up names for relationship counterparts
  const relEntityIds = new Set<string>();
  for (const r of relsAsSource ?? []) if (r.target_entity_id) relEntityIds.add(r.target_entity_id);
  for (const r of relsAsTarget ?? []) if (r.source_entity_id) relEntityIds.add(r.source_entity_id);

  const relNameMap = new Map<string, string>();
  if (relEntityIds.size > 0) {
    const idArr = Array.from(relEntityIds);
    for (let i = 0; i < idArr.length; i += 50) {
      const chunk = idArr.slice(i, i + 50);
      const { data: names } = await supabase
        .from("entities")
        .select("id, name")
        .in("id", chunk);
      for (const n of names ?? []) relNameMap.set(n.id, n.name);
    }
  }

  // Look up policy outcome names for relationships targeting outcomes
  const outcomeIds = new Set<string>();
  for (const r of relsAsSource ?? []) if (r.target_outcome_id) outcomeIds.add(r.target_outcome_id);

  const outcomeMap = new Map<string, string>();
  if (outcomeIds.size > 0) {
    const idArr = Array.from(outcomeIds);
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title")
      .in("id", idArr);
    for (const o of outcomes ?? []) outcomeMap.set(o.id, o.title);
  }

  // Fetch votes by this entity
  const { data: votes } = await supabase
    .from("votes")
    .select("id, outcome_id, chamber, vote_position, vote_date, roll_number")
    .eq("member_entity_id", id)
    .order("vote_date", { ascending: false })
    .limit(50);

  // Look up outcome names for votes
  const voteOutcomeIds = new Set<string>();
  for (const v of votes ?? []) if (v.outcome_id) voteOutcomeIds.add(v.outcome_id);

  const voteOutcomeMap = new Map<string, string>();
  if (voteOutcomeIds.size > 0) {
    const { data: outcomes } = await supabase
      .from("policy_outcomes")
      .select("id, title")
      .in("id", Array.from(voteOutcomeIds));
    for (const o of outcomes ?? []) voteOutcomeMap.set(o.id, o.title);
  }

  // Fetch election results for this entity (if it's a candidate)
  const { data: electionResults } = await supabase
    .from("election_results")
    .select("id, election_year, office, state, party, won, total_raised, total_pac_money, vote_share")
    .eq("candidate_entity_id", id)
    .order("election_year", { ascending: false });

  // Compute stats
  const totalGiven = (donationsGiven ?? []).reduce((sum, d) => sum + Number(d.amount), 0);
  const totalReceived = (donationsReceived ?? []).reduce((sum, d) => sum + Number(d.amount), 0);
  const totalRelationships = (relsAsSource?.length ?? 0) + (relsAsTarget?.length ?? 0);

  // Metadata fields
  const meta = entity.metadata as Record<string, unknown> ?? {};
  const sectors = (entity.sectors as string[]) ?? [];

  return (
    <div className="max-w-4xl mx-auto">
      <Link
        href="/"
        className="text-[12px] text-[#64748B] hover:text-[#2563EB] mb-6 inline-block transition-colors"
      >
        &larr; Back to Influence Map
      </Link>

      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#10132A]">{entity.name}</h1>
          <span className={`text-[10px] px-2 py-0.5 rounded font-medium uppercase tracking-wide ${TYPE_COLORS[entity.type] || "bg-[#F5F7FA] text-[#10132A]"}`}>
            {TYPE_LABELS[entity.type] || entity.type}
          </span>
        </div>
        {entity.description && (
          <p className="text-[#64748B] mb-3">{entity.description}</p>
        )}
        {sectors.length > 0 && (
          <div className="flex gap-2 mb-3">
            {sectors.map((s: string) => (
              <span key={s} className="text-xs bg-[#F5F7FA] text-[#64748B] px-2 py-0.5 rounded">
                {s}
              </span>
            ))}
          </div>
        )}
        {/* Metadata details */}
        {(meta.party || meta.state || meta.country) && (
          <p className="text-sm text-[#64748B]">
            {[meta.party, meta.state, meta.country].filter(Boolean).join(" \u00B7 ")}
          </p>
        )}
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Given</p>
          <p className="text-lg font-semibold text-green-700">{formatCurrency(totalGiven)}</p>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Received</p>
          <p className="text-lg font-semibold text-blue-700">{formatCurrency(totalReceived)}</p>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Connections</p>
          <p className="text-lg font-semibold text-[#10132A]">{totalRelationships}</p>
        </div>
        <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
          <p className="text-xs text-[#64748B] mb-1">Votes</p>
          <p className="text-lg font-semibold text-purple-700">{votes?.length ?? 0}</p>
        </div>
      </div>

      <div className="space-y-10">
        {/* Election Results — shown if this entity has election results */}
        {(electionResults?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Election Results</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Year</th>
                    <th className="px-4 py-2.5 font-medium">Office</th>
                    <th className="px-4 py-2.5 font-medium">State</th>
                    <th className="px-4 py-2.5 font-medium">Party</th>
                    <th className="px-4 py-2.5 font-medium">Result</th>
                    <th className="px-4 py-2.5 font-medium text-right">Total Raised</th>
                    <th className="px-4 py-2.5 font-medium text-right">PAC Money</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(electionResults ?? []).map((er) => (
                    <tr key={er.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5 font-mono">{er.election_year}</td>
                      <td className="px-4 py-2.5">{er.office}</td>
                      <td className="px-4 py-2.5">{er.state}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                          style={{
                            backgroundColor:
                              er.party === "Republican" || er.party === "R" ? "#DC2626" :
                              er.party === "Democratic" || er.party === "D" ? "#2563EB" : "#7C3AED",
                          }}
                        />
                        {er.party}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${
                          er.won ? "text-green-700 bg-green-50" : "text-red-700 bg-red-50"
                        }`}>
                          {er.won ? "Won" : "Lost"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {er.total_raised ? formatCurrency(Number(er.total_raised)) : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {er.total_pac_money ? formatCurrency(Number(er.total_pac_money)) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Regulatory Capture section — only for government_body entities */}
        {entity.type === "government_body" && (
          <section className="border-l-2 border-[#D93025]/40 pl-5 py-2">
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
              Regulatory Capture Assessment
            </h2>
            <p className="text-[13px] text-[#64748B] mb-4 leading-relaxed max-w-2xl">
              Regulatory capture occurs when a regulatory agency advances the
              interests of the industry it is meant to oversee. The indicators
              below track evidence of capture for this agency. According to the
              academic literature (Stigler 1971, Carpenter &amp; Moss 2013),
              captured agencies exhibit declining enforcement, revolving door
              personnel pipelines, and rule-making that favors incumbents over
              public interest.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
              <div className="border border-[#D9DEE4] rounded p-3">
                <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1">Industry connections</div>
                <div className="text-lg font-semibold text-[#10132A]">
                  {(relsAsTarget ?? []).filter((r) =>
                    ["lobbied_for", "gave_money_to", "invested_in", "funded_research_at"].includes(r.relationship_type)
                  ).length}
                </div>
              </div>
              <div className="border border-[#D9DEE4] rounded p-3">
                <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1">Enforcement actions</div>
                <div className="text-lg font-semibold text-[#10132A]">
                  {(relsAsSource ?? []).filter((r) =>
                    ["opposed", "enabled", "benefited"].includes(r.relationship_type)
                  ).length}
                </div>
              </div>
              <div className="border border-[#D9DEE4] rounded p-3">
                <div className="text-[10px] font-semibold text-[#64748B] uppercase tracking-[0.08em] mb-1">Revolving door</div>
                <div className="text-lg font-semibold text-[#10132A]">
                  {(relsAsSource ?? []).filter((r) =>
                    ["worked_for", "employed_by", "appointed"].includes(r.relationship_type)
                  ).length + (relsAsTarget ?? []).filter((r) =>
                    ["worked_for", "employed_by", "appointed"].includes(r.relationship_type)
                  ).length}
                </div>
              </div>
            </div>

            <Link
              href="/regulatory"
              className="text-[12px] text-[#2563EB] hover:text-[#1A3656]"
            >
              View all tracked agencies &rarr;
            </Link>
          </section>
        )}

        {/* Donations Given */}
        {(donationsGiven?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Donations Given</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Recipient</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Cycle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(donationsGiven ?? []).map((d) => (
                    <tr key={d.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${d.recipient_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                          {nameMap.get(d.recipient_id) || d.recipient_id}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{formatCurrency(Number(d.amount))}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{formatDate(d.date)}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{d.cycle ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Donations Received */}
        {(donationsReceived?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Donations Received</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium text-right">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Cycle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(donationsReceived ?? []).map((d) => (
                    <tr key={d.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${d.donor_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                          {nameMap.get(d.donor_id) || d.donor_id}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{formatCurrency(Number(d.amount))}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{formatDate(d.date)}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{d.cycle ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Votes */}
        {(votes?.length ?? 0) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Voting Record</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Bill</th>
                    <th className="px-4 py-2.5 font-medium">Position</th>
                    <th className="px-4 py-2.5 font-medium">Chamber</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(votes ?? []).map((v) => {
                    const posColor =
                      v.vote_position === "yea" ? "text-green-700 bg-green-50" :
                      v.vote_position === "nay" ? "text-red-700 bg-red-50" :
                      "text-[#64748B] bg-[#F5F7FA]";
                    return (
                      <tr key={v.id} className="hover:bg-[#F5F7FA]">
                        <td className="px-4 py-2.5">
                          <Link href={`/bill/${v.outcome_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {voteOutcomeMap.get(v.outcome_id) || v.outcome_id}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`text-xs px-2 py-0.5 rounded font-medium ${posColor}`}>
                            {v.vote_position}
                          </span>
                        </td>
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

        {/* Relationships */}
        {((relsAsSource?.length ?? 0) + (relsAsTarget?.length ?? 0)) > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">Relationships</h2>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium">Connected To</th>
                    <th className="px-4 py-2.5 font-medium">Details</th>
                    <th className="px-4 py-2.5 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DEE4]/50">
                  {(relsAsSource ?? []).map((r) => (
                    <tr key={r.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5 text-[#10132A]">
                        {REL_LABELS[r.relationship_type] || r.relationship_type}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.target_entity_id ? (
                          <Link href={`/entity/${r.target_entity_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                            {relNameMap.get(r.target_entity_id) || r.target_entity_id}
                          </Link>
                        ) : r.target_outcome_id ? (
                          <Link href={`/bill/${r.target_outcome_id}`} className="text-purple-700 hover:underline">
                            {outcomeMap.get(r.target_outcome_id) || r.target_outcome_id}
                          </Link>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] text-xs max-w-[200px] truncate">
                        {r.description || ""}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.source_url && (
                          <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:text-[#1A3656] text-xs">
                            Source
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                  {(relsAsTarget ?? []).map((r) => (
                    <tr key={r.id} className="hover:bg-[#F5F7FA]">
                      <td className="px-4 py-2.5 text-[#10132A]">
                        {REL_LABELS[r.relationship_type] || r.relationship_type} (target)
                      </td>
                      <td className="px-4 py-2.5">
                        <Link href={`/entity/${r.source_entity_id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                          {relNameMap.get(r.source_entity_id) || r.source_entity_id}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-[#64748B] text-xs max-w-[200px] truncate">
                        {r.description || ""}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.source_url && (
                          <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:text-[#1A3656] text-xs">
                            Source
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Empty state */}
        {(donationsGiven?.length ?? 0) === 0 &&
         (donationsReceived?.length ?? 0) === 0 &&
         (votes?.length ?? 0) === 0 &&
         (electionResults?.length ?? 0) === 0 &&
         totalRelationships === 0 && (
          <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded bg-white">
            <p>No financial connections, votes, or relationships recorded for this entity yet.</p>
            <p className="text-xs mt-2">Run the ingestion pipelines to populate data.</p>
          </div>
        )}
      </div>
    </div>
  );
}
