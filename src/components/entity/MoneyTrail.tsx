// src/components/entity/MoneyTrail.tsx
//
// Editorial Money Trail block for entity profiles (Phase 3 P3-T2).
// Replaces the eight disconnected stat tiles with a single numbered
// narrative that tells this entity's QPQ story:
//
//   ① Donor X gave $Y to Recipient Z [Aug 2024]
//   ② Z voted YES on Outcome W [Mar 2025] ✓ aligned with X's position
//   …
//
// Rendered as a Server Component on /entity/[id]. Designed to match
// the warm editorial palette introduced in Phase 1: cream paper
// backgrounds, deep oxblood and aged-gold accents, Instrument Serif
// for display, Plus Jakarta Sans for the small caps and body.

import Link from "next/link";
import type { MoneyTrailRow, Alignment } from "@/lib/queries/money-trail";

type Props = {
  entityName: string;
  rows: MoneyTrailRow[];
};

export function MoneyTrail({ entityName, rows }: Props) {
  if (rows.length === 0) return null;

  // Aggregate stats for the summary footer.
  const totalDollars = rows.reduce((s, r) => s + r.amount, 0);
  const distinctOutcomes = new Set(rows.map((r) => r.outcome?.id).filter(Boolean));
  const alignedCount = rows.filter((r) => r.alignment === "aligned").length;
  const contradictionCount = rows.filter((r) => r.alignment === "contradiction").length;

  return (
    <section
      aria-label="The Money Trail"
      className="relative rounded-xl overflow-hidden mb-10"
      style={{
        background:
          "linear-gradient(180deg, #FBF7EF 0%, #F5EFE6 100%)",
        border: "1px solid rgba(139, 45, 27, 0.12)",
      }}
    >
      <div className="px-6 sm:px-8 py-7 sm:py-9">
        {/* Header */}
        <div className="flex items-baseline justify-between mb-7 flex-wrap gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-1">
              The Money Trail
            </div>
            <h2
              className="text-[22px] sm:text-[28px] tracking-[-0.015em] text-[#1F1A17]"
              style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
            >
              {rows[0].direction === "via_relation"
                ? <>Money connected to {entityName}</>
                : <>How money flowed {rows[0].direction === "given" ? "from" : "to"} {entityName}</>
              }
            </h2>
            {rows[0].direction === "via_relation" && (
              <p className="text-[12px] text-[#3A3530]/70 mt-1">
                These trails are from entities directly connected to {entityName} through ownership, employment, or organizational ties.
              </p>
            )}
          </div>
          {totalDollars > 0 && (
            <div className="text-right">
              <div
                className="text-[28px] sm:text-[34px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none"
                style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
              >
                {fmtDollar(totalDollars)}
              </div>
              <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">
                across {rows.length} trail{rows.length === 1 ? "" : "s"}
              </div>
            </div>
          )}
        </div>

        {/* Numbered rows */}
        <ol className="space-y-5 sm:space-y-6">
          {rows.map((row, i) => (
            <TrailRow key={i} row={row} index={i} />
          ))}
        </ol>

        {/* Summary footer */}
        <div className="mt-7 pt-5 border-t border-[#8B2D1B]/15 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[12px] text-[#3A3530]">
          <span>{fmtDollar(totalDollars)} on this page</span>
          {distinctOutcomes.size > 0 && (
            <>
              <span className="text-[#8B2D1B]/30">·</span>
              <span>{distinctOutcomes.size} policy outcome{distinctOutcomes.size === 1 ? "" : "s"}</span>
            </>
          )}
          {alignedCount > 0 && (
            <>
              <span className="text-[#8B2D1B]/30">·</span>
              <span className="text-emerald-700">
                {alignedCount} aligned
              </span>
            </>
          )}
          {contradictionCount > 0 && (
            <>
              <span className="text-[#8B2D1B]/30">·</span>
              <span className="text-amber-700">
                {contradictionCount} contradiction{contradictionCount === 1 ? "" : "s"}
              </span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}


// One row in the trail. Numbered marker + a one-sentence story +
// a small chip row underneath with date, donation type, and alignment.
function TrailRow({ row, index }: { row: MoneyTrailRow; index: number }) {
  const numeral = numerals[index] ?? `${index + 1}`;
  const sentence = composeSentence(row);

  return (
    <li className="flex gap-4 sm:gap-5">
      {/* Numbered marker */}
      <div
        className="flex-shrink-0 text-[24px] sm:text-[28px] leading-[1] text-[#8B2D1B]/50 tabular-nums w-8 sm:w-10 text-right"
        style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        aria-hidden="true"
      >
        {numeral}
      </div>

      {/* Story */}
      <div className="flex-1 min-w-0">
        <p className="text-[15px] sm:text-[17px] leading-[1.55] text-[#1F1A17]">
          {sentence}
        </p>

        {/* Chip row */}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
          {row.donationDate && (
            <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B] tracking-wide">
              {fmtDate(row.donationDate)}
            </span>
          )}
          {row.donationType && (
            <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B] uppercase tracking-[0.08em]">
              {row.donationType.replace(/_/g, " ")}
            </span>
          )}
          {row.outcome && (
            <Link
              href={`/bill/${row.outcome.id}`}
              className="px-2 py-0.5 rounded bg-[#1F1410]/85 text-[#F5EFE6] hover:bg-[#1F1410] transition-colors"
            >
              → {row.outcome.title.length > 50
                ? row.outcome.title.slice(0, 50) + "…"
                : row.outcome.title}
            </Link>
          )}
          <AlignmentChip alignment={row.alignment} />
        </div>
      </div>
    </li>
  );
}


function AlignmentChip({ alignment }: { alignment: Alignment }) {
  switch (alignment) {
    case "aligned":
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-700/12 text-emerald-800 inline-flex items-center gap-1">
          <span aria-hidden>✓</span> aligned with donor
        </span>
      );
    case "contradiction":
      return (
        <span className="px-2 py-0.5 rounded bg-amber-700/12 text-amber-800 inline-flex items-center gap-1">
          <span aria-hidden>⚠</span> against donor&apos;s position
        </span>
      );
    case "no-vote":
      return (
        <span className="px-2 py-0.5 rounded bg-stone-700/8 text-stone-700 inline-flex items-center gap-1">
          <span aria-hidden>—</span> no recorded vote
        </span>
      );
    case "no-stated-position":
      return null;
  }
}


// Build the one-sentence story from a trail row. We render it as inline
// React children so entity names can be links.
function composeSentence(row: MoneyTrailRow): React.ReactNode {
  const donorLink = (
    <Link
      href={`/entity/${row.donor.id}`}
      className="underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
    >
      {row.donor.name}
    </Link>
  );
  const recipientLink = (
    <Link
      href={`/entity/${row.recipient.id}`}
      className="underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
    >
      {row.recipient.name}
    </Link>
  );
  const moneyText = (
    <span className="tabular-nums text-[#6B1A1A] font-medium">
      {fmtDollar(row.amount)}
    </span>
  );

  // Pick a verb based on donation type.
  const verb =
    row.donationType === "independent_expenditure"
      ? "spent"
      : "gave";
  const supportingOrTo =
    row.donationType === "independent_expenditure"
      ? " supporting "
      : " to ";

  // Base sentence.
  const moneyClause = (
    <>
      {donorLink} {verb} {moneyText}
      {supportingOrTo}
      {recipientLink}
    </>
  );

  // If we have an outcome leg, append it.
  if (row.outcome && row.donorPosition) {
    const positionVerb =
      row.donorPosition === "advocated_for" ? "advocates for" : "opposes";

    if (row.recipientVotePosition) {
      return (
        <>
          {moneyClause}, who voted{" "}
          <span className="font-medium">
            {row.recipientVotePosition}
          </span>{" "}
          on{" "}
          <Link
            href={`/bill/${row.outcome.id}`}
            className="italic underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
          >
            {row.outcome.title}
          </Link>{" "}
          — which {row.donor.name} {positionVerb}.
        </>
      );
    }

    return (
      <>
        {moneyClause}.{" "}
        <span className="text-[#3A3530]/80">
          {row.donor.name} {positionVerb}{" "}
        </span>
        <Link
          href={`/bill/${row.outcome.id}`}
          className="italic text-[#3A3530]/80 underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors"
        >
          {row.outcome.title}
        </Link>
        <span className="text-[#3A3530]/80">.</span>
      </>
    );
  }

  return <>{moneyClause}.</>;
}


// Roman numeral markers for the first ten rows; falls back to decimals after.
const numerals = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];


function fmtDollar(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}


function fmtDate(d: string): string {
  // Expecting YYYY-MM-DD. Render as "Mon YYYY".
  const m = d.match(/^(\d{4})-(\d{2})/);
  if (!m) return d;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[parseInt(m[2], 10) - 1]} ${m[1]}`;
}
