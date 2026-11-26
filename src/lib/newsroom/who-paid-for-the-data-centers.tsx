// src/lib/newsroom/who-paid-for-the-data-centers.tsx
//
// "Who Paid for the Data Centers" — an original Anti-Corruption Action case
// study drawn from the QPQ data center study (docs/reports/
// QPQ-Data-Center-Study.md), published 2026-10-22.
//
// VERIFICATION. Every figure below is taken from the study, where it is
// checked against the filing system it came from (sixteen state campaign
// finance systems, VPAP, the FEC, the Senate LDA database, the legislatures'
// roll-call records) and recorded in the study's verification log (sections
// 11 and 12). The study's figures were re-derived from the database on
// 2026-10-22; this article was written from that proofed text. Dollar
// figures are the money type the study assigns them (corporate treasury, PAC,
// executive) and are not summed across types. Live, per-politician and
// per-state figures are on /data-centers; this article's figures are pinned
// to the study's text, like the other case studies in this folder.

import Link from "next/link";
import type { NewsroomArticleMeta } from "./index";

export const whoPaidForTheDataCentersMeta: NewsroomArticleMeta = {
  slug: "who-paid-for-the-data-centers",
  title: "Who Paid for the Data Centers",
  source: "Anti-Corruption Action",
  author: "Anti-Corruption Action",
  publishedAt: "2026-10-22",
  republishedAt: "2026-10-22",
  originalUrl: "https://www.purchasingpolicy.org/newsroom/who-paid-for-the-data-centers",
  summary:
    "The data center boom was sold as private investment. But the political " +
    "money behind it is a public record: the utilities that will build the " +
    "plants, the hyperscalers that will fill them, and the governors, " +
    "legislative leaders and utility commissioners they paid. The sales-tax " +
    "exemptions, gas plants and cost-allocation rules followed in 16 states " +
    "and Washington. This case study reads the filings side by side with the " +
    "votes.",
  licenseNote:
    "This is an original Quid Pro Quo (QPQ) Tracker case study by Anti-Corruption " +
    "Action, a 501(c)(3). Every contribution, vote and order described is " +
    "lawful and publicly disclosed. We allege no violation of law. We do not " +
    "claim that any contribution caused any decision. The record shows what " +
    "was paid and what was decided.",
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

const STUDY = "/data-centers/report";

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------

export function WhoPaidForTheDataCentersBody() {
  return (
    <div>
      <p className="text-[13px] italic text-[#64748B] mb-5">
        A case study from the QPQ data center study. The live, state-by-state figures, with every politician and
        every vote, are on <L href="/data-centers">the data center page</L>. The full report and its verification
        log are <L href={STUDY}>here</L>.
      </p>

      <div className="border border-[#D9DEE4] bg-[#F8FAFC] rounded-md p-4 mb-6">
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-2">
          <b className="text-[#10132A]">Verification.</b> Every dollar figure in this article comes from the study.
          The study checks each one against the filing system it came from: 16 state campaign finance systems and the
          Virginia Public Access Project for state money, the FEC for federal PACs and super PACs, the Senate lobbying
          database for client spend, and the legislatures&rsquo; own roll-call records for votes. The study&rsquo;s
          figures were re-derived from the database on October 22, 2026.
        </p>
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-0">
          <b className="text-[#10132A]">What the figures are.</b> &ldquo;Corporate&rdquo; money comes from a
          company&rsquo;s own treasury, in the states that allow it. &ldquo;PAC&rdquo; money comes from the
          company&rsquo;s employee committee.
          Executives&rsquo; personal cheques, super PAC spending, 527 transfers and lobbying are counted separately and
          never added to those. Transfers between a politician&rsquo;s own committees are left out everywhere.
        </p>
      </div>

      <p className={P}>
        The data center boom arrived in state capitals as a question about electricity. Who builds the plants? Who pays
        for the wires? Who is left holding the bill if the load never comes? The answers became law and utility
        commission orders between 2023 and 2026, in 16 states and, twice, on the floor of Congress. The money that moved
        alongside those decisions is a public record. This case study sets it out next to the decisions. Readers should
        look at the system those records describe, not at any single cheque.
      </p>

      <H2>Tracked political contributions</H2>
      <p className={P}>
        The selected state filings cover all-issue giving by the payers in the study. Virginia&rsquo;s tracked figures
        include $33,720,558 from Dominion, $1,238,887 from Amazon and $397,500 from the Data Center Coalition PAC.
        Earlier report totals are listed in the <L href="/data-centers/report">November 26 reconciliation</L>.
        California&rsquo;s disclosure agency lists $13,575,000 from PG&amp;E to the committee opposing Tom Steyer.
        The political contribution inventory and evidence of activity on specific data center decisions have separate scopes.
      </p>

      <Table
        caption="Selected all-issue contributions, 2023–2026 except where marked"
        head={["State", "Payer", "Money type", "Amount", "Largest recipient"]}
        rows={[
          ["Virginia", "Dominion Energy", "Corporate, net of own-committee transfers", "$33,720,558", "Speaker Don Scott: $2,885,409 across his campaign and his Virginia Future Generations PAC"],
          ["California", "PG&E", "Corporate", "$30,405,660", "$13,575,000 to Californians for Resilient and Affordable Energy, the No on Steyer committee"],
          ["California", "Google", "Corporate", "$14,393,499", "$10,000,000 to California Leads"],
          ["California", "Meta", "Corporate", "$13,529,000", "$6,050,000 to California Leads"],
          ["Louisiana", "Entergy (ENPAC)", "PAC, since 2015", "$1,440,441", "Public Service Commission and legislative candidates"],

          ["Indiana", "Duke Energy Indiana", "Corporate", "$501,800", "House Republican Campaign Committee $100,000; Gov. Braun $30,000"],
          ["Texas", "Oncor Texas State PAC", "PAC", "$300,000", "Gov. Abbott"],
          ["Ohio", "AEP federal PAC", "PAC", "$257,274", "55 Ohio committees; Senate President Rob McColley $29,500"],
        ]}
      />

      <H2>Who decided</H2>
      <p className={P}>
        Whoever held the gavel made the decisions: a governor with a veto, a legislative leader who controls the
        calendar, a committee chair, a five-member utility commission. And the money reached those people in
        particular.
      </p>
      <p className={P}>
        <b>Georgia.</b> HB 1192 would have paused new sales-tax exemption certificates for two years.
        Gov. Kemp vetoed it on May 7, 2024. The Georgia Power family&rsquo;s filings include payments to his
        leadership committee, with treasury and PAC attribution still under review. The PSC later certified a
        <L href="https://www.sec.gov/Archives/edgar/data/1004155/000009212226000006/R53.htm">9,885 MW supply portfolio</L>
        {" "}for projected system demand, including data centers.
      </p>
      <p className={P}>
        <b>Texas.</b> Sen. Phil King authored SB 1015 (2023) and SB 6 (2025), the large-load interconnection law.
        Oncor&rsquo;s chief executive wrote him a $20,000 cheque nine days after SB 1015 was signed. A second $20,000
        cheque followed ten days after SB 6 was signed. Each came within ten days after the post-session fundraising
        moratorium lifted. The exemption SB 6 left in place is worth $1.3 billion a year by the Comptroller&rsquo;s
        estimate.
      </p>
      <p className={P}>
        <b>Louisiana.</b> In June 2024 the governor signed <L href="https://www.legis.la.gov/legis/ViewDocument.aspx?d=1387051">Act 730</L>,
        which created a rebate program with an initial 20-year eligibility term under an agreement.
        A published $3.3 billion estimate models assumed hardware spending and tax rates. A project agreement and
        realized rebates remain unverified. The Public Service Commission
        {" "}<L href="https://lpscpubvalence.lpsc.louisiana.gov/portal/PSC/DocumentDetails?documentId=176967">approved the Hyperion settlement</L>
        {" "}August 20, 2025. Meta subsequently gave $24,000 to Gov. Landry on October 27 and $76,000 to the state Republican Party on October 31.
      </p>
      <p className={P}>
        <b>Virginia.</b> Dominion&rsquo;s largest recipients were the people who controlled the outcome of every
        data center bill. Speaker Don Scott received $2,885,409. Attorney General Jason Miyares received $1,445,965,
        the utility&rsquo;s largest gift to one race. Senate Majority Leader Scott Surovell received $940,000,
        including six $100,000 cheques. Senate Finance chair Louise Lucas received $863,727. In 2025 the one bill with
        teeth that reached the governor, HB 1601 on site assessments, was vetoed. SB 960 on cost allocation died in
        conference. In 2026, SB 253 and HB 1393 were signed on May 14. The governor&rsquo;s amendments had removed their
        explicit cost-shift mechanism. The sales-tax exemption stands through 2035. But Lucas is the counter-example.
        Dominion&rsquo;s third-largest Senate recipient, after Sen. Mamie Locke ($1,350,000) and Surovell, chairs the
        Finance committee, whose 2026 budget proposed ending the exemption.
      </p>
      <p className={P}>
        <b>California.</b> SB 57 (2025) passed only after Assembly Appropriations removed its data center tariff.
        PG&amp;E then dropped its opposition. The bill was signed on October 11, 2025, the same day AB 93, a water-use
        reporting bill, was vetoed. The payer set had given Speaker Robert Rivas $182,200, Assembly Utilities and
        Energy chair Cottie Petrie-Norris $173,200 and Gov. Newsom $155,000. A year later the direction changed. On
        September 21, 2026, the governor signed seven data center bills on cost-shift tariffs, water and energy
        disclosure, with no CEQA exemptions.
      </p>

      <Table
        caption="Gatekeepers, the money they took from the payer set, and what they decided"
        head={["Who", "From the payer set", "Decision", "Result"]}
        rows={[
          ["Gov. Brian Kemp (GA)", "Georgia Power family giving to the leadership committee; treasury/PAC attribution unresolved", "Vetoed HB 1192, May 7, 2024", "Proposed pause on new certificates did not take effect"],
          ["Sen. Phil King (TX)", "Oncor PAC $30,000; Oncor CEO Allen Nye $40,000 in two post-signing cheques", "Authored SB 1015 (2023) and SB 6 (2025)", "Large-load regime; exemption kept, $1.3B/yr"],
          ["Gov. Jeff Landry (LA)", "Meta $24,000; ENPAC $24,000; $76,000 from the payer set in all", "Signed Act 730, June 19, 2024", "Rebate program with an initial 20-year term; realized project benefit unknown"],
          ["Speaker Don Scott (VA)", "Dominion $2,885,409 to his campaign and PAC", "Controlled the House calendar for every data center bill, 2024–2026", "Exemption intact through 2035; cost-shift mechanism removed from SB 253"],
          ["Speaker Robert Rivas (CA)", "$182,200 from the payer set", "Presided over SB 57's passage without its tariff (2025) and the seven 2026 laws", "A stripped bill and a veto in 2025; seven cost and disclosure laws in 2026"],
          ["Sen. Louise Lucas (VA)", "Dominion $863,727", "Sponsored SB 253 on cost allocation; proposed ending the exemption in the Senate budget", "The counter-example: a major recipient who pushed to end the exemption"],
        ]}
      />

      <H2>Washington: amendment, passage and cloture</H2>
      <p className={P}>
        The November audit counted 456 lobbying filings mentioning data centers and $334.4 million in
        whole-filing client amounts across all issues. Corporate PAC gifts, affiliate transfers and
        independent expenditures are separate records.
      </p>
      <p className={P}>
        The Senate adopted Blackburn Amendment 2814 to H.R. 1, 99–1, on July 1, 2025. The House passed
        <L href="https://www.congress.gov/bill/119th-congress/house-bill/9340/all-actions"> H.R. 9340</L>
        {" "}417–3 on September 16, 2026. On September 30 cloture on the motion to proceed failed 57–43,
        and the motion was withdrawn. The Senate passed a separate
        <L href="https://www.congress.gov/bill/119th-congress/house-bill/2347/all-actions"> H.R. 2347 substitute</L>
        {" "}62–33 on November 19 and sent its message to the House on November 24. As reviewed November 26,
        neither proposal had become law. In the 2025–26
        cycle, Rep. Brett Guthrie, the committee chair who moved H.R. 9340, had received $10,000 each from Google and
        Amazon and $10,000 each from the Dominion, AEP, Duke, Entergy, Vistra and Constellation PACs. Sen. Mark Warner
        of Virginia had received $51,000 from the same payer set. He voted against cloture and sponsored a data center
        tax-disclosure bill.
      </p>

      <H2>Selected policy positions and outcomes</H2>
      <p className={P}>
        The Data Center Coalition documented its support for Georgia&rsquo;s veto. Its public positions
        and the White House&rsquo;s voluntary pledge are separate from the donation totals.
        Policy outcomes vary by jurisdiction and instrument.
      </p>
      <p className={P}>
        Georgia&rsquo;s PSC incumbents were removed at
        the ballot in November 2025. Prince William&rsquo;s board chair lost her primary seven months after she
        voted for the Digital Gateway plan. A court voided the three rezonings. Port Washington, Wisconsin, voted about two to one on April 7, 2026 for a
        rule that future tax-increment districts of $10 million or more need a public vote, after the city had
        approved one for a data center. The measure left that district in place. The three North Carolina Democrats who supplied
        the override votes on SB 266 lost their primaries in March 2026. Tucson rejected Project Blue 7-0 in the recorded vote. Arizona later paused new exemption applications. Pennsylvania&rsquo;s governor did so by executive order in August
        2026.
      </p>

      <H2>Sources and limits</H2>
      <p className={P}>
        Every item here is a public record: a contribution on a state filing, a roll-call vote, a veto message, a
        commission order. The record shows who paid, who decided and what was decided. The study states its limits in
        its methodology section. Its verification log records every check it ran. The database behind it is open. Each
        politician named here has a page listing every contribution.{" "}
        <L href="/data-centers">The data center page</L> walks through the payers, the recipients, the votes and the
        orders state by state. Its figures are recomputed from the loaded rows each night. The subject of this study
        is a system that Americans need to understand as lawful corruption, and all of it is on file.
      </p>
    </div>
  );
}
