// src/components/home/RegulationsUnderReview.tsx
//
// Phase 5 P5-T1. Surfaces what's currently up for grabs in federal
// rulemaking. Two columns:
//   - Proposed rules under review (industry comment period open)
//   - Rules rolled back this cycle (deregulation pattern)
//
// Server component. Pulls data via getRegulationsUnderReview().

import Link from "next/link";
import type {
  CommenterSide,
  RegulationCard,
  RegulationsUnderReview,
} from "@/lib/queries/regulations-under-review";

// How each side reads on a chip. A lobbying filing or a comment does not
// say which way the entity leans, so those chips carry no + or − and name
// the act instead.
const SIDE_CHIP: Record<CommenterSide, { prefix: string; title: string; className: string }> = {
  supporting: { prefix: "+ ", title: "Supports the rule", className: "bg-emerald-700/10 text-emerald-800" },
  opposing: { prefix: "− ", title: "Opposes the rule", className: "bg-amber-700/10 text-amber-800" },
  lobbied: {
    prefix: "Lobbied on: ",
    title: "Filed lobbying reports on the rule. The filings do not say which way.",
    className: "bg-slate-700/10 text-slate-700",
  },
  commented: {
    prefix: "Commented: ",
    title: "Filed a comment on the rule. The record does not say which way.",
    className: "bg-slate-700/10 text-slate-700",
  },
};

type Props = { data: RegulationsUnderReview };

export function RegulationsUnderReview({ data }: Props) {
  const { proposed, rolledBack } = data;
  // Only render the section when we have something to show.
  if (proposed.length === 0 && rolledBack.length === 0) return null;

  return (
    <section
      aria-label="Regulations under review"
      className="px-4 sm:px-6 lg:px-8 py-16 sm:py-20"
      style={{ background: "#FAF6EC" }}
    >
      <div className="max-w-[1100px] mx-auto">
        <div className="mb-10 max-w-[720px]">
          <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-3">
            Open rulemakings
          </div>
          <h2
            className="text-[28px] sm:text-[36px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] font-display"
          >
            Rules under review and rules rolled back
          </h2>
          <p className="mt-4 text-[15px] leading-[1.6] text-[#3A3530]">
            Each comment period draws lobbyists, trade associations, and
            citizen groups. They argue for and against the rule. Below are
            the proposed rules with the most recorded positions. Beside them
            are the rules rolled back this cycle.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] font-semibold text-[#3A3530] mb-4">
              Proposed rules under review
            </div>
            <ul className="space-y-3">
              {proposed.length === 0 && (
                <li className="text-[13px] text-[#3A3530]/60 italic">
                  No proposed rules are on record right now.
                </li>
              )}
              {proposed.map((reg) => (
                <RegItem key={reg.id} reg={reg} variant="proposed" />
              ))}
            </ul>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] font-semibold text-[#3A3530] mb-4">
              Rolled back this cycle
            </div>
            <ul className="space-y-3">
              {rolledBack.length === 0 && (
                <li className="text-[13px] text-[#3A3530]/60 italic">
                  No withdrawn or repealed rules are on record right now.
                </li>
              )}
              {rolledBack.map((reg) => (
                <RegItem key={reg.id} reg={reg} variant="rolledBack" />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}


function RegItem({ reg, variant }: { reg: RegulationCard; variant: "proposed" | "rolledBack" }) {
  return (
    <li>
      <Link
        href={`/bill/${reg.id}`}
        prefetch={false}
        className="block group rounded-lg border border-[#8B2D1B]/12 bg-white px-4 py-3 hover:border-[#8B2D1B]/35 hover:shadow-sm transition-all"
      >
        <div className="flex items-baseline justify-between gap-3 mb-1.5">
          <h3 className="text-[14px] sm:text-[15px] leading-[1.3] text-[#1F1A17] group-hover:text-[#6B1A1A] transition-colors flex-1">
            {reg.title}
          </h3>
          <ActionChip ruleAction={reg.ruleAction} variant={variant} />
        </div>
        {(reg.agency || reg.commenterCount > 0) && (
          <div className="text-[10px] uppercase tracking-[0.1em] text-[#8B2D1B]/60 font-medium mb-2">
            {reg.agency && <span>{reg.agency}</span>}
            {reg.agency && reg.commenterCount > 0 && <span className="mx-1.5">·</span>}
            {reg.commenterCount > 0 && (
              <span>{reg.commenterCount} positions recorded</span>
            )}
          </div>
        )}
        {reg.topCommenters.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {reg.topCommenters.map((c) => {
              const chip = SIDE_CHIP[c.side];
              return (
                <span
                  key={c.entityId}
                  className={`text-[10px] px-1.5 py-0.5 rounded ${chip.className}`}
                  title={chip.title}
                >
                  {chip.prefix}
                  {c.entityName.length > 32 ? c.entityName.slice(0, 32) + "…" : c.entityName}
                </span>
              );
            })}
          </div>
        )}
      </Link>
    </li>
  );
}


function ActionChip({ ruleAction, variant }: { ruleAction: string | null; variant: "proposed" | "rolledBack" }) {
  // Pick label based on the rule action; fall back to the variant.
  const label =
    ruleAction === "withdrawn" ? "withdrawn" :
    ruleAction === "repealed" ? "repealed" :
    ruleAction === "amended" ? "amended" :
    ruleAction === "executive_action" ? "exec action" :
    variant === "rolledBack" ? "rolled back" :
    "proposed";

  const isRollback = label === "withdrawn" || label === "repealed" || label === "rolled back";
  return (
    <span
      className={`text-[9px] uppercase tracking-[0.12em] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
        isRollback
          ? "bg-amber-100 text-amber-900"
          : "bg-blue-100 text-blue-900"
      }`}
    >
      {label}
    </span>
  );
}
