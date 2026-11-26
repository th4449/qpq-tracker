// src/components/entity/MoneyTrail.tsx
//
// Editorial Money Trail block for entity profiles.
// Renders the QPQ money story as flowing prose paragraphs rather
// than a numbered list of individual transactions. Each paragraph
// covers one counterparty relationship, aggregating all donations
// between the pair into a single narrative sentence.
//
// Example output:
//   "WinRed directed $6.4M to Trump Save America across
//    5 contributions between January and October 2024."
//
//   "AIPAC gave $943K to candidates including Sen. Fetterman,
//    who voted YES on the Israel-Hamas Ceasefire Resolution —
//    a position aligned with AIPAC's advocacy."
//
// Rendered as a Server Component on /entity/[id]. Matches the warm
// editorial palette: cream paper backgrounds, deep oxblood and
// aged-gold accents, the serif display face for headings.

import Link from "next/link";
import { classifyDonation, type DonationBucket } from "@/lib/queries/donations";
import {
  MONEY_TRAIL_ROW_LIMIT,
  type Direction,
  type MoneyTrailRow,
  type Alignment,
  type GiftVoteTiming,
} from "@/lib/queries/money-trail";
import {
  remainderPhrase,
  trailHeading,
  trailScope,
  trailSliceLabel,
  trailSubtitle,
  trailTotals,
  type TrailTotals,
} from "./money-trail-heading";

type Props = {
  entityName: string;
  rows: MoneyTrailRow[];
};

// A counterparty group aggregates all donation rows between the
// same donor-recipient pair into one narrative unit.
type CounterpartyGroup = {
  counterparty: { id: string; name: string; type: string };
  direction: Direction;
  totalAmount: number;
  transactionCount: number;
  earliestDate: string | null;
  latestDate: string | null;
  donationTypes: Set<string>;
  moneyType: DonationBucket;
  // FEC support/oppose indicator — "S" for supporting, "O" for opposing.
  // Null when the donation is not an independent expenditure.
  supportOppose: "S" | "O" | null;
  // Best outcome/alignment pair (highest strength).
  bestOutcome: MoneyTrailRow["outcome"] | undefined;
  bestDonorPosition: MoneyTrailRow["donorPosition"];
  bestRecipientVote: string | null;
  bestAlignment: Alignment;
  // Order of the best pair's gift and vote (audit finding 9).
  bestTiming: GiftVoteTiming;
  // Aggregate alignment stats. "Consistent" counts only pairs where the
  // gift preceded the vote; a gift after the vote is counted apart.
  alignedCount: number;
  alignedAfterVoteCount: number;
  contradictionCount: number;
  // The original entity on the other side of the direction.
  donor: { id: string; name: string; type: string };
  recipient: { id: string; name: string; type: string };
};


export function MoneyTrail({ entityName, rows }: Props) {
  if (rows.length === 0) return null;

  const groups = aggregateByCounterparty(rows);
  if (groups.length === 0) return null;

  const totalTransactions = groups.reduce((s, g) => s + g.transactionCount, 0);
  const distinctOutcomes = new Set(
    rows.map((r) => r.outcome?.id).filter(Boolean),
  );
  const alignedTotal = groups.reduce((s, g) => s + g.alignedCount, 0);
  const alignedAfterTotal = groups.reduce((s, g) => s + g.alignedAfterVoteCount, 0);
  const contradictionTotal = groups.reduce(
    (s, g) => s + g.contradictionCount,
    0,
  );
  // The page asks for MONEY_TRAIL_ROW_LIMIT rows. When that many came back
  // the header figure is a slice of a larger set and says so. (This used to
  // compare the rows with the query's own 150-row read, which the page never
  // reaches, so the "not a total" wording never appeared.)
  const sliceLabel = trailSliceLabel(rows.length, totalTransactions, MONEY_TRAIL_ROW_LIMIT);

  // Show top groups as individual paragraphs (up to 5),
  // then collapse any remainder into a summary line.
  const featured = groups.slice(0, 5);
  const remainder = groups.slice(5);
  const remainderSplit = trailTotals(remainder);
  const remainderOutside = outsideTotal(remainderSplit);
  const remainderMoney = remainderSplit.received + remainderSplit.given + remainderSplit.other;

  // The heading describes every trail under it. Deriving it from the
  // strongest row alone put "How money flowed to Marc Andreessen" above a
  // page of his own giving (see money-trail-heading.ts).
  const scope = trailScope(groups.map((g) => g.direction));
  // Money in, money out and outside spending that names the entity are
  // three figures, and none is added to another (see trailTotals). A
  // one-way set of trails keeps its single figure.
  const split = trailTotals(groups);
  const outside = outsideTotal(split);
  const subtitle = trailSubtitle(scope, entityName, outside > 0);
  const moneyTotal = split.received + split.given + split.other;
  const showSplit = split.received > 0 && split.given > 0;
  const splitSliceLabel = sliceLabel.replace(/^sum of /, "from ");

  return (
    <section
      aria-label="The Money Trail"
      className="relative rounded-xl overflow-hidden mb-10"
      style={{
        background: "#FBF7EF",
        border: "1px solid rgba(139, 45, 27, 0.12)",
      }}
    >
      <div className="px-6 sm:px-8 py-7 sm:py-9">
        {/* Header */}
        <div className="flex items-baseline justify-between mb-6 flex-wrap gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-1">
              The Money Trail
            </div>
            <h2
              className="text-[22px] sm:text-[28px] tracking-[-0.015em] text-[#1F1A17] font-display"
            >
              {trailHeading(scope, entityName)}
            </h2>
            {subtitle && (
              <p className="text-[12px] text-[#3A3530]/70 mt-1">{subtitle}</p>
            )}
          </div>
          {(moneyTotal > 0 || outside > 0) && (
            <div className="text-right">
              {moneyTotal === 0 ? (
                <OutsideFigures split={split} />
              ) : showSplit ? (
                <div className="flex items-end justify-end gap-5">
                  <div>
                    <div className="text-[24px] sm:text-[28px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display">
                      {fmtDollar(split.received)}
                    </div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">received</div>
                  </div>
                  <div>
                    <div className="text-[24px] sm:text-[28px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display">
                      {fmtDollar(split.given)}
                    </div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">given or spent</div>
                  </div>
                </div>
              ) : (
                <div
                  className="text-[28px] sm:text-[34px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display"
                >
                  {fmtDollar(moneyTotal)}
                </div>
              )}
              {moneyTotal > 0 && outside > 0 && (
                <div className="mt-1 text-[10px] text-[#3A3530]/70">
                  plus {outsideSummary(split)} naming {entityName}, not received
                </div>
              )}
              <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">
                {totalTransactions} transaction
                {totalTransactions === 1 ? "" : "s"} across{" "}
                {groups.length} counterpart
                {groups.length === 1 ? "y" : "ies"}
              </div>
              <div className="mt-0.5 text-[10px] text-[#3A3530]/60">
                {showSplit
                  ? `${splitSliceLabel}. Money in and money out are not added: what is passed on is money that came in.`
                  : sliceLabel}
              </div>
            </div>
          )}
        </div>

        {/* Narrative paragraphs */}
        <div className="space-y-5">
          {featured.map((group, i) => (
            <NarrativeParagraph key={i} group={group} />
          ))}

          {remainder.length > 0 && (
            <p className="text-[14px] leading-[1.55] text-[#3A3530]/80 pl-4 border-l-2 border-[#8B2D1B]/15">
              {entityName} also {remainderPhrase(scope)}{" "}
              {remainder.length} other{" "}
              {remainder.length === 1 ? "entity" : "entities"}
              {remainderSplit.received > 0 && remainderSplit.given > 0 ? (
                <>
                  :{" "}
                  <span className="tabular-nums text-[#6B1A1A]">{fmtDollar(remainderSplit.received)}</span>{" "}
                  received and{" "}
                  <span className="tabular-nums text-[#6B1A1A]">{fmtDollar(remainderSplit.given)}</span>{" "}
                  given or spent
                </>
              ) : remainderMoney > 0 ? (
                <>
                  {" "}totaling{" "}
                  <span className="tabular-nums text-[#6B1A1A]">
                    {fmtDollar(remainderMoney)}
                  </span>
                </>
              ) : null}
              {remainderOutside > 0 && (
                <>
                  {remainderMoney > 0 ? ", plus " : ": "}
                  {outsideSummary(remainderSplit)}
                  {remainderMoney > 0 ? ` naming ${entityName}, not received` : ""}
                </>
              )}
              .
            </p>
          )}
        </div>

        {/* Summary footer */}
        <div className="mt-7 pt-5 border-t border-[#8B2D1B]/15 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[12px] text-[#3A3530]">
          <span>
            {moneyTotal === 0
              ? `${outsideSummary(split)} naming ${entityName}, none of it received, tracked across `
              : showSplit
                ? `${fmtDollar(split.received)} received and ${fmtDollar(split.given)} given or spent, tracked across `
                : `${fmtDollar(moneyTotal)} tracked across `}
            {groups.length} counterpart{groups.length === 1 ? "y" : "ies"}
            {moneyTotal > 0 && outside > 0
              ? `, plus ${outsideSummary(split)} naming ${entityName} that was not received`
              : ""}
            {" "}({showSplit ? splitSliceLabel : sliceLabel})
          </span>
          {distinctOutcomes.size > 0 && (
            <>
              <span className="text-[#8B2D1B]/30">&middot;</span>
              <span>
                {distinctOutcomes.size} policy outcome
                {distinctOutcomes.size === 1 ? "" : "s"}
              </span>
            </>
          )}
          {alignedTotal > 0 && (
            <>
              <span className="text-[#8B2D1B]/30">&middot;</span>
              <span className="text-emerald-700">
                {alignedTotal} consistent with donor position (gift before vote)
              </span>
            </>
          )}
          {alignedAfterTotal > 0 && (
            <>
              <span className="text-[#8B2D1B]/30">&middot;</span>
              <span className="text-stone-600">
                {alignedAfterTotal} same direction, gift after the vote
              </span>
            </>
          )}
          {contradictionTotal > 0 && (
            <>
              <span className="text-[#8B2D1B]/30">&middot;</span>
              <span className="text-amber-700">
                {contradictionTotal} contradiction
                {contradictionTotal === 1 ? "" : "s"}
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}


// One prose paragraph about a single counterparty relationship.
function NarrativeParagraph({
  group,
}: {
  group: CounterpartyGroup;
}) {
  return (
    <div className="py-3 px-4 rounded-lg bg-white/50">
      <p className="text-[15px] sm:text-[17px] leading-[1.6] text-[#1F1A17]">
        <NarrativeSentence group={group} />
      </p>

      {/* Inline alignment + outcome chips */}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
        {group.earliestDate && (
          <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B] tracking-wide">
            {group.earliestDate === group.latestDate
              ? fmtDate(group.earliestDate)
              : `${fmtDate(group.earliestDate)} – ${fmtDate(group.latestDate!)}`}
          </span>
        )}
        {group.donationTypes.size > 0 && (
          <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B] uppercase tracking-[0.08em]">
            {Array.from(group.donationTypes)
              .map((t) => t.replace(/_/g, " "))
              .join(", ")}
          </span>
        )}
        {group.bestOutcome && (
          <Link
            href={`/bill/${group.bestOutcome.id}`}
            className="px-2 py-0.5 rounded bg-[#1F1410]/85 text-[#F5EFE6] hover:bg-[#1F1410] transition-colors"
          >
            &rarr;{" "}
            {group.bestOutcome.title.length > 50
              ? group.bestOutcome.title.slice(0, 50) + "…"
              : group.bestOutcome.title}
          </Link>
        )}
        <AlignmentChip alignment={group.bestAlignment} timing={group.bestTiming} />
      </div>
    </div>
  );
}


// Compose the prose sentence for a counterparty group.
function NarrativeSentence({
  group,
}: {
  group: CounterpartyGroup;
}) {
  const donorLink = (
    <Link
      href={`/entity/${group.donor.id}`}
      className="underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
    >
      {group.donor.name}
    </Link>
  );
  const recipientLink = (
    <Link
      href={`/entity/${group.recipient.id}`}
      className="underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
    >
      {group.recipient.name}
    </Link>
  );
  const moneyText = (
    <span className="tabular-nums text-[#6B1A1A] font-medium">
      {fmtDollar(group.totalAmount)}
    </span>
  );

  // Pick the right verb and preposition based on donation type and
  // the FEC support/oppose indicator. Independent expenditures that
  // OPPOSE a candidate must say "opposing" not "supporting" —
  // MAGA Inc opposing Harris is not the same as supporting her.
  // An expenditure with no recorded direction is named as such, and an
  // electioneering ad is an ad that names the candidate, not money
  // "directed to" them.
  const hasIE = group.donationTypes.has("independent_expenditure");
  const hasEC = group.donationTypes.has("electioneering_communication");
  const verb = hasIE || hasEC ? "spent" : "directed";
  const preposition = hasIE
    ? (group.supportOppose === "O"
        ? " opposing "
        : group.supportOppose === "S"
          ? " supporting "
          : " on independent expenditures naming ")
    : hasEC
      ? " on electioneering ads naming "
      : " to ";

  // Transaction count clause.
  const countClause =
    group.transactionCount > 1
      ? ` across ${group.transactionCount} ${hasIE || hasEC ? "spending records" : "contributions"}`
      : "";

  // Date range clause.
  let dateClause = "";
  if (group.earliestDate && group.latestDate && group.earliestDate !== group.latestDate) {
    dateClause = ` between ${fmtDateShort(group.earliestDate)} and ${fmtDateShort(group.latestDate)}`;
  }

  // Base money clause.
  const baseClause = (
    <>
      {donorLink} {verb} {moneyText}
      {preposition}
      {recipientLink}
      {countClause}
      {dateClause}
    </>
  );

  // If there is an outcome with alignment, add the QPQ leg.
  if (group.bestOutcome && group.bestDonorPosition) {
    const positionVerb =
      group.bestDonorPosition === "advocated_for"
        ? "advocates for"
        : "opposes";

    if (group.bestRecipientVote) {
      return (
        <>
          {baseClause}. {group.recipient.name} voted{" "}
          <span className="font-medium">{group.bestRecipientVote}</span> on{" "}
          <Link
            href={`/bill/${group.bestOutcome.id}`}
            className="italic underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
          >
            {group.bestOutcome.title}
          </Link>
          {", "}which {group.donor.name} {positionVerb}.
        </>
      );
    }

    return (
      <>
        {baseClause}.{" "}
        <span className="text-[#3A3530]/80">
          {group.donor.name} {positionVerb}{" "}
          <Link
            href={`/bill/${group.bestOutcome.id}`}
            className="italic underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
          >
            {group.bestOutcome.title}
          </Link>
          .
        </span>
      </>
    );
  }

  return <>{baseClause}.</>;
}


// The chip reports direction AND order. "Consistent with donor position"
// is only said when the gift came before the vote; a vote that preceded the
// gift is reported as such, because the gift cannot have preceded it.
function AlignmentChip({ alignment, timing }: { alignment: Alignment; timing: GiftVoteTiming }) {
  switch (alignment) {
    case "aligned":
      if (timing === "gift-after-vote") {
        return (
          <span className="px-2 py-0.5 rounded bg-stone-700/8 text-stone-700 inline-flex items-center gap-1">
            <span aria-hidden>&#8599;</span> same direction as donor position; gift came after the vote
          </span>
        );
      }
      if (timing === "unknown") {
        return (
          <span className="px-2 py-0.5 rounded bg-stone-700/8 text-stone-700 inline-flex items-center gap-1">
            <span aria-hidden>&#8599;</span> same direction as donor position; order of gift and vote unknown
          </span>
        );
      }
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-700/12 text-emerald-800 inline-flex items-center gap-1">
          <span aria-hidden>&#10003;</span> consistent with donor position; gift preceded the vote
        </span>
      );
    case "contradiction":
      return (
        <span className="px-2 py-0.5 rounded bg-amber-700/12 text-amber-800 inline-flex items-center gap-1">
          <span aria-hidden>&#9888;</span> against donor&apos;s position
          {timing === "gift-after-vote" ? "; gift came after the vote" : ""}
        </span>
      );
    case "no-vote":
      return (
        <span className="px-2 py-0.5 rounded bg-stone-700/8 text-stone-700 inline-flex items-center gap-1">
          <span aria-hidden>&mdash;</span> no recorded vote
        </span>
      );
    case "no-stated-position":
      return null;
  }
}


// Group individual donation rows by the counterparty on the other side
// of the entity being viewed. All donations between the same
// donor-recipient pair get merged into one narrative group.
function aggregateByCounterparty(rows: MoneyTrailRow[]): CounterpartyGroup[] {
  const map = new Map<string, CounterpartyGroup>();

  for (const row of rows) {
    const moneyType = classifyDonation(row.donationType, { support_oppose: row.supportOppose });
    const key = `${row.donor.id}:${row.recipient.id}:${moneyType}`;

    if (!map.has(key)) {
      map.set(key, {
        counterparty:
          row.direction === "given" ? row.recipient : row.donor,
        direction: row.direction,
        totalAmount: 0,
        transactionCount: 0,
        earliestDate: null,
        latestDate: null,
        donationTypes: new Set(),
        moneyType,
        supportOppose: null,
        bestOutcome: undefined,
        bestDonorPosition: null,
        bestRecipientVote: null,
        bestAlignment: "no-stated-position",
        bestTiming: "unknown",
        alignedCount: 0,
        alignedAfterVoteCount: 0,
        contradictionCount: 0,
        donor: row.donor,
        recipient: row.recipient,
      });
    }

    const group = map.get(key)!;
    group.totalAmount += row.amount;
    group.transactionCount += 1;

    if (row.donationType) {
      group.donationTypes.add(row.donationType);
    }
    // Propagate the support/oppose indicator from the row to the group.
    // If any row in the group has an indicator, use it.
    if (row.supportOppose) {
      group.supportOppose = row.supportOppose;
    }

    // Track date range.
    if (row.donationDate) {
      if (!group.earliestDate || row.donationDate < group.earliestDate) {
        group.earliestDate = row.donationDate;
      }
      if (!group.latestDate || row.donationDate > group.latestDate) {
        group.latestDate = row.donationDate;
      }
    }

    // Track alignment stats. Only a gift that preceded the vote counts as
    // consistent with the donor's position.
    if (row.alignment === "aligned") {
      if (row.timing === "gift-after-vote") group.alignedAfterVoteCount += 1;
      else group.alignedCount += 1;
    }
    if (row.alignment === "contradiction") group.contradictionCount += 1;

    // Keep the best (most interesting) outcome/alignment pair.
    // Prefer aligned (gift before vote) > aligned (after) > contradiction >
    // no-vote > no-stated-position.
    const rank = (a: Alignment, t: GiftVoteTiming): number => {
      if (a === "aligned") return t === "gift-after-vote" ? 4 : 5;
      if (a === "contradiction") return 3;
      if (a === "no-vote") return 2;
      return 1;
    };
    if (row.outcome && rank(row.alignment, row.timing) > rank(group.bestAlignment, group.bestTiming)) {
      group.bestOutcome = row.outcome;
      group.bestDonorPosition = row.donorPosition;
      group.bestRecipientVote = row.recipientVotePosition ?? null;
      group.bestAlignment = row.alignment;
      group.bestTiming = row.timing;
    }
  }

  // Sort by total amount descending.
  return Array.from(map.values()).sort(
    (a, b) => b.totalAmount - a.totalAmount,
  );
}


function fmtDollar(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}


// Outside spending that names the entity, in words. It is reported for and
// against and never added to money received.
function outsideTotal(split: TrailTotals): number {
  return split.outsideSupport + split.outsideOppose + split.outsideOther + split.electioneering;
}

function outsideSummary(split: TrailTotals): string {
  const parts: string[] = [];
  if (split.outsideSupport > 0) parts.push(`${fmtDollar(split.outsideSupport)} spent supporting`);
  if (split.outsideOppose > 0) parts.push(`${fmtDollar(split.outsideOppose)} spent opposing`);
  if (split.outsideOther > 0) parts.push(`${fmtDollar(split.outsideOther)} of independent expenditures with unknown direction`);
  if (split.electioneering > 0) parts.push(`${fmtDollar(split.electioneering)} of electioneering communications`);
  if (parts.length === 0) return "$0 of outside spending";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

// Header figures for a page whose trails are all outside spending naming the
// entity: one figure for money spent supporting, one for money spent
// opposing. Neither is money received.
function OutsideFigures({ split }: { split: TrailTotals }) {
  const items: { amount: number; label: string }[] = [];
  if (split.outsideSupport > 0) items.push({ amount: split.outsideSupport, label: "spent supporting, not received" });
  if (split.outsideOppose > 0) items.push({ amount: split.outsideOppose, label: "spent opposing, not received" });
  if (split.outsideOther > 0) items.push({ amount: split.outsideOther, label: "independent expenditures with unknown direction" });
  if (split.electioneering > 0) items.push({ amount: split.electioneering, label: "electioneering communications" });
  return (
    <div className="flex items-end justify-end gap-5">
      {items.map((it) => (
        <div key={it.label}>
          <div className="text-[24px] sm:text-[28px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display">
            {fmtDollar(it.amount)}
          </div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">{it.label}</div>
        </div>
      ))}
    </div>
  );
}


// "Mon YYYY" format for chip display.
function fmtDate(d: string): string {
  const m = d.match(/^(\d{4})-(\d{2})/);
  if (!m) return d;
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${months[parseInt(m[2], 10) - 1]} ${m[1]}`;
}


// Shorter "Month YYYY" for inline prose.
function fmtDateShort(d: string): string {
  const m = d.match(/^(\d{4})-(\d{2})/);
  if (!m) return d;
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  return `${months[parseInt(m[2], 10) - 1]} ${m[1]}`;
}
