// src/app/data-centers/report/page.tsx
// The full data center study, rendered from docs/reports/QPQ-Data-Center-Study.md.
// The Markdown is the document of record (it carries the verification log
// and the proofing passes); this page is its reading copy.

import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import study from "../../../../docs/reports/QPQ-Data-Center-Study.md";
import { StudyMarkdown } from "@/components/data-centers/StudyMarkdown";
import { StateNav } from "@/components/data-centers/StateNav";
import { publicReport } from "@/lib/study-public-copy";
import { JsonLd } from "@/components/seo/JsonLd";
import { DATA_CENTER_STUDY, breadcrumbs, dataCenterReportNode, graph, openGraphArticle } from "@/lib/seo";

const TITLE = "Who Paid for the Data Centers: the full report";
const DESCRIPTION =
  "The full QPQ Tracker study of data center political money: who paid, which politicians took it, and the bills, orders and votes that followed in 16 states and Washington, 2023 to 2026. With universe definitions, methods and a verification log. Published October 22, 2026.";

// The card image is defined one segment up (data-centers/opengraph-image.tsx)
// and would be lost by this page's own openGraph, so it is read from the
// resolved parent and passed through.
export async function generateMetadata(_props: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  const images = (await parent).openGraph?.images;
  return {
    title: TITLE,
    description: DESCRIPTION,
    keywords: [...DATA_CENTER_STUDY.keywords, "verification log", "methodology"],
    openGraph: openGraphArticle({
      title: TITLE,
      description:
        "The study of record: universe definitions, what the database holds, findings for Washington and 16 states, methods, and the verification log behind every figure.",
      publishedTime: DATA_CENTER_STUDY.published,
      modifiedTime: DATA_CENTER_STUDY.modified,
      images,
    }),
  };
}

const SECTIONS: { id: string; label: string }[] = [
  { id: "s-1", label: "1. The question" },
  { id: "s-3", label: "3. Universe definitions" },
  { id: "s-4", label: "4. What the database holds" },
  { id: "s-6", label: "6. Findings" },
  { id: "s-6-1", label: "6.1 Federal" },
  { id: "s-6-2", label: "6.2 Virginia" },
  { id: "s-6-3", label: "6.3 Fifteen more states" },
  { id: "s-6-4", label: "6.4 The cross-state pattern" },
  { id: "s-8", label: "8. Methodology and credibility rules" },
  { id: "s-11", label: "11. Verification log" },
];

export default function DataCenterReportPage() {
  return (
    <div className="max-w-6xl mx-auto">
      <JsonLd
        data={graph(
          dataCenterReportNode,
          breadcrumbs([
            ["QPQ Tracker", "/"],
            ["Who paid for the data centers", "/data-centers"],
            ["The full report", "/data-centers/report"],
          ]),
        )}
      />
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[#64748B]">
        <Link href="/data-centers" className="hover:text-[#2563EB]">&larr; Data centers: follow the money</Link>
        <Link href="/data-centers/findings" className="hover:text-[#2563EB]">Findings</Link>
        <Link href="/newsroom/who-paid-for-the-data-centers" className="hover:text-[#2563EB]">Case study</Link>
      </div>

      <StateNav className="mb-8" title="Read a state's page" sub="The report's figures for each state, with its recipients and measures, on the state's own page." />

      <div className="lg:grid lg:grid-cols-[220px_1fr] lg:gap-10">
        <aside className="hidden lg:block">
          <nav className="sticky top-6 text-[12.5px] leading-normal">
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
              Every figure is checked against the database and its primary record. Section 11 holds the verification log. The working notes behind the checks stay with the document of record and are not shown here.
            </span>
          </div>
          <StudyMarkdown source={publicReport(study)} />
        </article>
      </div>
    </div>
  );
}
