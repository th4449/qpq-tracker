// src/app/data-centers/findings/page.tsx
// Section 6 of the data center study (the findings: federal, Virginia, the
// fourteen other states, and the cross-state pattern), rendered on its own
// from docs/reports/QPQ-Data-Center-Study.md so a reader can go straight to
// what was found without the inventory and method sections around it.

import type { Metadata } from "next";
import Link from "next/link";
import study from "../../../../docs/reports/QPQ-Data-Center-Study.md";
import { StudyMarkdown } from "@/components/data-centers/StudyMarkdown";

export const metadata: Metadata = {
  title: "Data center money — the findings",
  description:
    "What the data center study found, state by state and in Washington: the utilities and hyperscalers that paid, the governors, legislators and commissioners who took it, and the exemptions, tariffs and vetoes that followed.",
};

function findingsSection(md: string): string {
  const start = md.indexOf("\n## 6. Findings");
  if (start < 0) return md;
  const end = md.indexOf("\n## 7.", start + 1);
  return md.slice(start + 1, end > 0 ? end : undefined);
}

export default function DataCenterFindingsPage() {
  const findings = findingsSection(study);
  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[#64748B]">
        <Link href="/data-centers" className="hover:text-[#2563EB]">&larr; Data centers: follow the money</Link>
        <Link href="/data-centers/report" className="hover:text-[#2563EB]">The full report</Link>
        <Link href="/newsroom/who-paid-for-the-data-centers" className="hover:text-[#2563EB]">Case study</Link>
      </div>

      <div className="mb-8">
        <p className="text-[10px] uppercase tracking-[0.16em] font-semibold text-[#8a6d3b] mb-2">Findings</p>
        <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[#10132A] mb-3 font-display">
          What the record shows, state by state
        </h1>
        <p className="text-[14.5px] leading-[1.7] text-[#475569] max-w-3xl">
          Section 6 of the study. Each state row names the payers and the amounts as filed, the politicians who received
          the money, the measure they voted on or signed, and the result. Money is reported by type (corporate treasury,
          PAC, executive) and never summed across types; every figure is checked against the filing system it came
          from, and the check is recorded in the report&rsquo;s verification log.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
          {[
            ["#s-6-1", "Federal"], ["#s-6-2", "Virginia"], ["#s-6-3", "Fourteen states"], ["#s-6-4", "The pattern"],
          ].map(([h, l]) => (
            <a key={h} href={h} className="px-3 py-1.5 rounded-full border border-[#D9DEE4] bg-white text-[#1A3656] hover:border-[#1A3656]">
              {l}
            </a>
          ))}
        </div>
      </div>

      <article className="bg-white border border-[#D9DEE4] rounded-lg p-6 sm:p-10 min-w-0">
        <StudyMarkdown source={findings} />
      </article>
    </div>
  );
}
