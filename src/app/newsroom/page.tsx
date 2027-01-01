// src/app/newsroom/page.tsx
// Newsroom index — original Anti-Corruption Action case studies
// (meta.original) and republished journalism from partner outlets, each
// paired (where our data supports it) with a QPQ Tracker companion
// analysis that follows the same money one layer deeper. Copy, badge and
// byline branch on meta.original: an original must not read as republished.

import type { Metadata } from "next";
import Link from "next/link";
import { getAllNewsroomArticles } from "@/lib/newsroom";

export const metadata: Metadata = {
  title: "Newsroom",
  description:
    "Original case studies and republished money-in-politics journalism, paired with QPQ Tracker companion analysis drawn from itemized FEC receipts, IRS grant records, and lobbying disclosures.",
};

export default function NewsroomPage() {
  const articles = getAllNewsroomArticles();

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-2">
          Newsroom
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl leading-relaxed">
          Original Anti-Corruption Action case studies, alongside reporting
          from nonprofit newsrooms we republish with permission. Where our
          data supports it, we pair a story with our own companion analysis.
          We follow the committees and donors it names one layer further
          back, through the itemized FEC receipts, IRS grant filings, and
          lobbying disclosures in our database.
        </p>
      </div>

      <div className="space-y-5">
        {articles.map(({ meta }) => (
          <Link
            key={meta.slug}
            href={`/newsroom/${meta.slug}`}
            className="group block bg-white border border-[#D9DEE4] rounded-lg overflow-hidden hover:shadow-md transition-shadow"
          >
            <div className="h-1.5 bg-[#0EA5E9]" />
            <div className="p-5">
              <div className="flex items-center gap-2 mb-2">
                {meta.original ? (
                  <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-[#FDF6EC] text-[#8a6d3b] border border-[#E5D5B8]">
                    QPQ Tracker case study
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-[#E0F2FE] text-[#0369A1]">
                    {meta.source}
                  </span>
                )}
                {meta.hasAnalysis && (
                  <span className="text-[10px] px-2 py-0.5 rounded uppercase tracking-wide font-medium bg-[#EEF2FF] text-[#4F46E5]">
                    + QPQ Tracker analysis
                  </span>
                )}
                <span className="text-[10px] text-[#94A3B8]">
                  {new Date(meta.publishedAt + "T12:00:00Z").toLocaleDateString(
                    "en-US",
                    { month: "long", day: "numeric", year: "numeric" }
                  )}
                </span>
              </div>
              <h2 className="text-[16px] font-normal text-[#10132A] mb-1 group-hover:text-[#2563EB] transition-colors">
                {meta.title}
              </h2>
              <p className="text-[12px] text-[#94A3B8] mt-2 leading-relaxed">
                {meta.summary}
              </p>
              {meta.updatedAt && (
                <p className="text-[12px] text-[#64748B] mt-2">
                  Our analysis was updated{" "}
                  {new Date(meta.updatedAt + "T12:00:00Z").toLocaleDateString(
                    "en-US",
                    { month: "long", day: "numeric", year: "numeric" }
                  )}
                  .
                </p>
              )}
              <p className="text-[11px] text-[#CBD5E1] mt-3">
                {meta.original ? (
                  <>By {meta.author}</>
                ) : (
                  <>By {meta.author}, {meta.source}</>
                )}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
