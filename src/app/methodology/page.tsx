// src/app/methodology/page.tsx
// Index for the methodology notes. Linked from figures on the home page and
// from the newsroom, where readers are told where to look up how a number
// was produced and how to report an error.

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Methodology",
  description:
    "How PurchasingPolicy.org counts money, attributes it through PAC chains, scopes it to policy events, and handles corrections.",
};

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mt-12 mb-4 border-b border-[#D9DEE4] pb-2">
      {children}
    </h2>
  );
}

function Para({ children }: { children: React.ReactNode }) {
  return <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">{children}</p>;
}

export default function MethodologyIndexPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">Methodology</h1>
      <p className="text-[13px] text-[#64748B] mb-8">
        How the figures on this site are produced, and what they do and do not mean
      </p>

      <SectionHeading>What a tracked figure is</SectionHeading>
      <Para>
        Every dollar amount on this site is labeled by what it measures. A
        figure marked <em>tracked</em> is the sum of the itemized filings that
        have been ingested into this database for that entity, deduplicated
        for amended filings. Coverage varies by entity and by cycle, so a
        tracked total is a floor, not a full-cycle figure, and it will differ
        from totals published by the FEC or OpenSecrets. Where an official
        total is available it is shown alongside the tracked figure as a
        cross-reference.
      </Para>
      <Para>
        Direct contributions, independent expenditures, and lobbying client
        spend are counted separately and are never added together into a
        single unlabeled number.
      </Para>

      <SectionHeading>Detailed notes</SectionHeading>
      <ul className="list-disc pl-5 space-y-3 text-[14px] text-[#10132A] leading-relaxed mb-4">
        <li>
          <Link href="/methodology/chain-attribution" className="text-[#2563EB] hover:text-[#1A3656]">
            Chain attribution
          </Link>
          {" "}explains how money that passes through more than one PAC is
          apportioned from donor to candidate, and the difference between a
          modeled estimate and a documented floor.
        </li>
        <li>
          <Link href="/methodology/policy-spending" className="text-[#2563EB] hover:text-[#1A3656]">
            Policy events and spending
          </Link>
          {" "}explains how political spending is scoped to a specific
          rulemaking, vote, or enforcement action, and the limits of that
          method.
        </li>
        <li>
          <Link href="/about" className="text-[#2563EB] hover:text-[#1A3656]">
            Data sources
          </Link>
          {" "}lists every source the ingestion pipelines draw on, with the
          terms and attribution each requires.
        </li>
      </ul>

      <SectionHeading>Sources and citations</SectionHeading>
      <Para>
        Every relationship in the database carries either a link to the
        transactional record it was drawn from or an explicit editorial
        inference tag. Wikipedia is not used as a source. Editorial
        descriptions cite filings, government records, or established
        financial and investigative press.
      </Para>

      <SectionHeading>Corrections</SectionHeading>
      <Para>
        If a figure, relationship, or description on this site is wrong,
        write to{" "}
        <a href="mailto:kristofer@anticorruptionaction.org" className="text-[#2563EB] hover:text-[#1A3656]">
          kristofer@anticorruptionaction.org
        </a>{" "}
        with the page address and, where possible, a link to the primary
        record. Corrections are made in the database rather than in the
        page text, so the fix appears everywhere the record is shown.
      </Para>
    </div>
  );
}
