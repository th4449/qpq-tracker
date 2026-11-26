// src/app/methodology/page.tsx
// Index for the methodology notes. Linked from figures on the home page and
// from the newsroom, where readers are told where to look up how a number
// was produced and how to report an error.

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Methodology",
  description:
    "How the QPQ Tracker counts money, attributes it through PAC chains, scopes it to policy events, and handles corrections.",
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
        How we produce the figures on this site, and what they do and do not mean
      </p>

      <SectionHeading>What a tracked figure is</SectionHeading>
      <Para>
        Every dollar amount on this site is labeled by what it measures. A
        figure marked <em>tracked</em> sums eligible records stored for that
        entity. Coverage varies by source, entity and cycle. A tracked figure
        can differ from
        totals published by the FEC or OpenSecrets. Where an official total
        is available, it appears alongside the tracked figure as a
        cross-reference.
      </Para>
      <Para>
        Giver and recipient totals apply the same rules for memo lines,
        internal transfers, quarantined records, and superseded filings.
        Name-only matches are excluded on the side with uncertain identity.
        A verified recipient can still receive credit for a receipt whose
        contributor match is uncertain. A link that names both parties
        requires both matches. Archived records remain available for audit.
      </Para>
      <Para>
        Direct contributions, independent expenditures, electioneering
        communications, and lobbying client spend are counted separately and are never added together into a
        single unlabeled number. Independent expenditures spent <em>for</em> a
        candidate and those spent <em>against</em> one are likewise separate
        figures. Money spent against a candidate is never counted as giving to
        or receipts of that candidate. Where a page shows one figure per row
        (the leaderboard, the sector cards on the home page), each column is
        labelled with the single kind of money it contains.
      </Para>
      <Para>
        Tracked money is counted one hop at a time. When a firm gives to a
        super PAC and that super PAC spends, the sector total counts the firm&apos;s
        gift or the PAC&apos;s spending, not both. Party committees, candidate
        committees and joint-fundraising committees are never treated as
        members of an industry sector, whatever tags they inherited from their
        donors. Their outflows are transfers of other people&apos;s money.
      </Para>

      <SectionHeading>Federal and state rows</SectionHeading>
      <Para>
        The database holds FEC filings and itemized rows from a growing set of
        state campaign-finance systems (Texas, California, Illinois, Virginia,
        Georgia, Louisiana, Pennsylvania and others). A figure labelled
        <em> federal</em> uses FEC-sourced rows only. The home page&apos;s donor
        cards and its donor-concentration figure are federal. Leaderboard
        totals include state rows for the donors active in those states, and
        say so.
      </Para>
      <Para>
        The donor-concentration figure (&ldquo;share of tracked federal
        individual giving from the 25 largest donors&rdquo;) combines duplicate
        person records of one donor by name before ranking (&ldquo;GRIFFIN,
        KENNETH C.&rdquo; and &ldquo;Kenneth C. Griffin&rdquo; are one donor).
        The records themselves are not merged until a human has confirmed
        the match.
      </Para>

      <SectionHeading>Election outcomes</SectionHeading>
      <Para>
        Win/loss tallies count the distinct 2024 general-election candidates
        a sector gave to or spent independent expenditures in support of.
        Candidates the sector only opposed are never included. Only results
        whose row names the source the result was taken from count. The
        tallies are not shown on the site at present. On 2026-10-23 no row of
        the election-results table recorded a source for its result (the
        won/lost values were load defaults). Thus every such tally is zero by
        this rule. When shown, the number of candidates with a sourced result
        is stated beside the tally.
      </Para>

      <SectionHeading>Donor-position vote alignment</SectionHeading>
      <Para>
        Legislator profiles show a figure labelled <em>donor-position vote
        alignment</em> (formerly &ldquo;QPQ Score&rdquo;). It is computed
        from three inputs. The first is the set of tracked direct
        contributions to that legislator, with the entities that made them.
        Independent expenditures, including those spent against the
        legislator, are excluded: money spent about a candidate is not money
        given to them. The second is the positions those donors took on
        specific bills, recorded as{" "}
        <em>advocated_for</em> or <em>advocated_against</em> relationships
        that cite a source. Positions the ingest inferred from the donations
        themselves are excluded, since scoring a vote against a position
        derived from the same donation would be circular. The third is the
        legislator&apos;s yea/nay roll-call votes on those bills. The figure is
        the share of such votes that went the way the legislator&apos;s donors
        advocated.
      </Para>
      <Para>
        Two limits apply. The recorded positions are overwhelmingly
        &ldquo;for&rdquo; (about 99.7% of position rows on 2026-10-23). Thus
        the figure mostly measures how often a legislator voted yes on bills
        their donors supported. A legislator who votes yes on most bills will
        score high regardless of donors. And alignment is not quid pro quo.
        Donors tend to give to legislators who already agree with them, and
        the figure cannot distinguish that from influence. It describes the
        voting record beside the giving record. It does not show that the
        giving changed any vote.
      </Para>

      <SectionHeading>Detailed notes</SectionHeading>
      <ul className="list-disc pl-5 space-y-3 text-[14px] text-[#10132A] leading-relaxed mb-4">
        <li>
          <Link href="/methodology/chain-attribution" className="text-[#2563EB] hover:text-[#1A3656]">
            Chain attribution
          </Link>
          {" "}explains how money that passes through more than one PAC is
          apportioned from donor to candidate, and the difference between a
          modeled estimate and the smallest documented leg of a chain.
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
        inference tag. A small residue of early seed rows has neither. Those
        rows are being re-sourced or retired. Wikipedia is not used as a
        source.
        Editorial descriptions cite filings, government records, or
        established financial and investigative press. Survey figures on the
        home page cite the Pew Research Center report they come from.
        Donor-population figures cite OpenSecrets. Where this site has done
        arithmetic on OpenSecrets&apos; counts (the share of U.S. adults who gave
        $3,300 or more), the page says so.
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
