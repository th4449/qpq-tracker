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
        <table className="w-full text-[12.5px] leading-normal">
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
          figures were re-derived from the database on October 22, 2026. West Virginia joined the study on December
          7, 2026, after this article was published. The article&rsquo;s state counts are the 16 states the study
          covered on publication; the data center page carries the current count.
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

      <H2>The payer of record is usually the utility</H2>
      <p className={P}>
        The companies whose names are on the data centers give comparatively little to the politicians who decide their
        fate. Most of what they give is routed through trade groups, inaugural committees, caucus committees and
        landowners. The utility that will sell the power is the payer of record. Its money is large and direct.
      </p>
      <p className={P}>
        In Virginia, <L href="/entity/d16a74ba-38f5-4791-bed7-8584adf8590b">Dominion Energy</L> gave $33,720,558 to
        candidates and committees between 2023 and 2026, net of transfers between its own committees. Amazon, the
        largest data center operator in the state, gave $1,314,079 from its corporate treasury in the same years. The
        Data Center Coalition&rsquo;s PAC gave $397,500. The Amazon figure is VPAP&rsquo;s gross, which counts Amazon&rsquo;s $75,000 to that PAC; the live Virginia page leaves it out and shows $1,238,887. In Georgia, Georgia Power&rsquo;s treasury put $1,125,000 into
        Georgians First Leadership Committee, Gov. Brian Kemp&rsquo;s leadership committee. Its employee PAC gave
        another $509,400 across 547 gifts to Georgia candidates and committees. Texas bars corporate gifts to candidates. Most
        company money reaches them through PACs. Oncor&rsquo;s state PAC gave Gov. Greg Abbott $300,000. Two data center companies&rsquo;
        gifts to him, $525,000, are filed as from the companies. Oncor&rsquo;s chief executive, E. Allen Nye Jr., gave
        him $655,000 personally. California allows corporate giving. PG&amp;E gave $30,405,660 from its treasury in
        four years. That is more than Google ($14,393,499), Meta ($13,529,000), Edison International ($12,351,720) and
        Sempra ($10,101,786).
      </p>

      <Table
        caption="Direct giving by the payer of record, as filed in each state's system, 2023–2026 (Louisiana from 2015)"
        head={["State", "Payer", "Money type", "Amount", "Largest recipient"]}
        rows={[
          ["Virginia", "Dominion Energy", "Corporate, net of own-committee transfers", "$33,720,558", "Speaker Don Scott: $2,885,409 across his campaign and his Virginia Future Generations PAC"],
          ["California", "PG&E", "Corporate", "$30,405,660", "$13,575,000 to Californians for Resilient and Affordable Energy, the No on Steyer committee"],
          ["California", "Google", "Corporate", "$14,393,499", "$10,000,000 to California Leads"],
          ["California", "Meta", "Corporate", "$13,529,000", "$6,050,000 to California Leads"],
          ["Georgia", "Georgia Power", "Corporate", "$1,548,653", "Georgians First Leadership Committee (Gov. Kemp) $1,125,000: $25,000 in 2023 and 2024, $525,000 in 2025, $550,000 in 2026"],
          ["Louisiana", "Entergy (ENPAC)", "PAC, since 2015", "$1,440,441", "Public Service Commission and legislative candidates"],
          ["Texas", "Oncor Texas State PAC", "PAC", "$1,249,500", "Gov. Abbott $300,000"],
          ["Indiana", "Duke Energy Indiana", "Corporate", "$501,800", "House Republican Campaign Committee $100,000; Gov. Braun $30,000"],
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
        <b>Georgia.</b> HB 1192 would have suspended the state&rsquo;s data center sales-tax exemption for two years.
        It passed the House 96-71 and the Senate 29-22 in 2024. Gov. Kemp vetoed it on May 7, 2024. The exemption runs
        to 2031. Georgia Power&rsquo;s treasury had given his leadership committee $25,000 in each of 2023 and 2024.
        It gave $525,000 in 2025 and $550,000 in 2026. Troutman Pepper Locke, the utility&rsquo;s law firm, gave
        $15,000 through its PAC to each of three Public Service Commissioners: Echols, Fitz Johnson and Pridemore. All
        three voted on the certification of new gas generation for data center demand.
      </p>
      <p className={P}>
        <b>Texas.</b> Sen. Phil King authored SB 1015 (2023) and SB 6 (2025), the large-load interconnection law.
        Oncor&rsquo;s chief executive wrote him a $20,000 cheque nine days after SB 1015 was signed. A second $20,000
        cheque followed ten days after SB 6 was signed. Each came within ten days after the post-session fundraising
        moratorium lifted. The exemption SB 6 left in place is worth $1.3 billion a year by the Comptroller&rsquo;s
        estimate.
      </p>
      <p className={P}>
        <b>Louisiana.</b> HB 827 passed 83-4 and 35-0. It was signed as Act 730 on June 19, 2024. The law grants a
        20-year sales-and-use-tax rebate for Meta&rsquo;s Richland Parish campus, worth about $3.3 billion to Meta by
        one published estimate. On August 20, 2025, the Public Service Commission approved Entergy&rsquo;s gas plants for
        the site, 4-1. Entergy&rsquo;s PAC gave the governor $24,000 on September 15. Meta gave him $24,000 on October
        27, its first Louisiana gift since the rebate. Four days later it gave $76,000 to the Republican Party of
        Louisiana. Over the years in the file, the payer set as a
        whole (Entergy&rsquo;s PAC and treasury, Cleco, Bernhard Capital, Meta and the others in the study) had given
        commissioners Greene $70,500, Skrmetta $57,554 and Francis $47,500. Entergy&rsquo;s PAC alone gave them
        $20,000, $28,476 and $25,000.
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
          ["Gov. Brian Kemp (GA)", "Georgia Power corporate $1,125,000 to his leadership committee, 2023–2026", "Vetoed HB 1192, May 7, 2024", "Sales-tax exemption preserved through 2031"],
          ["Sen. Phil King (TX)", "Oncor PAC $30,000; Oncor CEO Allen Nye $40,000 in two post-signing cheques", "Authored SB 1015 (2023) and SB 6 (2025)", "Large-load regime; exemption kept, $1.3B/yr"],
          ["Gov. Jeff Landry (LA)", "Meta $24,000 and ENPAC $24,000 in 2025; $76,000 from the payer set since 2015", "Signed Act 730, June 19, 2024", "20-year rebate, about $3.3B to Meta"],
          ["Speaker Don Scott (VA)", "Dominion $2,885,409 to his campaign and PAC", "Controlled the House calendar for every data center bill, 2024–2026", "Exemption intact through 2035; cost-shift mechanism removed from SB 253"],
          ["Speaker Robert Rivas (CA)", "$182,200 from the payer set", "Presided over SB 57's passage without its tariff (2025) and the seven 2026 laws", "A stripped bill and a veto in 2025; seven cost and disclosure laws in 2026"],
          ["Sen. Louise Lucas (VA)", "Dominion $863,727", "Sponsored SB 253 on cost allocation; proposed ending the exemption in the Senate budget", "The counter-example: a major recipient who pushed to end the exemption"],
        ]}
      />

      <H2>Washington: two votes against, one order for</H2>
      <p className={P}>
        The federal money is mostly lobbying and super PAC money routed through affiliates. Almost none of it is
        corporate PAC giving to members. Lobbying filings that mention data centers run to several hundred million
        dollars of client spend since 2023 by the tracker&rsquo;s count. We are not publishing that total until it has
        been reconciled against the Senate&rsquo;s lobbying database. It is an upper bound in any case, since a
        filing&rsquo;s amount covers every issue on it. The U.S. Chamber of Commerce accounts for about a quarter of
        that count in 2025 and 2026.
      </p>
      <p className={P}>
        The industry&rsquo;s top federal ask of 2025, a moratorium on state AI laws, was struck from H.R. 1 by Sen.
        Marsha Blackburn&rsquo;s amendment, 99-1, on July 1, 2025. The House then passed the Ratepayer Protection Act,
        H.R. 9340, 417-3 on September 16, 2026. The bill codifies the industry-signed White House pledge as a standard
        states must &ldquo;consider.&rdquo; The Senate let it die when cloture failed 57-43 on September 30. The
        binding federal action came by executive order instead: EO 14365, signed December 11, 2025. In the 2025–26
        cycle, Rep. Brett Guthrie, the committee chair who moved H.R. 9340, had received $10,000 each from Google and
        Amazon and $10,000 each from the Dominion, AEP, Duke, Entergy, Vistra and Constellation PACs. Sen. Mark Warner
        of Virginia had received $51,000 from the same payer set. He voted against cloture and sponsored a data center
        tax-disclosure bill.
      </p>

      <H2>One policy, formulated nationally and executed locally</H2>
      <p className={P}>
        The 16 state fights follow one script. The ask list is the same everywhere, often in the same
        phrases: keep the sales-tax exemption; certify gas generation on data center demand; keep cost allocation
        inside the utility commission and out of statute; preserve by-right or fast-track siting; no moratorium. The
        carriers are the same too. The Data Center Coalition lobbied in at least eight states. It urged
        Georgia&rsquo;s veto and worked the conference committee on Indiana&rsquo;s local-payment clause. ALEC&rsquo;s model
        accord (August 2026) endorses &ldquo;cost responsibility&rdquo; and opposes bans. The White House enrolled 23
        Republican governors and 187 utilities in the industry&rsquo;s own voluntary pledge. And the venues were the
        ones with the least public attention: a House subcommittee in Richmond, a five-member commission in Atlanta, a
        four-to-one commission in Plaquemine, a lame-duck county board in Prince William.
      </p>
      <p className={P}>
        But voters pushed back, acting around their representatives. Georgia&rsquo;s PSC incumbents were removed at
        the ballot in November 2025. Prince William&rsquo;s board chair lost her primary seven months after she
        voted for the Digital Gateway plan. A court voided the three rezonings. Port Washington, Wisconsin, voted about two to one on April 7, 2026 for a
        rule that future tax-increment districts of $10 million or more need a public vote, after the city had
        approved one for a data center. The measure left that district in place. The three North Carolina Democrats who supplied
        the override votes on SB 266 lost their primaries in March 2026. Tucson rejected Project Blue 7-0 under public
        pressure. Arizona tightened its rules after Tucson. There, voters had moved first.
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
