// src/components/entity/CoalitionView.tsx
//
// Renders a "Coalition view" panel on entity profile pages when the
// entity is part of a multi-PAC operation. Coverage of these
// operations (AIPAC + UDP, Fairshake + DAJ + Protect Progress) treats
// the committees as one entity for top-line numbers — readers expect
// to see the combined figure even though our DB stores them separately.

import Link from "next/link";
import type { CoalitionStats } from "@/lib/queries/coalition";
import { formatUsd } from "@/lib/utils/money-labels";

export function CoalitionView({
  rootName,
  stats,
}: {
  rootName: string;
  stats: CoalitionStats;
}) {
  if (stats.members.length <= 1) return null;

  const otherMembers = stats.members.filter((m) => !m.is_self);
  const memberLinks = otherMembers.map((m) => (
    <Link
      key={m.id}
      href={`/entity/${m.id}`}
      className="text-[#2563EB] hover:text-[#1A3656] hover:underline"
    >
      {m.name}
    </Link>
  ));

  return (
    <section className="mt-4 border border-[#E4D9C8] bg-[#FBF6EC] rounded px-4 py-3">
      <h3 className="text-[11px] font-semibold text-[#3F2F18] uppercase tracking-[0.08em] mb-2">
        Coalition view
      </h3>
      <p className="text-[12px] text-[#5C4A2C] leading-relaxed mb-3">
        {rootName} operates as part of a multi-committee coalition with{" "}
        {memberLinks.reduce<React.ReactNode[]>((acc, link, i) => {
          if (i === 0) return [link];
          if (i === memberLinks.length - 1) return [...acc, " and ", link];
          return [...acc, ", ", link];
        }, [])}
        . Combined tracked totals across all coalition members below
        give the figure most public sources quote (Sludge, JNS, OpenSecrets).
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-[#E4D9C8]">
        <div>
          <p className="text-[10px] text-[#7A623E] uppercase tracking-wide mb-0.5">
            Combined tracked giving
          </p>
          <p
            className="text-[16px] font-mono text-[#3F2F18]"
            title="Sum of donations FROM all coalition members. Includes direct contributions and independent expenditures."
          >
            {formatUsd(stats.total_tracked_giving)}
          </p>
        </div>
        <div>
          <p className="text-[10px] text-[#7A623E] uppercase tracking-wide mb-0.5">
            Combined tracked receipts
          </p>
          <p
            className="text-[16px] font-mono text-[#3F2F18]"
            title="Sum of donations TO all coalition members. Excludes intra-coalition transfers."
          >
            {formatUsd(stats.total_tracked_receipts)}
          </p>
        </div>
        {stats.total_tracked_ie > 0 && (
          <div>
            <p className="text-[10px] text-[#7A623E] uppercase tracking-wide mb-0.5">
              Independent expenditures
            </p>
            <p
              className="text-[16px] font-mono text-[#7A1D1D]"
              title="Sum of independent expenditures by coalition members."
            >
              {formatUsd(stats.total_tracked_ie)}
            </p>
          </div>
        )}
        {stats.total_lobbying > 0 && (
          <div>
            <p className="text-[10px] text-[#7A623E] uppercase tracking-wide mb-0.5">
              Combined lobbying spend
            </p>
            <p
              className="text-[16px] font-mono text-[#3F2F18]"
              title="Sum of LDA lobbying client spend across coalition members."
            >
              {formatUsd(stats.total_lobbying)}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
