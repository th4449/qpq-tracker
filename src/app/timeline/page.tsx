// src/app/timeline/page.tsx
// Chronological timeline of key events: donations, roll-call votes, policy
// outcomes and dated relationships. Supports filtering by event type and
// sector via URL search params. Data is fetched server-side.
//
// The sector filter applies to every block:
//   donations     given by entities tagged with the sector, campaign, party
//                 and leadership committees left out (they inherit their
//                 donors' tags; see migration 293)
//   votes         roll calls on outcomes tagged with the sector
//   outcomes      outcomes tagged with the sector
//   relationships with a source entity tagged with the sector
// Relationships load only under their own type filter: without a date index
// the read is a full scan of the relationships table.

import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isExcludedDonationRow } from "@/lib/queries/donations";
import { getOutcomeRollCalls, rollCallKey } from "@/lib/queries/votes";
import { TimelineFilters } from "@/components/timeline/TimelineFilters";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Timeline",
  description: "Chronological view of donations, votes, and political events.",
};

type TimelineEvent = {
  id: string;
  date: string;
  type: "donation" | "vote" | "relationship" | "outcome";
  title: string;
  subtitle?: string;
  entityId?: string;
  // A link other than the entity page, e.g. the roll call on /votes.
  href?: string;
  amount?: number;
  // True when the row's date is after today: an effective date on the
  // record, not something that has happened (audit finding 21).
  future?: boolean;
};

type Supabase = ReturnType<typeof createServiceClient>;

// Dates in this database are ISO calendar dates. `new Date("2026-11-16")`
// parses as UTC midnight, so formatting in the server's local zone can show
// the previous day; format in UTC.
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

// A failed read throws. An empty block would read as "nothing happened".
function check(error: { message: string } | null, what: string): void {
  if (error) throw new Error(`timeline read failed (${what}): ${error.message}`);
}

const EVENT_COLORS: Record<string, string> = {
  donation: "bg-green-500",
  vote: "bg-purple-500",
  relationship: "bg-blue-500",
  outcome: "bg-orange-500",
};

const EVENT_LABELS: Record<string, string> = {
  donation: "Donation",
  vote: "Vote",
  relationship: "Relationship",
  outcome: "Policy Outcome",
};

// Relationship types already shown as their own events (votes, donations)
// or mirrored by outcome events (agency rules).
const RELATIONSHIP_TYPES_SHOWN_ELSEWHERE = [
  "voted_on",
  "gave_money_to",
  "donated_to",
  "issued_rule",
  "proposed_rule",
];

const ID_CHUNK = 100;

function chunks<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function getNames(supabase: Supabase, ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const chunk of chunks(Array.from(new Set(ids)).filter(Boolean), 50)) {
    const { data, error } = await supabase.from("entities").select("id, name").in("id", chunk);
    check(error, "entity names");
    for (const e of data ?? []) map.set(e.id, e.name);
  }
  return map;
}

// Committee shapes the sector filter leaves out: candidate, party and
// leadership committees carry their donors' sector tags. The structured FEC
// fields and qpq_committee_exclusions follow qpq_is_campaign_committee
// (migration 293); the name pattern catches the party accounts and
// campaign committees that have no FEC fields.
const COMMITTEE_NAME =
  /\b(DEMOCRATIC|REPUBLICAN) PARTY\b|\b(DNC|DSCC|DCCC|NRCC|NRSC|RNC|DGA|RGA)\b|GOVERNORS'? ASSOCIATION|SENATORS CLASSIC|\bFOR (CONGRESS|SENATE|US SENATE|PRESIDENT|GOVERNOR|ASSEMBLY|DELEGATE|STATE SENATE|STATE HOUSE)\b|\bFRIENDS (OF|FOR)\b|\bVICTORY( FUND| COMMITTEE| 20\d\d)?$|LEADERSHIP (PAC|FUND)|CAMPAIGN COMMITTEE|COMMITTEE TO (RE-?)?ELECT|CITIZENS (FOR|TO ELECT)|JOINT FUNDRAISING/i;

type SectorEntityRow = {
  id: string;
  name: string;
  type: string;
  cand: string | null;
  desig: string | null;
  ctype: string | null;
  fdesig: string | null;
};

async function getSectorEntityIds(supabase: Supabase, sector: string): Promise<string[]> {
  const [{ data: tagged }, { data: excluded }] = await Promise.all([
    fetchAll<SectorEntityRow>(
      supabase
        .from("entities")
        .select(
          "id, name, type, cand:metadata->>fec_candidate_id, desig:metadata->>fec_committee_designation, ctype:metadata->>fec_committee_type, fdesig:metadata->>fec_designation",
        )
        .contains("sectors", [sector]),
      { idColumn: "id" },
    ),
    fetchAll<{ entity_id: string }>(
      supabase.from("qpq_committee_exclusions").select("entity_id"),
      { idColumn: "entity_id" },
    ),
  ]);
  const skip = new Set(excluded.map((e) => e.entity_id));
  return tagged
    .filter(
      (e) =>
        !skip.has(e.id) &&
        !["government_body", "legislative_body", "country"].includes(e.type) &&
        !e.cand &&
        !["P", "A", "D", "J"].includes(e.desig ?? "") &&
        !["H", "S", "P", "X", "Y", "Z"].includes(e.ctype ?? "") &&
        !/(principal|authorized by|leadership|joint fund)/i.test(e.fdesig ?? "") &&
        !COMMITTEE_NAME.test(e.name ?? ""),
    )
    .map((e) => e.id);
}

type DonationRow = {
  id: string;
  amount: number;
  date: string;
  donor_id: string;
  recipient_id: string;
  type: string | null;
  metadata: Record<string, unknown> | null;
};

async function getDonationEvents(
  supabase: Supabase,
  sectorIds: string[] | null,
): Promise<TimelineEvent[]> {
  // Only rows that count: a conduit's memo line, a row set aside as a
  // repeat, a self-transfer or a superseded filing is not a gift, and a
  // row whose giver or recipient was matched by bare name must not be
  // narrated as that person's gift (the site's counting rule).
  const recent = (donorIds: string[] | null) => {
    let q = supabase
      .from("donations")
      .select("id, amount, date, donor_id, recipient_id, type, metadata")
      .not("date", "is", null)
      .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
      .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
      .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true");
    if (donorIds) q = q.in("donor_id", donorIds);
    return q.order("date", { ascending: false }).limit(150);
  };

  let rows: DonationRow[] = [];
  if (sectorIds) {
    const results = await Promise.all(chunks(sectorIds, ID_CHUNK).map((c) => recent(c)));
    for (const { data, error } of results) {
      check(error, "sector donations");
      rows.push(...((data ?? []) as DonationRow[]));
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
  } else {
    const { data, error } = await recent(null);
    check(error, "donations");
    rows = (data ?? []) as DonationRow[];
  }

  const donations = rows
    .filter(
      (d) => !isExcludedDonationRow(d.metadata, "given") && !isExcludedDonationRow(d.metadata, "received"),
    )
    .slice(0, 100);
  if (donations.length === 0) return [];

  const names = await getNames(supabase, donations.flatMap((d) => [d.donor_id, d.recipient_id]));
  return donations.map((d) => {
    const meta = d.metadata as Record<string, string> | null;
    const isOppose = d.type === "independent_expenditure" && meta?.support_oppose === "O";
    const isIeSupport = d.type === "independent_expenditure" && meta?.support_oppose !== "O";
    const arrow = isOppose ? " ✗ " : " → ";
    const prefix = isOppose ? "[OPPOSE] " : isIeSupport ? "[IE] " : "";
    return {
      id: `donation-${d.id}`,
      date: d.date,
      type: "donation" as const,
      title: `${prefix}${names.get(d.donor_id) || "Unknown"}${arrow}${names.get(d.recipient_id) || "Unknown"}`,
      subtitle: `${isOppose ? "Spent to oppose: " : ""}${formatCurrency(Number(d.amount))}`,
      entityId: d.donor_id,
      amount: Number(d.amount),
    };
  });
}

type VoteOutcomeRow = { id: string; title: string; state: string | null };

// One event per roll call, with the tally get_outcome_roll_calls counts over
// every stored vote. The old block read the latest 200 vote rows and reported
// their partial counts as a roll call's total.
async function getVoteEvents(supabase: Supabase, sector: string | null): Promise<TimelineEvent[]> {
  let outcomes: VoteOutcomeRow[];
  if (sector) {
    const { data, error } = await supabase
      .from("policy_outcomes")
      .select("id, title, state:metadata->>state, date, votes!inner(id)")
      .contains("sectors", [sector])
      .limit(1, { referencedTable: "votes" })
      .order("date", { ascending: false, nullsFirst: false })
      .limit(25);
    check(error, "sector vote outcomes");
    outcomes = ((data ?? []) as unknown as VoteOutcomeRow[]).map((o) => ({
      id: o.id,
      title: o.title,
      state: o.state,
    }));
  } else {
    // The most recently voted outcomes, found from the newest vote rows.
    const { data, error } = await supabase
      .from("votes")
      .select("outcome_id")
      .not("vote_date", "is", null)
      .order("vote_date", { ascending: false })
      .limit(1000);
    check(error, "recent votes");
    const ids = Array.from(new Set((data ?? []).map((v) => v.outcome_id as string))).slice(0, 25);
    if (ids.length === 0) return [];
    const { data: rows, error: oErr } = await supabase
      .from("policy_outcomes")
      .select("id, title, state:metadata->>state")
      .in("id", ids);
    check(oErr, "vote outcome titles");
    outcomes = (rows ?? []) as unknown as VoteOutcomeRow[];
  }

  const rollCalls = await Promise.all(outcomes.map((o) => getOutcomeRollCalls(supabase, o.id)));
  const events: TimelineEvent[] = [];
  outcomes.forEach((o, i) => {
    const state = o.state && o.state.toUpperCase() !== "US" ? o.state.toUpperCase() : null;
    for (const rc of rollCalls[i]) {
      if (!rc.vote_date) continue;
      const where = state
        ? `${state} legislature`
        : rc.chamber === "senate"
          ? "Senate"
          : "House";
      events.push({
        id: `vote-${o.id}-${rollCallKey(rc)}`,
        date: rc.vote_date,
        type: "vote",
        title: o.title,
        // A state roll call can hold only the legislators a study tracks, so
        // its tally says what it counts.
        subtitle: `${where} roll call ${rc.roll_number}: ${rc.yea} yea, ${rc.nay} nay${state ? " in our records" : ""}`,
        href: `/votes?outcome=${o.id}&roll=${encodeURIComponent(rollCallKey(rc))}`,
      });
    }
  });
  return events;
}

async function getOutcomeEvents(supabase: Supabase, sector: string | null): Promise<TimelineEvent[]> {
  let outcomeQuery = supabase
    .from("policy_outcomes")
    .select("id, title, type, status, date, sectors")
    .not("date", "is", null)
    .order("date", { ascending: false })
    .limit(50);
  if (sector) outcomeQuery = outcomeQuery.contains("sectors", [sector]);

  const { data: outcomes, error } = await outcomeQuery;
  check(error, "policy outcomes");
  // Today in UTC as YYYY-MM-DD, comparable with the ISO dates below.
  const today = new Date().toISOString().slice(0, 10);
  return (outcomes ?? []).map((o) => {
    // A regulation's `date` can be its effective date, which may be in
    // the future (three rules on 2026-10-22 carried status "enacted" and
    // dates in Oct-Nov 2026). Say so rather than listing a future date as
    // something that happened.
    const future = o.date > today;
    return {
      id: `outcome-${o.id}`,
      date: o.date,
      type: "outcome" as const,
      title: o.title,
      subtitle: future
        ? `${o.type || ""} · ${o.status || ""} · effective date on the record, not yet reached`.trim()
        : `${o.type || ""} · ${o.status || ""}`.trim(),
      href: `/bill/${o.id}`,
      future,
    };
  });
}

type RelationshipRow = {
  id: string;
  source_entity_id: string;
  target_entity_id: string | null;
  target_outcome_id: string | null;
  relationship_type: string;
  description: string | null;
  date: string;
};

async function getRelationshipEvents(
  supabase: Supabase,
  sectorIds: string[] | null,
): Promise<TimelineEvent[]> {
  const today = new Date().toISOString().slice(0, 10);
  const recent = (sourceIds: string[] | null) => {
    let q = supabase
      .from("relationships")
      .select("id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, description, date")
      .not("date", "is", null)
      .lte("date", today)
      .not("relationship_type", "in", `(${RELATIONSHIP_TYPES_SHOWN_ELSEWHERE.join(",")})`);
    if (sourceIds) q = q.in("source_entity_id", sourceIds);
    return q.order("date", { ascending: false }).limit(50);
  };

  let rows: RelationshipRow[] = [];
  if (sectorIds) {
    const results = await Promise.all(chunks(sectorIds, ID_CHUNK).map((c) => recent(c)));
    for (const { data, error } of results) {
      check(error, "sector relationships");
      rows.push(...((data ?? []) as RelationshipRow[]));
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
    rows = rows.slice(0, 50);
  } else {
    const { data, error } = await recent(null);
    check(error, "relationships");
    rows = (data ?? []) as RelationshipRow[];
  }
  if (rows.length === 0) return [];

  const names = await getNames(
    supabase,
    rows.flatMap((r) => [r.source_entity_id, r.target_entity_id ?? ""]),
  );
  const outcomeIds = Array.from(new Set(rows.map((r) => r.target_outcome_id).filter((x): x is string => !!x)));
  const outcomeTitles = new Map<string, string>();
  for (const chunk of chunks(outcomeIds, 50)) {
    const { data, error } = await supabase.from("policy_outcomes").select("id, title").in("id", chunk);
    check(error, "relationship outcome titles");
    for (const o of data ?? []) outcomeTitles.set(o.id, o.title);
  }

  return rows.map((r) => {
    const target =
      (r.target_entity_id && names.get(r.target_entity_id)) ||
      (r.target_outcome_id && outcomeTitles.get(r.target_outcome_id)) ||
      "";
    return {
      id: `relationship-${r.id}`,
      date: r.date,
      type: "relationship" as const,
      title: `${names.get(r.source_entity_id) || "Unknown"} ${r.relationship_type.replace(/_/g, " ")} ${target}`.trim(),
      subtitle: r.description ?? undefined,
      entityId: r.source_entity_id,
    };
  });
}

export default async function TimelinePage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; sector?: string }>;
}) {
  const { type: typeFilter, sector: sectorParam } = await searchParams;
  const sectorFilter = sectorParam?.trim() || undefined;
  const supabase = createServiceClient();

  const wants = (t: TimelineEvent["type"]) => !typeFilter || typeFilter === t;
  const needsSectorIds =
    !!sectorFilter && (wants("donation") || typeFilter === "relationship");
  const sectorIds = needsSectorIds ? await getSectorEntityIds(supabase, sectorFilter!) : null;

  const blocks = await Promise.all([
    wants("donation") ? getDonationEvents(supabase, sectorIds) : Promise.resolve([]),
    wants("vote") ? getVoteEvents(supabase, sectorFilter ?? null) : Promise.resolve([]),
    wants("outcome") ? getOutcomeEvents(supabase, sectorFilter ?? null) : Promise.resolve([]),
    typeFilter === "relationship" ? getRelationshipEvents(supabase, sectorIds) : Promise.resolve([]),
  ]);
  const events: TimelineEvent[] = blocks.flat();

  // Sort all events by date descending
  events.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  // Limit to 200 events total
  const displayEvents = events.slice(0, 200);

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">Timeline</h1>
      <Link href="/compare/fit21" className="mb-3 inline-block text-sm text-blue-800 underline">FIT21 vote and spending comparison</Link>
      <p className="text-[14px] text-[#64748B] mb-6">
        Donations, votes, and policy outcomes in the order they happened.
        Filter by event type to trace the sequence of money and decisions.
        Relationships appear under their own filter.
      </p>

      <TimelineFilters currentType={typeFilter} currentSector={sectorFilter} />

      {displayEvents.length > 0 ? (
        <div className="relative mt-6">
          {/* Vertical line */}
          <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-[#D9DEE4]" />

          <div className="space-y-4">
            {displayEvents.map((evt) => {
              const href = evt.href ?? (evt.entityId ? `/entity/${evt.entityId}` : null);
              return (
                <div key={evt.id} className="relative pl-10">
                  {/* Dot */}
                  <div className={`absolute left-2.5 top-2 w-3 h-3 rounded-full ${EVENT_COLORS[evt.type]} ring-2 ring-white`} />

                  <div className="bg-white border border-[#D9DEE4] rounded-lg px-4 py-3 shadow-sm">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-[#64748B] font-mono">
                        {formatDate(evt.date)}
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full text-white ${EVENT_COLORS[evt.type]}`}>
                        {EVENT_LABELS[evt.type]}
                      </span>
                      {evt.future && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          effective date (future)
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-[#10132A]">
                      {href ? (
                        <Link href={href} prefetch={false} className="hover:text-[#2563EB]">
                          {evt.title}
                        </Link>
                      ) : (
                        evt.title
                      )}
                    </p>
                    {evt.subtitle && (
                      <p className="text-sm text-[#64748B]">{evt.subtitle}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg mt-6">
          <p>No events found{typeFilter ? ` for type "${typeFilter}"` : ""}.</p>
        </div>
      )}
    </div>
  );
}
