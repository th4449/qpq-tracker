// src/components/data-centers/StateNav.tsx
// The row of state buttons that takes a reader from any page of the data
// center study to a state's own page (/data-centers/texas). The national
// page, the findings, the report and each state page show it, so the
// seventeen pages are one click from each other.

import Link from "next/link";
import { STATE_NAMES, STATE_SLUGS } from "@/lib/data-centers";

const ORDER = Object.keys(STATE_SLUGS).sort((a, b) => STATE_NAMES[a].localeCompare(STATE_NAMES[b]));

export function StateNav({
  current,
  title = "Go to a state",
  sub = "Each state's page: who paid, who took it, and what the state decided, from its own filings.",
  className = "",
}: {
  /** The state code of the page being viewed, drawn as the active button. */
  current?: string;
  title?: string;
  sub?: string | null;
  className?: string;
}) {
  return (
    <nav aria-label="States in the data center study" className={`rounded-lg border border-[#D9DEE4] bg-white p-4 sm:p-5 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-3">
        <h2 className="text-[15px] font-semibold text-[#10132A]">{title}</h2>
        {sub && <p className="text-[12.5px] text-[#64748B]">{sub}</p>}
      </div>
      <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {ORDER.map((st) => {
          const active = st === current;
          return (
            <li key={st}>
              <Link
                href={`/data-centers/${STATE_SLUGS[st]}`}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "block text-center px-3 py-2 rounded-md bg-[#1A3656] text-white text-[13px] font-medium"
                    : "block text-center px-3 py-2 rounded-md border border-[#D9DEE4] bg-[#F8FAFC] text-[#1A3656] text-[13px] font-medium hover:bg-[#1A3656] hover:border-[#1A3656] hover:text-white transition-colors"
                }
              >
                {STATE_NAMES[st]}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 text-[12px] text-[#64748B]">
        Washington is covered on the{" "}
        <Link href="/data-centers#what-they-did" className="text-[#2563EB] hover:underline">national page</Link> and in{" "}
        <Link href="/data-centers/findings#s-6-1" className="text-[#2563EB] hover:underline">the findings</Link>.
      </div>
    </nav>
  );
}
