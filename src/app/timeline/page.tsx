// src/app/timeline/page.tsx
// Chronological timeline of key events -- donations, votes, FARA
// registrations, and bill actions. Supports filtering by event type
// and sector via URL search params. Data is fetched server-side.

import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { isExcludedDonationRow } from "@/lib/queries/donations";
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
  amount?: number;
  // True when the row's date is after today: an effective date on the
  // record, not something that has happened (audit finding 21).
  future?: boolean;
};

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

export default async function TimelinePage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; sector?: string }>;
}) {
  const { type: typeFilter, sector: sectorFilter } = await searchParams;
  const supabase = createServiceClient();

  const events: TimelineEvent[] = [];

  // Fetch recent donations (with donor and recipient names)
  if (!typeFilter || typeFilter === "donation") {
    // Only rows that count: a conduit's memo line, a row set aside as a
    // repeat, a self-transfer or a superseded filing is not a gift, and a
    // row whose giver or recipient was matched by bare name must not be
    // narrated as that person's gift (the site's counting rule).
    const { data: rawDonations } = await supabase
      .from("donations")
      .select("id, amount, date, donor_id, recipient_id, type, metadata")
      .not("date", "is", null)
      .or("metadata->>is_conduit_memo.is.null,metadata->>is_conduit_memo.neq.true")
      .or("metadata->>self_transfer.is.null,metadata->>self_transfer.neq.true")
      .or("metadata->>quarantined.is.null,metadata->>quarantined.neq.true")
      .order("date", { ascending: false })
      .limit(150);
    const donations = (rawDonations ?? [])
      .filter((d) => {
        const meta = d.metadata as Record<string, unknown> | null;
        return !isExcludedDonationRow(meta, "given") && !isExcludedDonationRow(meta, "received");
      })
      .slice(0, 100);

    if (donations && donations.length > 0) {
      // Collect all entity IDs for name lookup
      const entityIds = new Set<string>();
      for (const d of donations) {
        entityIds.add(d.donor_id);
        entityIds.add(d.recipient_id);
      }
      const nameMap = new Map<string, string>();
      const idArr = Array.from(entityIds);
      for (let i = 0; i < idArr.length; i += 50) {
        const chunk = idArr.slice(i, i + 50);
        const { data: names } = await supabase
          .from("entities")
          .select("id, name")
          .in("id", chunk);
        for (const n of names ?? []) nameMap.set(n.id, n.name);
      }

      for (const d of donations) {
        const meta = d.metadata as Record<string, string> | null;
        const isOppose = d.type === "independent_expenditure" && meta?.support_oppose === "O";
        const isIeSupport = d.type === "independent_expenditure" && meta?.support_oppose !== "O";
        const arrow = isOppose ? " \u2717 " : " \u2192 ";
        const prefix = isOppose ? "[OPPOSE] " : isIeSupport ? "[IE] " : "";
        events.push({
          id: `donation-${d.id}`,
          date: d.date,
          type: "donation",
          title: `${prefix}${nameMap.get(d.donor_id) || "Unknown"}${arrow}${nameMap.get(d.recipient_id) || "Unknown"}`,
          subtitle: `${isOppose ? "Spent to oppose: " : ""}${formatCurrency(Number(d.amount))}`,
          entityId: d.donor_id,
          amount: Number(d.amount),
        });
      }
    }
  }

  // Fetch recent votes
  if (!typeFilter || typeFilter === "vote") {
    const { data: votes } = await supabase
      .from("votes")
      .select("id, member_entity_id, outcome_id, vote_position, vote_date, chamber")
      .not("vote_date", "is", null)
      .order("vote_date", { ascending: false })
      .limit(200);

    if (votes && votes.length > 0) {
      const memberIds = new Set<string>();
      const outcomeIds = new Set<string>();
      for (const v of votes) {
        memberIds.add(v.member_entity_id);
        outcomeIds.add(v.outcome_id);
      }

      const memberMap = new Map<string, string>();
      const mArr = Array.from(memberIds);
      for (let i = 0; i < mArr.length; i += 50) {
        const { data } = await supabase
          .from("entities")
          .select("id, name")
          .in("id", mArr.slice(i, i + 50));
        for (const e of data ?? []) memberMap.set(e.id, e.name);
      }

      const outcomeMap = new Map<string, string>();
      const oArr = Array.from(outcomeIds);
      if (oArr.length > 0) {
        const { data } = await supabase
          .from("policy_outcomes")
          .select("id, title")
          .in("id", oArr);
        for (const o of data ?? []) outcomeMap.set(o.id, o.title);
      }

      // Group votes by bill+date to avoid hundreds of individual entries
      const voteGroups = new Map<string, { date: string; bill: string; outcomeId: string; yea: number; nay: number; total: number }>();
      for (const v of votes) {
        const key = `${v.outcome_id}-${v.vote_date}`;
        const group = voteGroups.get(key) || {
          date: v.vote_date,
          bill: outcomeMap.get(v.outcome_id) || v.outcome_id,
          outcomeId: v.outcome_id,
          yea: 0,
          nay: 0,
          total: 0,
        };
        if (v.vote_position === "yea") group.yea++;
        else if (v.vote_position === "nay") group.nay++;
        group.total++;
        voteGroups.set(key, group);
      }

      for (const [key, g] of Array.from(voteGroups.entries())) {
        events.push({
          id: `vote-${key}`,
          date: g.date,
          type: "vote",
          title: g.bill,
          subtitle: `${g.yea} yea, ${g.nay} nay (${g.total} total)`,
        });
      }
    }
  }

  // Fetch recent policy outcomes
  if (!typeFilter || typeFilter === "outcome") {
    let outcomeQuery = supabase
      .from("policy_outcomes")
      .select("id, title, type, status, date, sectors")
      .not("date", "is", null)
      .order("date", { ascending: false })
      .limit(50);

    if (sectorFilter) {
      outcomeQuery = outcomeQuery.contains("sectors", [sectorFilter]);
    }

    const { data: outcomes } = await outcomeQuery;
    // Today in UTC as YYYY-MM-DD, comparable with the ISO dates below.
    const today = new Date().toISOString().slice(0, 10);
    for (const o of outcomes ?? []) {
      // A regulation's `date` can be its effective date, which may be in
      // the future (three rules on 2026-10-22 carried status "enacted" and
      // dates in Oct-Nov 2026). Say so rather than listing a future date as
      // something that happened.
      const future = o.date > today;
      events.push({
        id: `outcome-${o.id}`,
        date: o.date,
        type: "outcome",
        title: o.title,
        subtitle: future
          ? `${o.type || ""} \u00B7 ${o.status || ""} \u00B7 effective date on the record, not yet reached`.trim()
          : `${o.type || ""} \u00B7 ${o.status || ""}`.trim(),
        future,
      });
    }
  }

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
      </p>

      <TimelineFilters currentType={typeFilter} currentSector={sectorFilter} />

      {displayEvents.length > 0 ? (
        <div className="relative mt-6">
          {/* Vertical line */}
          <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-[#D9DEE4]" />

          <div className="space-y-4">
            {displayEvents.map((evt) => (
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
                    {evt.entityId ? (
                      <Link href={`/entity/${evt.entityId}`} className="hover:text-[#2563EB]">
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
            ))}
          </div>
        </div>
      ) : (
        <div className="text-center py-12 text-[#64748B] border border-dashed border-[#D9DEE4] rounded-lg mt-6">
          <p>No events found{typeFilter ? ` for type "${typeFilter}"` : ""}.</p>
          <p className="text-xs mt-2">Run the ingestion pipelines to populate data.</p>
        </div>
      )}
    </div>
  );
}
