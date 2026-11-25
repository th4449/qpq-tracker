// src/lib/newsroom/named-bill-lobbying.tsx
//
// "The Bills They Named" — an original Anti-Corruption Action case study on
// how members funded by a lobbying client's PAC voted on bills the client's
// own Lobbying Disclosure Act filings name by number.
//
// HELD. publishedAt is "HOLD" and this file is NOT registered in ARTICLES in
// ./index.ts. To publish: re-run the queries in
// docs/reports/QPQ-Named-Bill-Lobbying.md, update the figures and the "as of"
// date below, set publishedAt/republishedAt, then add it to ARTICLES.
//
// VERIFICATION. Every figure is taken from docs/reports/
// QPQ-Named-Bill-Lobbying.md (figures as of 2026-11-25), which keeps each
// query and the analysis scripts. Bill numbers are read from the filing text
// (lobbying_filings.specific_issues), not from bills_referenced. Roll-call
// questions, dates and results were read from the House Clerk and Senate
// roll-call XML. Contribution counts are tracked direct PAC contributions in
// the database (FEC Schedule B as loaded); they are not reconciled to
// committee totals, so no dollar figure is printed.

import Link from "next/link";
import type { NewsroomArticleMeta } from "./index";

export const namedBillLobbyingMeta: NewsroomArticleMeta = {
  slug: "named-bill-lobbying",
  title: "The Bills They Named",
  source: "Anti-Corruption Action",
  author: "Anti-Corruption Action",
  publishedAt: "HOLD",
  republishedAt: "HOLD",
  originalUrl: "https://www.purchasingpolicy.org/newsroom/named-bill-lobbying",
  summary:
    "A lobbying filing names the bill. A PAC report names the members paid. " +
    "A roll call names the votes. We joined the three for 50 lobbying clients " +
    "and 56 bills. Members funded by the client's PAC voted yea 5.2 points " +
    "more often than party colleagues it did not fund. But the same PACs show " +
    "a 3.0-point gap on bills their sponsors never named. Naming the bill " +
    "adds about two points, and the interval reaches zero.",
  licenseNote:
    "This is an original Quid Pro Quo (QPQ) Tracker case study by Anti-Corruption " +
    "Action, a 501(c)(3). Lobbying is lawful. Every contribution and vote " +
    "described is lawful and publicly disclosed. We allege no violation of law. " +
    "The figures are associations between public records. We do not claim that " +
    "any contribution caused any vote, and a lobbying filing does not say " +
    "whether the client wanted a bill passed or defeated.",
  hasAnalysis: false,
  original: true,
};

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

const P = "text-[14.5px] leading-[1.75] text-[#1F2937] mb-4";

function L({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-[#2563EB] underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]">
      {children}
    </Link>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[19px] leading-[1.3] font-semibold tracking-[-0.02em] text-[#10132A] mt-9 mb-3">{children}</h2>
  );
}

function Table({ head, rows, caption }: { head: string[]; rows: React.ReactNode[][]; caption?: string }) {
  return (
    <figure className="my-6">
      {caption && <figcaption className="text-[12px] font-semibold text-[#10132A] mb-2">{caption}</figcaption>}
      <div className="overflow-x-auto border border-[#D9DEE4] rounded-md bg-white">
        <table className="w-full text-[12.5px] leading-[1.5]">
          <thead className="bg-[#1A3656] text-white/85 text-left">
            <tr>
              {head.map((h) => (
                <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={i % 2 ? "bg-[#F8FAFC]" : "bg-white"}>
                {r.map((c, j) => (
                  <td key={j} className="px-3 py-2 align-top border-t border-[#E2E8F0] text-[#1F2937]">{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

const LDA = (uuid: string) => `https://lda.senate.gov/filings/public/filing/${uuid}/print/`;
const CLERK = (year: number, roll: string) => `https://clerk.house.gov/evs/${year}/roll${roll}.xml`;

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------

export function NamedBillLobbyingBody() {
  return (
    <div>
      <div className="border border-[#D9DEE4] bg-[#F8FAFC] rounded-md p-4 mb-6">
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-2">
          <b className="text-[#10132A]">What this measures.</b> Three public records, joined. The Senate&rsquo;s
          lobbying database gives the bill numbers a client wrote in its own filings. The FEC gives the direct
          contributions its PAC made to members of Congress. The House Clerk and the Senate give the votes. A member
          is &ldquo;funded&rdquo; if the client&rsquo;s PAC gave to the member&rsquo;s campaign before the vote, in
          that election cycle or the one before.
        </p>
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-0">
          <b className="text-[#10132A]">What it cannot show.</b> A filing names a bill. It does not say which way the
          client wanted the vote to go. So this study compares yea rates and never calls a vote for or against a
          client.
        </p>
      </div>

      <p className={P}>
        A lobbying report asks one plain question: which bills did you lobby on? Clients answer with bill numbers.
        Their PACs file a second report listing the members they paid. Congress records a third, the roll call. No
        public database sets the three side by side. This study does, for the 118th and 119th Congresses.
      </p>
      <p className={P}>
        The result is smaller than the premise suggests. Readers should take it as a measurement of how the system
        sorts money toward reliable votes, and not as evidence about any one member or company.
      </p>

      <H2>The headline, and the number beside it</H2>
      <p className={P}>
        50 clients named 56 bills that reached a final vote. On those bills, members funded by the naming
        client&rsquo;s PAC voted yea 5.2 points more often than members of the same party and chamber it did not fund.
        The 95% interval runs from 2.7 to 8.4 points.
      </p>
      <p className={P}>
        But run the same PACs against the same roll calls for clients that did not name the bill. The gap is 3.0
        points. PAC money goes to members who vote yea more often on whatever reaches final passage: incumbents,
        committee members, the governing coalition on must-pass bills.
      </p>
      <p className={P}>
        Thus the share of the gap tied to naming the bill is 2.2 points. Its interval runs from 0.1 to 5.2. Hold each
        member&rsquo;s usual yea rate fixed and it falls to 1.4 points, with an interval that starts at zero.
      </p>

      <Table
        caption="Yea-rate gap, funded minus unfunded members of the same party and chamber, in percentage points"
        head={["Votes included", "Client named the bill", "Client did not", "Difference", "95% interval"]}
        rows={[
          ["All 82 roll calls on 56 bills", "+5.2", "+3.0", "+2.2", "+0.1 to +5.2"],
          ["Members' usual yea rate held fixed", "+2.7", "+1.3", "+1.4", "0.0 to +3.2"],
          ["Near-unanimous votes removed", "+5.4", "+3.0", "+2.3", "-0.1 to +5.6"],
          ["Contested votes only", "+9.6", "+5.2", "+4.4", "+1.3 to +7.2"],
          ["Party-line votes only", "+1.3", "+0.7", "+0.6", "-0.2 to +2.3"],
          ["House and Senate leaders removed", "+5.2", "+3.0", "+2.2", "+0.1 to +5.1"],
        ]}
      />

      <p className={P}>
        The gap lives in bipartisan must-pass bills. It is 17.1 points on the 2024 defense authorization and 16.0 on
        the 2023 debt-limit law. On party-line votes it nearly vanishes. Party decides those votes, and no PAC list
        separates one Republican from another when all of them vote the same way.
      </p>

      <H2>The largest bill shows nothing</H2>
      <p className={P}>
        40 clients named <L href="/bill/e64fbed0-e803-4be5-b8e8-77058b775b54">H.R. 1</L>, the 2025 reconciliation law.
        It carries 16% of the weight in the estimate. The House agreed to the Senate text on July 3, 2025, by 218 to
        214 (<L href={CLERK(2025, "190")}>roll 190</L>). No Democrat voted yea. Among Republicans, 99.2% of funded
        member-votes were yea. So were 99.1% of unfunded ones.
      </p>

      <H2>Four cases</H2>
      <p className={P}>
        These are the widest gaps among 631 client-and-vote comparisons. With that many comparisons some wide gaps
        arise by chance. They show what the records look like in sequence. They are not proof of anything about the
        parties named.
      </p>
      <p className={P}>
        <b>A defense contractor and the defense bill.</b>{" "}
        <L href="/entity/7470d808-d9f8-405d-9631-9ec791255379">General Dynamics</L> filings name H.R. 2670, the{" "}
        <L href="/bill/dbcf1c3d-bd1f-4f0b-94ce-cec4121d0906">2024 defense authorization</L>, from{" "}
        <L href={LDA("1b298450-f253-476c-9a92-06aad5639485")}>Q2 2023</L>. Its{" "}
        <L href="/entity/51494442-58b6-40a0-a190-9d8ee716bab1">employee PAC</L> made 985 tracked contributions to 224
        House members who voted, between February 2021 and December 12, 2023. The House agreed to the conference
        report on December 14, 2023, by 310 to 118 (<L href={CLERK(2023, "723")}>roll 723</L>). Funded Democrats voted
        yea 90 of 92 times. Unfunded Democrats voted yea 73 of 116 times. Funded Republicans: 103 of 132. Unfunded
        Republicans: 44 of 88. PACs whose sponsors did not name the bill also show a gap on this vote, 11 points among
        Democrats and 13 among Republicans at the median.
      </p>
      <p className={P}>
        <b>AIPAC and the Israel supplemental.</b>{" "}
        <L href="/entity/a6421c1a-7f0f-450f-ac30-8b61d9699060">AIPAC</L>&rsquo;s{" "}
        <L href={LDA("57ccdb62-3b64-40ee-8869-7e9278995ffc")}>Q1 2024 filing</L> names{" "}
        <L href="/bill/4e6e5140-112b-4318-b6a3-3f772620450d">H.R. 7217</L>. Its{" "}
        <L href="/entity/3bd220d4-aa74-4708-a9dd-7123a791a290">PAC</L> made 1,584 tracked contributions to 321 House
        members who voted, between February 2022 and February 5, 2024. Earmarked pass-through lines are left out. The
        bill failed on February 6, 2024, by 250 to 180, short of the two-thirds it needed (
        <L href={CLERK(2024, "038")}>roll 38</L>). Funded Democrats voted yea 43 of 132 times. Unfunded Democrats: 3 of
        80. Funded Republicans: 185 of 189. Unfunded Republicans: 19 of 29.
      </p>
      <p className={P}>
        <b>Letter carriers and the Social Security Fairness Act.</b> The{" "}
        <L href="/entity/614c0b23-ed0d-4654-ba01-e0e8d4e2423c">National Rural Letter Carriers&rsquo; Association</L>{" "}
        names <L href="/bill/3f42d502-9722-478e-bd8b-6e4b7ad8602c">H.R. 82</L> from{" "}
        <L href={LDA("c09e9bdc-f8b3-42a8-8f7d-c7a8a52b7e6e")}>Q1 2023</L>. Its{" "}
        <L href="/entity/5fb5aaaf-69c8-48c4-bb06-58ba6141457c">PAC</L> made 204 tracked contributions to 105 House
        members who voted, between February 2023 and November 1, 2024. The House passed the bill on November 12, 2024,
        by 327 to 75 (<L href={CLERK(2024, "456")}>roll 456</L>). Funded Republicans voted yea 35 of 38 times. Unfunded
        Republicans: 101 of 169. Democrats voted yea almost without exception, funded or not.
      </p>
      <p className={P}>
        <b>A case that runs the other way.</b> The{" "}
        <L href="/entity/8a377fac-43bd-4c77-b24a-1751afb8ede1">American Medical Association</L> names{" "}
        <L href="/bill/69edf665-d26f-4308-b9fb-605ef3457cab">H.R. 5378</L>, the Lower Costs, More Transparency Act,
        from <L href={LDA("485d59a5-1ad5-4c63-856e-ab5478ac3336")}>Q3 2023</L>. Its{" "}
        <L href="/entity/392f5cc3-5d3b-42c3-aa7a-ebfbe32076e7">PAC</L> made 79 tracked contributions to 65 House
        members who voted, between December 2021 and November 20, 2023. The House passed the bill on December 11,
        2023, by 320 to 71 (<L href={CLERK(2023, "708")}>roll 708</L>). Funded Democrats voted yea 18 of 31 times.
        Unfunded Democrats: 136 of 154. Funded Republicans: 33 of 34. Unfunded Republicans: 133 of 172. The filing does
        not say which outcome the association sought. The two parties&rsquo; funded members moved in opposite
        directions.
      </p>

      <H2>What the pattern is</H2>
      <p className={P}>
        Across all 631 comparisons, funded members had the higher yea rate in 388 and the lower in 128. 54 clear a
        strict statistical test. 52 of those are positive. That lopsidedness is real. And most of it is there before a
        client names anything.
      </p>
      <p className={P}>
        The records fit a system in which PACs pay members who already vote to pass the large bills, and pay a little
        more precisely on the bills their sponsors lobby. The records fit equally well a system in which PACs pick
        members who already agree with them. These filings cannot tell the two apart. Nor can a filing that omits the
        client&rsquo;s position.
      </p>

      <H2>Method and limits</H2>
      <p className={P}>
        Bill numbers were read from the text of 53,909 filings for 2023 through 2026. 22,216 name at least one bill.
        Most named bills never reach a recorded vote: about 6% of filing-and-bill mentions reach a final roll call in
        our vote table. A mention counts only if the bill&rsquo;s title or common short name sits beside the number.
        The client must have named the bill in a filing covering the quarter of the vote or an earlier one.
      </p>
      <p className={P}>
        Votes are final votes on the bill itself: passage, a conference report, or agreeing to the other
        chamber&rsquo;s text. Cloture, procedural motions and amendments are left out. Each vote&rsquo;s question was
        read from the House Clerk or Senate record.
      </p>
      <p className={P}>
        Only 58 clients have a PAC our database can follow with enough contribution records to use. They are large
        trade associations, defense contractors, insurers and drug makers. The finding describes them and not lobbying
        clients in general. Contributions to leadership PACs are not counted. Independent expenditures are a different
        kind of money and are not counted as funding.
      </p>
      <p className={P}>
        Gaps compare members within one party, one chamber and one roll call, then pool. Intervals resample whole
        bills, since one member&rsquo;s vote is counted once for every client that named the bill. Figures are as of
        November 25, 2026. Lobbying and PAC giving are lawful, and nothing here shows that a contribution caused a
        vote.
      </p>
    </div>
  );
}
