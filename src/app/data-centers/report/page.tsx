// src/app/data-centers/report/page.tsx
// The full data center study, rendered from docs/reports/QPQ-Data-Center-Study.md.
// The Markdown is the document of record (it carries the verification log
// and the proofing passes); this page is its reading copy.

import type { Metadata } from "next";
import Link from "next/link";
import study from "../../../../docs/reports/QPQ-Data-Center-Study.md";
import { StudyMarkdown } from "@/components/data-centers/StudyMarkdown";

export const metadata: Metadata = {
  title: "Who Paid for the Data Centers — the report",
  description:
    "The full PurchasingPolicy.org study of data center political money: who paid, which politicians took it, and the bills, orders and votes that followed in sixteen states and Washington. With methods and a verification log.",
};

const SECTIONS: { id: string; label: string }[] = [
  { id: "s-1", label: "1. The question" },
  { id: "s-3", label: "3. Universe definitions" },
  { id: "s-4", label: "4. What the database holds" },
  { id: "s-6", label: "6. Findings" },
  { id: "s-6-1", label: "6.1 Federal" },
  { id: "s-6-2", label: "6.2 Virginia" },
  { id: "s-6-3", label: "6.3 Fourteen more states" },
  { id: "s-6-4", label: "6.4 The cross-state pattern" },
  { id: "s-8", label: "8. Methodology and credibility rules" },
  { id: "s-11", label: "11. Verification log" },
  { id: "s-12", label: "12. Proofing passes" },
];

export default function DataCenterReportPage() {
  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[#64748B]">
        <Link href="/data-centers" className="hover:text-[#2563EB]">&larr; Data centers: follow the money</Link>
        <Link href="/data-centers/findings" className="hover:text-[#2563EB]">Findings</Link>
        <Link href="/newsroom/who-paid-for-the-data-centers" className="hover:text-[#2563EB]">Case study</Link>
        <a
          href="https://github.com/th4449/qpq-tracker/blob/main/docs/reports/QPQ-Data-Center-Study.md"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-[#2563EB]"
        >
          Source document on GitHub
        </a>
      </div>

      <div className="lg:grid lg:grid-cols-[220px_1fr] lg:gap-10">
        <aside className="hidden lg:block">
          <nav className="sticky top-6 text-[12.5px] leading-[1.5]">
            <div className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8] font-medium mb-2">In this report</div>
            <ul className="space-y-1.5 border-l border-[#E2E8F0]">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="block pl-3 -ml-px border-l border-transparent text-[#475569] hover:text-[#10132A] hover:border-[#1A3656]">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <article className="bg-white border border-[#D9DEE4] rounded-lg p-6 sm:p-10 min-w-0">
          <div className="mb-6 flex flex-wrap items-center gap-2">
            <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-[#FDF6EC] text-[#8a6d3b] border border-[#E5D5B8]">
              QPQ Tracker study
            </span>
            <span className="text-[11px] text-[#94A3B8]">
              Every figure is checked against the database and its primary record; the verification log is sections 11 and 12.
            </span>
          </div>
          <StudyMarkdown source={study} />
        </article>
      </div>
    </div>
  );
}
