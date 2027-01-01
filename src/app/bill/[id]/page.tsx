// src/app/bill/[id]/page.tsx
// Bill profile page showing votes, donors behind the vote, and the
// full money map for any piece of legislation. This is the core
// "follow the money" view: for a given bill, who voted, and who
// paid the people who voted.

import { fit21Bill, fit21Comparison } from "@/lib/fit21/comparison";
import { statusLabel, positionLabel } from "@/lib/outcome-labels";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { VerifiedPolicyPositions } from "@/components/policy/VerifiedPolicyPositions";
import { fit21PolicySlug } from "@/lib/policy/verified-positions";
import { getCuratedPositions, isInferredStanceEdge } from "@/lib/queries/policy-events";
import { outcomeDescription, outcomeFacts, outcomeIdentity, outcomeTitle } from "@/lib/outcome-identity";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

// No build-time renders: each page renders on first request, then is cached.
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

// policy_outcomes.id is a uuid. A malformed id is a genuine miss (404); it
// must not reach Postgres, whose "invalid input syntax" error would now
// throw as an outage.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    timeZone: "UTC",
  });
}

// One donor's aggregated direct giving to the voters on this bill.
type TopDonor = {
  donorId: string;
  name: string;
  type: string;
  totalAmount: number;
  recipientCount: number;
  recipientNames: string[];
};

// The money map for the voters: direct contributions aggregated per donor,
// with independent expenditures totalled APART (an IE is spent for or
// against a candidate, never given to one; the old page summed $307M of
// oppose IEs into FIT21's "donor money behind these voters", audit
// finding 13).
type VoterMoney = {
  directTotal: number;
  directDonorCount: number;
  directRowCount: number;
  ieSupportTotal: number;
  ieOpposeTotal: number;
  ieUndirectedTotal: number;
  topDonors: TopDonor[];
  // "rpc" once migration 295's get_bill_voter_donors exists; "paginated"
  // for the TypeScript fallback, which reads every row through .range().
  source: "rpc" | "paginated";
};

const TOP_DONOR_LIMIT = 100;

// Standard exclusions (COMMON-FIX-RULES) as PostgREST filters. `neq` on an
// absent jsonb key evaluates NULL and would drop unflagged rows, hence the
// explicit is-null-or-neq per key.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyStandardExclusions(q: any) {
  return q
    .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
    .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
    .or("metadata->>unverified_name_match.is.null,metadata->>unverified_name_match.neq.true")
    .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
    .is("metadata->>superseded_filing", null);
}

// Try the SQL aggregation first; until migration 295 is applied the RPC
// does not exist and we fall back to paginating every donation row to the
// voters in TypeScript. Both paths apply the same exclusions and the same
// direct / IE split. Returns null only when neither path could complete, in
// which case the page says the figure is unavailable rather than showing a
// truncated number.
async function loadVoterMoney(
  supabase: ReturnType<typeof createServiceClient>,
  outcomeId: string,
  voterIds: string[],
  voterNames: Map<string, string>,
): Promise<VoterMoney | null> {
  if (voterIds.length === 0) {
    return {
      directTotal: 0, directDonorCount: 0, directRowCount: 0,
      ieSupportTotal: 0, ieOpposeTotal: 0, ieUndirectedTotal: 0,
      topDonors: [], source: "rpc",
    };
  }

  const { data: rpc, error: rpcError } = await supabase.rpc("get_bill_voter_donors", {
    p_outcome_id: outcomeId,
    p_limit: TOP_DONOR_LIMIT,
  });
  if (!rpcError && rpc && typeof rpc === "object") {
    const r = rpc as Record<string, unknown>;
    const num = (v: unknown) => (v == null ? 0 : Number(v));
    const rawTop = Array.isArray(r.top_donors) ? (r.top_donors as Record<string, unknown>[]) : [];
    return {
      directTotal: num(r.direct_total),
      directDonorCount: num(r.direct_donor_count),
      directRowCount: num(r.direct_row_count),
      ieSupportTotal: num(r.ie_support_total),
      ieOpposeTotal: num(r.ie_oppose_total),
      ieUndirectedTotal: num(r.ie_undirected_total),
      topDonors: rawTop.map((t) => ({
        donorId: String(t.donor_id),
        name: String(t.name ?? t.donor_id),
        type: String(t.type ?? "unknown"),
        totalAmount: num(t.total),
        recipientCount: num(t.recipient_count),
        recipientNames: Array.isArray(t.recipient_names) ? (t.recipient_names as string[]) : [],
      })),
      source: "rpc",
    };
  }

  // Fallback: paginate every row. Chunk the voters so the URL stays short;
  // fetchAll walks .range() pages until the server returns an empty page.
  type Row = { donor_id: string; recipient_id: string; amount: number; type: string | null; metadata: Record<string, unknown> | null };
  const rows: Row[] = [];
  try {
    for (let i = 0; i < voterIds.length; i += 50) {
      const chunk = voterIds.slice(i, i + 50);
      const q = applyStandardExclusions(
        supabase
          .from("donations")
          .select("donor_id, recipient_id, amount, type, metadata")
          .in("recipient_id", chunk),
      ).order("id", { ascending: true });
      const { data } = await fetchAll<Row>(q);
      rows.push(...data);
    }
  } catch {
    return null;
  }

  let directTotal = 0;
  let directRowCount = 0;
  let ieSupportTotal = 0;
  let ieOpposeTotal = 0;
  let ieUndirectedTotal = 0;
  const agg = new Map<string, { total: number; recipients: Set<string> }>();
  for (const d of rows) {
    const amount = Number(d.amount) || 0;
    if (d.type === "independent_expenditure") {
      const so = d.metadata?.support_oppose;
      if (so === "S") ieSupportTotal += amount;
      else if (so === "O") ieOpposeTotal += amount;
      else ieUndirectedTotal += amount;
      continue;
    }
    directTotal += amount;
    directRowCount += 1;
    const cur = agg.get(d.donor_id) ?? { total: 0, recipients: new Set<string>() };
    cur.total += amount;
    cur.recipients.add(d.recipient_id);
    agg.set(d.donor_id, cur);
  }

  const top = Array.from(agg.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, TOP_DONOR_LIMIT);
  const nameMap = new Map<string, { name: string; type: string }>();
  const topIds = top.map(([id]) => id);
  for (let i = 0; i < topIds.length; i += 50) {
    const { data } = await supabase.from("entities").select("id, name, type").in("id", topIds.slice(i, i + 50));
    for (const e of data ?? []) nameMap.set(e.id, { name: e.name, type: e.type });
  }

  return {
    directTotal,
    directDonorCount: agg.size,
    directRowCount,
    ieSupportTotal,
    ieOpposeTotal,
    ieUndirectedTotal,
    topDonors: top.map(([donorId, v]) => ({
      donorId,
      name: nameMap.get(donorId)?.name ?? donorId,
      type: nameMap.get(donorId)?.type ?? "unknown",
      totalAmount: v.total,
      recipientCount: v.recipients.size,
      recipientNames: Array.from(v.recipients).slice(0, 5).map((id) => voterNames.get(id) ?? id),
    })),
    source: "paginated",
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!UUID_RE.test(id)) return { title: "Bill Not Found" };
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("policy_outcomes")
    .select("title, description, type, date, official_url, metadata")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`policy_outcomes read failed: ${error.message}`);

  if (!data) return { title: "Bill Not Found" };
  if (data.type === "legislation") {
    return {
      title: `${data.title} - Money Map`,
      description: `See who voted on ${data.title} and who funded the voters.`,
    };
  }
  // Nobody votes on a rule, an order or a ruling, and the Federal Register
  // reuses titles: the title and description carry the document's own
  // citation, agency and dates so that no two of these pages read the same.
  const identity = outcomeIdentity(data);
  return {
    title: outcomeTitle(data.title, identity),
    description: outcomeDescription(data, identity),
  };
}

export default async function BillProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const supabase = createServiceClient();

  // Fetch the bill/policy outcome. A failed read throws; only a missing
  // row is a 404. Calling notFound() on an error let ISR cache a 404 for
  // an hour after an outage.
  const { data: bill, error: billError } = await supabase
    .from("policy_outcomes")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (billError) throw new Error(`policy_outcomes read failed: ${billError.message}`);

  if (!bill) notFound();
  const isFit21 = "/bill/" + id === fit21Bill;
  const passageRows = isFit21 ? (async () => {
    const { data } = await supabase.from("policy_events").select("id")
      .eq("slug",fit21PolicySlug).eq("outcome_id",id).maybeSingle();
    return data ? await getCuratedPositions(supabase,data.id) : [];
  })() : Promise.resolve([]);

  // Fetch all votes on this bill, paginated. Without an explicit loop
  // PostgREST silently caps the response at 1,000 rows — and a bill with
  // amendment rolls can carry far more (OBBBA holds 2,532). The truncation
  // surfaced as a 27-260 "passage" tally on the Rescissions Act page.
  type VoteRow = {
    id: string;
    member_entity_id: string;
    chamber: string;
    vote_position: string;
    vote_date: string | null;
    roll_number: number | null;
  };
  const allVotes: VoteRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data: page, error: votesError } = await supabase
      .from("votes")
      .select("id, member_entity_id, chamber, vote_position, vote_date, roll_number")
      .eq("outcome_id", id)
      .order("id")
      .range(from, from + 999);
    // A failed page would cut the tally short and cache it; throw instead.
    if (votesError) throw new Error(`votes read failed: ${votesError.message}`);
    allVotes.push(...((page ?? []) as VoteRow[]));
    if (!page || page.length < 1000) break;
  }

  // A bill can carry many roll calls per chamber (amendments, procedural
  // motions, passage — 48 of 77 voted outcomes do after the 119th sweep).
  // The roster below is a per-member list, so merging every roll would show
  // each member once per roll and sum yea/nay across unrelated questions.
  // Show the DECISIVE roll per chamber instead: the latest by vote date
  // (final passage, concurrence, or override), roll number as tiebreak.
  // Roll numbers alone would mislead — they reset each session.
  const decisive = new Map<string, { date: string; roll: number }>();
  for (const v of allVotes ?? []) {
    const cur = decisive.get(v.chamber);
    const cand = { date: v.vote_date ?? "", roll: v.roll_number ?? 0 };
    if (!cur || cand.date > cur.date || (cand.date === cur.date && cand.roll > cur.roll)) {
      decisive.set(v.chamber, cand);
    }
  }
  const votes = (allVotes ?? []).filter((v) => {
    const d = decisive.get(v.chamber);
    return d && (v.vote_date ?? "") === d.date && (v.roll_number ?? 0) === d.roll;
  });
  const earlierRollCount = new Set(
    (allVotes ?? [])
      .filter((v) => !votes.includes(v))
      .map((v) => `${v.chamber}:${v.roll_number}`)
  ).size;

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

  // The money map: who gave to the people who voted. Aggregated in SQL
  // (migration 295) or, until that is applied, by paginating every row;
  // independent expenditures are reported apart, never as "donor money".
  const voterNames = new Map<string, string>();
  voterMap.forEach((v, k) => voterNames.set(k, v.name));
  const voterMoney = await loadVoterMoney(supabase, id, voterIds, voterNames);
  const topDonors: TopDonor[] = voterMoney?.topDonors ?? [];

  // Vote summary
  const yeaVotes = (votes ?? []).filter((v) => v.vote_position === "yea");
  const nayVotes = (votes ?? []).filter((v) => v.vote_position === "nay");
  const otherVotes = (votes ?? []).filter((v) => v.vote_position !== "yea" && v.vote_position !== "nay");

  // ----------------------------------------------------------------------
  // Phase 5 P5-T2: Commenter sidebar.
  // For this bill, fetch every advocacy/comment relationship pointing at
  // it, split by side (supporting vs opposing), and render the top
  // entities in each bucket. This is the QPQ pattern at the rule level:
  // who lobbied for it, who lobbied against it.
  // ----------------------------------------------------------------------
  // Paginated: a heavily lobbied bill can carry more than PostgREST's 1,000
  // row cap. A failed read yields an empty list, never a partial one.
  type PositionRel = {
    source_entity_id: string;
    relationship_type: string;
    description: string | null;
    metadata: Record<string, unknown> | null;
  };
  const positionRels: PositionRel[] = await fetchAll<PositionRel>(
    supabase
      .from("relationships")
      .select("source_entity_id, relationship_type, description, metadata")
      .eq("target_outcome_id", id)
      .in("relationship_type", ["advocated_for", "opposed", "lobbied_for", "advocated_against", "commented_on"])
      .order("id", { ascending: true }),
  )
    .then((r) => r.data)
    .catch(() => []);

  type Position = { entityId: string; relationshipType: string; description: string | null };
  const supporting: Position[] = [];
  const opposing: Position[] = [];
  // Direction-neutral positions: LDA lobbying filings and regulations.gov
  // comments do not indicate whether the entity supports or opposes the
  // rule — they only indicate that the entity engaged with the rulemaking.
  const engaged: Position[] = [];
  // Edges the ingest INFERRED from donations ("Inferred from PAC donations
  // to candidates who voted on or advocated for this outcome"). These are
  // not positions: the donation produced the edge, so listing the donor as
  // "Supporting" and then pointing at the donation is circular (audit
  // finding 7; 278 of FIT21's 291 "supporting" rows). Shown apart, as what
  // they are: entities that gave to legislators who voted on this.
  const gaveToVoters: Position[] = [];
  for (const r of positionRels) {
    const item: Position = {
      entityId: r.source_entity_id,
      relationshipType: r.relationship_type,
      description: r.description,
    };
    if (isInferredStanceEdge(r.metadata)) {
      gaveToVoters.push(item);
    } else if (r.relationship_type === "opposed" || r.relationship_type === "advocated_against") {
      if (!isFit21) opposing.push(item);
    } else if (r.relationship_type === "advocated_for") {
      if (!isFit21) supporting.push(item);
    } else {
      // lobbied_for, commented_on — direction unknown
      engaged.push(item);
    }
  }

  // Look up entity names for everyone with a position. Chunked: a heavily
  // lobbied bill can carry hundreds of position entities, and an unchunked
  // .in() overflows the gateway's URL limit ("Request Header Or Cookie Too
  // Large" — seen live on /bill/ 2026-08-13).
  const positionEntityIds = Array.from(new Set([...supporting, ...opposing, ...engaged, ...gaveToVoters].map((p) => p.entityId)));
  const positionEntityMap = new Map<string, { name: string; type: string }>();
  for (let i = 0; i < positionEntityIds.length; i += 50) {
    const chunk = positionEntityIds.slice(i, i + 50);
    const { data: entRows } = await supabase
      .from("entities")
      .select("id, name, type")
      .in("id", chunk);
    for (const e of entRows ?? []) positionEntityMap.set(e.id, { name: e.name, type: e.type });
  }

  // ruleAction chip is computed below after `meta` is set.

  // Status color
  const statusClass =
    bill.status && /passed|enacted/i.test(bill.status)
      ? "bg-green-50 text-green-700"
      : bill.status && /failed|rejected|vetoed/i.test(bill.status)
      ? "bg-red-50 text-red-700"
      : "bg-[#F5F7FA] text-[#64748B]";

  const meta = bill.metadata as Record<string, unknown> ?? {};

  // The rule action chip (proposed | finalized | withdrawn | repealed | amended)
  // surfaces the deregulation pattern at a glance.
  const ruleAction = (meta.rule_action as string | null) ?? null;

  // Determine whether this outcome is a piece of legislation (has
  // congressional votes) vs a regulation, enforcement action, executive
  // order, appointment, or court ruling (never has votes). We use this
  // to conditionally hide the vote stats cards and vote tables.
  const isLegislation = bill.type === "legislation";
  const hasVotes = (votes?.length ?? 0) > 0;

  // Which document this is: its citation, issuing agencies, dates and the
  // link to the source. Two Federal Register documents with the same title
  // were otherwise the same page.
  const identity = outcomeIdentity(bill);
  const identityFacts = outcomeFacts(identity);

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
        <div className="flex items-center gap-3 mb-2 flex-wrap">
          <h1 className="text-[22px] font-semibold text-[#10132A]">{bill.title}</h1>
          {bill.status && (
            <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${statusClass}`}>
              {statusLabel(bill.status, bill.type)}
            </span>
          )}
          {ruleAction && (
            <span className={`text-[10px] uppercase tracking-[0.12em] font-semibold px-2 py-0.5 rounded ${
              ruleAction === "withdrawn" || ruleAction === "repealed"
                ? "bg-amber-100 text-amber-900"
                : ruleAction === "amended"
                ? "bg-stone-100 text-stone-800"
                : "bg-blue-100 text-blue-900"
            }`}>
              {ruleAction.replace("_", " ")}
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
        {identityFacts.length > 0 && (
          <p className="text-sm text-[#64748B]">{identityFacts.join(" \u00B7 ")}</p>
        )}
        {identity.source && (
          <p className="text-sm text-[#64748B] mt-1">
            Source:{" "}
            <a
              href={identity.source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#2563EB] hover:text-[#1A3656]"
            >
              {identity.source.name}
            </a>
          </p>
        )}
      </div>

      <VerifiedPolicyPositions rows={await passageRows} />

      {/* Phase 5 P5-T2 \u2014 Positions sidebar (rendered inline above the
          fold for now; can be moved to a true sidebar layout later). */}
      {(supporting.length > 0 || opposing.length > 0 || engaged.length > 0 || gaveToVoters.length > 0) && (
        <section
          aria-label="Positions on this rule"
          className="mb-10 rounded-xl overflow-hidden"
          style={{ background: "#FBF7EF", border: "1px solid rgba(139, 45, 27, 0.12)" }}
        >
          <div className="px-5 py-4 sm:px-6 sm:py-5">
            <div className="text-[10px] uppercase tracking-[0.16em] font-semibold text-[#8B2D1B] mb-3">
              {isFit21 ? "Lobbying disclosures and giving" : "Who took a position"}
            </div>
            {!isFit21 && <p className="text-[11px] text-[#3A3530]/70 mb-3">
              Supporting and opposing lists hold cited positions only. Lobbying filings say an entity
              lobbied on the measure, not which way. Positions the ingest inferred from donations are
              not positions and are listed separately below as giving to the legislators who voted.
            </p>}
            <div className={`grid grid-cols-1 ${supporting.length > 0 || opposing.length > 0 ? "sm:grid-cols-2 lg:grid-cols-3" : ""} gap-6`}>
              {/* Lobbied on / commented on — direction unknown */}
              {engaged.length > 0 && (
              <div>
                <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#8B2D1B] mb-2">
                  Lobbied on ({engaged.length})
                </div>
                <ul className="space-y-1.5">
                  {engaged.slice(0, 12).map((p, i) => {
                    const e = positionEntityMap.get(p.entityId);
                    if (!e) return null;
                    return (
                      <li key={i}>
                        <Link
                          href={`/entity/${p.entityId}`}
                          className="text-[13px] text-[#1F1A17] hover:text-[#6B1A1A] hover:underline decoration-[#8B2D1B]/30 underline-offset-2"
                          title={p.description ?? undefined}
                        >
                          <span className="text-[#8B2D1B] mr-1.5" aria-hidden>&bull;</span>{e.name}
                        </Link>
                      </li>
                    );
                  })}
                  {engaged.length > 12 && (
                    <li className="text-[11px] text-[#3A3530]/60 italic pt-1">
                      and {engaged.length - 12} more
                    </li>
                  )}
                </ul>
              </div>
              )}
              {/* Explicitly supporting */}
              {supporting.length > 0 && (
              <div>
                <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-emerald-800 mb-2">
                  Supporting ({supporting.length})
                </div>
                <ul className="space-y-1.5">
                  {supporting.slice(0, 12).map((p, i) => {
                    const e = positionEntityMap.get(p.entityId);
                    if (!e) return null;
                    return (
                      <li key={i}>
                        <Link
                          href={`/entity/${p.entityId}`}
                          className="text-[13px] text-[#1F1A17] hover:text-[#6B1A1A] hover:underline decoration-[#8B2D1B]/30 underline-offset-2"
                          title={p.description ?? undefined}
                        >
                          <span className="text-emerald-700 mr-1.5" aria-hidden>+</span>{e.name}
                        </Link>
                      </li>
                    );
                  })}
                  {supporting.length > 12 && (
                    <li className="text-[11px] text-[#3A3530]/60 italic pt-1">
                      and {supporting.length - 12} more
                    </li>
                  )}
                </ul>
              </div>
              )}
              {!isFit21 && <div>
                <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-amber-800 mb-2">
                  Opposing ({opposing.length})
                </div>
                <ul className="space-y-1.5">
                  {opposing.slice(0, 12).map((p, i) => {
                    const e = positionEntityMap.get(p.entityId);
                    if (!e) return null;
                    return (
                      <li key={i}>
                        <Link
                          href={`/entity/${p.entityId}`}
                          className="text-[13px] text-[#1F1A17] hover:text-[#6B1A1A] hover:underline decoration-[#8B2D1B]/30 underline-offset-2"
                          title={p.description ?? undefined}
                        >
                          <span className="text-amber-700 mr-1.5" aria-hidden>{"\u2212"}</span>{e.name}
                        </Link>
                      </li>
                    );
                  })}
                  {opposing.length === 0 && (
                    <li className="text-[12px] text-[#3A3530]/55 italic">
                      No opposing positions recorded.
                    </li>
                  )}
                  {opposing.length > 12 && (
                    <li className="text-[11px] text-[#3A3530]/60 italic pt-1">
                      and {opposing.length - 12} more
                    </li>
                  )}
                </ul>
              </div>}
            </div>
            {gaveToVoters.length > 0 && (
              <div className="mt-6 pt-4 border-t border-[#8B2D1B]/15">
                <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#3A3530]/70 mb-2">
                  Gave to legislators who voted on this ({gaveToVoters.length})
                </div>
                <p className="text-[11px] text-[#3A3530]/60 mb-2">
                  Not a stated position. These entities&apos; PACs gave to members who voted on this
                  measure; the record does not say whether they supported or opposed it.
                </p>
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {gaveToVoters.slice(0, 24).map((p, i) => {
                    const e = positionEntityMap.get(p.entityId);
                    if (!e) return null;
                    return (
                      <li key={i}>
                        <Link
                          href={`/entity/${p.entityId}`}
                          className="text-[12px] text-[#3A3530] hover:text-[#6B1A1A] hover:underline decoration-[#8B2D1B]/30 underline-offset-2"
                        >
                          {e.name}
                        </Link>
                      </li>
                    );
                  })}
                  {gaveToVoters.length > 24 && (
                    <li className="text-[11px] text-[#3A3530]/60 italic">
                      and {gaveToVoters.length - 24} more
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {isFit21 && <div className="mb-5 rounded border border-[#D9DEE4] bg-white p-4">
        <Link href={fit21Comparison} className="font-medium text-blue-800 underline">Compare spending and votes around FIT21</Link>
      </div>}
      {/* Stats cards — only shown when actual vote records exist.
          Even legislation pages should hide these until votes are ingested,
          because showing "Total votes: 0, Yea: 0, Nay: 0" is misleading. */}
      {hasVotes && (
        <>
        {earlierRollCount > 0 && (
          <p className="text-xs text-[#64748B] mb-2">
            Showing the final roll call in each chamber. {earlierRollCount} earlier roll
            {earlierRollCount === 1 ? " call" : " calls"} (amendments, procedural motions) not shown.
          </p>
        )}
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
            <p className="text-xs text-[#64748B] mb-1">Tracked direct giving to these voters</p>
            {voterMoney ? (
              <>
                <p
                  className="text-lg font-semibold text-orange-700"
                  title="Sum of tracked direct contributions (not independent expenditures) to the legislators on the final roll call, across all of each donor's giving to them. Not money targeted at this bill."
                >
                  {formatCurrency(voterMoney.directTotal)}
                </p>
                <p className="text-[10px] text-[#64748B] mt-0.5">
                  {voterMoney.directDonorCount.toLocaleString()} donors, {voterMoney.directRowCount.toLocaleString()} contributions; all cycles tracked
                </p>
              </>
            ) : (
              <p className="text-sm text-[#64748B]">unavailable (donation read did not complete)</p>
            )}
          </div>
        </div>
        {voterMoney && (voterMoney.ieSupportTotal > 0 || voterMoney.ieOpposeTotal > 0 || voterMoney.ieUndirectedTotal > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
            <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
              <p className="text-xs text-[#64748B] mb-1">Independent expenditures supporting these voters</p>
              <p className="text-lg font-semibold text-emerald-700">{formatCurrency(voterMoney.ieSupportTotal)}</p>
              <p className="text-[10px] text-[#64748B] mt-0.5">spent for, not given to; not included above</p>
            </div>
            <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
              <p className="text-xs text-[#64748B] mb-1">Independent expenditures opposing these voters</p>
              <p className="text-lg font-semibold text-amber-800">{formatCurrency(voterMoney.ieOpposeTotal)}</p>
              <p className="text-[10px] text-[#64748B] mt-0.5">spent against; never counted as giving</p>
            </div>
            <div className="bg-white border border-[#D9DEE4] rounded shadow-sm p-4">
              <p className="text-xs text-[#64748B] mb-1">Independent expenditures, direction not filed</p>
              <p className="text-lg font-semibold text-[#64748B]">{formatCurrency(voterMoney.ieUndirectedTotal)}</p>
              <p className="text-[10px] text-[#64748B] mt-0.5">FEC rows without a support/oppose indicator</p>
            </div>
          </div>
        )}
        </>
      )}

      <div className="space-y-10">
        {/* Money Map: Top donors to voters on this bill */}
        {topDonors.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1">Money Behind This Bill</h2>
            <p className="text-sm text-[#64748B] mb-3">
              Donors who made direct contributions to legislators on the final roll call, ranked by the total we track.
              Independent expenditures are excluded here and totalled separately above. The dollar figures are
              tracked totals across all of each donor&apos;s giving to these voters, in every cycle held here. They
              may undercount the donor&apos;s full FEC activity. The contributions are publicly disclosed, and no
              violation of law is alleged. A contribution to a legislator does not establish that it influenced
              that legislator&apos;s vote.
              {voterMoney && voterMoney.directDonorCount > topDonors.length
                ? ` Showing the top ${topDonors.length} of ${voterMoney.directDonorCount.toLocaleString()} donors.`
                : ""}
            </p>
            <div className="overflow-x-auto border border-[#D9DEE4] rounded shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-[#1A3656] text-left text-white/80">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium">Type</th>
                    <th className="px-4 py-2.5 font-medium text-right" title="Sum of tracked direct contributions from this donor to the legislators who voted on this bill. Excludes independent expenditures. May undercount the donor's full FEC cycle activity.">Tracked direct giving to voters</th>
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
                        <td className="px-4 py-2.5 text-[#64748B]">{positionLabel(v.vote_position)}</td>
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

        {/* Empty state — context-appropriate for legislation vs regulations */}
        {(votes?.length ?? 0) === 0 && topDonors.length === 0 && supporting.length === 0 && opposing.length === 0 && engaged.length === 0 && gaveToVoters.length === 0 && (
          <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded bg-white">
            {isLegislation ? (
              <>
                <p>No votes or financial data recorded for this bill yet.</p>
              </>
            ) : (
              <>
                <p>No lobbying positions or financial data recorded for this {bill.type ?? "proceeding"} yet.</p>
                <p className="text-xs mt-2">
                  Public comment data and advocacy positions are added as they become available.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
