// src/lib/investigations.ts
// Curated investigation paths — story trails that walk users through a
// documented money flow step by step. Each path is a sequence of "stops"
// (entities, donations, outcomes) with editorial context explaining what
// the record shows at each connection.
//
// These are maintained as code (not database) because they represent
// editorial choices about which stories to highlight. New paths can be
// added here without a migration.
//
// Accuracy rules (docs/ENGINEERING.md "Credibility invariants"; audit of
// 2026-10-22, finding 19):
//   * Every `amount` is reconciled to a query against this database and the
//     narrative says what the figure measures (direct giving, IE support,
//     IE oppose, LDA lobbying, contracts). Figures the database does not
//     hold are not stated as numbers.
//   * Every stop carries either `sources` (a URL the claim rests on) or
//     `editorial: true`, which renders as an editorial-context mark.
//   * No causal verbs. The record shows who gave, who spent for or against
//     whom, and what was voted or enacted, with dates; it does not show
//     that one caused the other.
// The DB figures below were read on 2026-10-22 (see the per-stop notes).

export type InvestigationStop = {
  // The entity or outcome UUID to highlight at this stop
  entityId: string;
  // Editorial headline for this stop (what the record shows here)
  headline: string;
  // 1-3 sentence explanation of the significance
  narrative: string;
  // Optional — if this stop connects to the next via a specific relationship
  connectionType?: string;
  // Optional — dollar amount to highlight at this stop. Must match a query
  // against this database; `amountLabel` says what it measures.
  amount?: number;
  amountLabel?: string;
  // Where the stop's claims come from. A stop with no `sources` must be
  // marked `editorial`.
  sources?: { label: string; url: string }[];
  // True when the stop is editorial context rather than a sourced record.
  editorial?: boolean;
};

export type Investigation = {
  slug: string;
  title: string;
  subtitle: string;
  // Short description shown on the card (2-3 sentences)
  description: string;
  // Which sector this investigation belongs to
  sector: string;
  // Accent color for the investigation card
  accentColor: string;
  // The ordered stops in the investigation
  stops: InvestigationStop[];
  // Sources for the narrative claims
  sources: { label: string; url: string }[];
};

const FEC_COMMITTEE = (id: string, cycle = 2024) =>
  `https://www.fec.gov/data/committee/${id}/?cycle=${cycle}`;
const FEC_IE = (candidateName: string) =>
  `https://www.fec.gov/data/independent-expenditures/?q_spender=${encodeURIComponent(candidateName)}&cycle=2024`;

// ---------------------------------------------------------------------------
// Curated investigations
// ---------------------------------------------------------------------------

export const INVESTIGATIONS: Investigation[] = [
  {
    slug: "fairshake-crypto-congress",
    title: "Fairshake PAC and the 2024 Elections",
    subtitle: "Crypto-industry money, the races it was spent in, and the vote that followed",
    description:
      "In the 2024 cycle the crypto super PAC Fairshake took in $218.5M across the 71 contributions tracked here, led by Coinbase ($68.5M), Ripple Labs ($45.0M) and the Andreessen Horowitz founders ($33.5M each). Follow the FEC-reported money from Coinbase and Ripple through Fairshake and its two affiliates to specific races, then to the House vote on FIT21 on May 22, 2024.",
    sector: "crypto",
    accentColor: "#F59E0B",
    stops: [
      {
        entityId: "70e92255-099b-4a50-bdcb-fe6ba580af87",
        headline: "Coinbase is Fairshake's largest tracked contributor",
        // DB 2026-10-22: donor 70e92255 -> recipient 3cdf9a85: 4 rows, $68,499,995,
        // 2023-11-03 to 2024-12-20; all 2024-cycle giving by Coinbase: 12 rows, $75,499,995.
        narrative:
          "Coinbase, the largest U.S. crypto exchange, gave $68.5M to Fairshake in four contributions between November 2023 and December 2024, and $75.5M in federal political giving overall in the 2024 cycle as tracked here. During the same period the company was defending an SEC enforcement action over unregistered securities.",
        amount: 68499995,
        amountLabel: "tracked direct giving to Fairshake, 4 contributions, 2023-11-03 to 2024-12-20",
        sources: [
          { label: "FEC — Fairshake (C00835959) receipts, 2024 cycle", url: FEC_COMMITTEE("C00835959") },
          { label: "SEC v. Coinbase complaint (June 2023)", url: "https://www.sec.gov/newsroom/press-releases/2023-102" },
        ],
      },
      {
        entityId: "33c5bea4-c65c-4cfd-b5bb-a85c90028a18",
        headline: "Ripple Labs gives to both Fairshake affiliates",
        // DB: 33c5bea4 -> Protect Progress $1,500,000 (2023-12-15); -> Defend American Jobs $1,500,000 (2023-12-15).
        narrative:
          "Ripple Labs, then in its own multi-year SEC lawsuit, gave $1.5M each to Fairshake's two affiliated committees, Protect Progress and Defend American Jobs, on December 15, 2023. Both affiliates spend in the primaries and general-election races the main PAC does not.",
        amount: 3000000,
        amountLabel: "tracked direct giving to Protect Progress and Defend American Jobs, 2 contributions, 2023-12-15",
        sources: [
          { label: "FEC — Protect Progress (C00848440) receipts", url: FEC_COMMITTEE("C00848440") },
          { label: "FEC — Defend American Jobs (C00836221) receipts", url: FEC_COMMITTEE("C00836221") },
        ],
      },
      {
        entityId: "3cdf9a85-2bf8-4d54-9055-8cdf932bda88",
        headline: "Fairshake routes money to two affiliates and spends in races",
        // DB 2026-12-05, checked line by line against the FEC Schedule A lines for
        // C00835959: counted receipts 71 rows, $218,466,374.11 (the FEC line 11AI
        // total is $217,419,084.11; the tracker also counts the gift of stock from
        // Fred Wilson, $1,047,540, a memo entry, and lacks two lines of $250 in all).
        // Transfers $86.25M (Defend American Jobs $54.55M, Protect Progress $31.7M).
        // Independent expenditures held here: support $25,982,034.52 (27 rows),
        // oppose $13,528,415.28 (11 rows). The FEC Schedule E lines for the cycle
        // add up to $27,136,156.07 in support and $13,525,664.54 against.
        narrative:
          "Fairshake took in $218.5M across the 71 contributions tracked here. It transferred $86.3M to its affiliates — $54.6M to Defend American Jobs (Republican races) and $31.7M to Protect Progress (Democratic races). The tracker holds $26.0M of its independent expenditures supporting candidates and $13.5M opposing them; the FEC lines for the cycle add up to $27.1M in support and $13.5M against.",
        connectionType: "donated_to",
        amount: 218466374.11,
        amountLabel: "tracked contributions, 71 lines, 2024 cycle",
        sources: [
          { label: "FEC — Fairshake (C00835959) 2024 cycle", url: FEC_COMMITTEE("C00835959") },
          { label: "OpenSecrets — Fairshake profile", url: "https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024" },
        ],
      },
      {
        entityId: "828d5fe0-c8ea-418a-9979-77558c01d4d7",
        headline: "Fairshake spends $10.0M against Rep. Katie Porter",
        // DB 2026-12-05: 3cdf9a85 -> 828d5fe0, independent_expenditure, support_oppose O,
        // 8 rows, $10,041,118.54, equal to the eight FEC Schedule E lines for S4CA00522.
        narrative:
          "Fairshake reported $10.0M in independent expenditures opposing Rep. Katie Porter in the March 2024 California Senate primary — spending against her, not giving to her. Porter had criticised crypto-industry practices on the House Financial Services Committee. She finished third in the primary on March 5, 2024.",
        amount: 10041118.54,
        amountLabel: "independent expenditures OPPOSING Porter, 8 FEC lines, 2024 cycle",
        sources: [
          { label: "FEC — independent expenditures by Fairshake", url: FEC_IE("Fairshake") },
          { label: "California Secretary of State — March 5, 2024 primary results", url: "https://electionresults.sos.ca.gov/returns/us-senate" },
        ],
      },
      {
        entityId: "209284b2-41b2-473b-a8c8-30be59248797",
        headline: "The House passes FIT21, 279-136, on May 22, 2024",
        // DB: votes on 209284b2: house roll 226, 2024-05-22, 279 yea / 136 nay / 430 recorded.
        narrative:
          "The Financial Innovation and Technology for the 21st Century Act (H.R. 4763) passed the House 279-136 on May 22, 2024 (roll call 226). The bill would move primary oversight of most digital assets from the SEC to the CFTC, the outcome Coinbase and Ripple had argued for. The bill page lists each member's vote next to the tracked direct giving they received; it does not establish that the giving caused the vote.",
        sources: [
          { label: "Clerk of the House — Roll Call 226, 118th Congress, 2nd session", url: "https://clerk.house.gov/Votes/2024226" },
          { label: "Congress.gov — H.R. 4763", url: "https://www.congress.gov/bill/118th-congress/house-bill/4763" },
        ],
      },
    ],
    sources: [
      { label: "OpenSecrets — Fairshake profile", url: "https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024" },
      { label: "Follow the Crypto — 2024 spending", url: "https://www.followthecrypto.org/" },
    ],
  },
  {
    slug: "aipac-primary-challengers",
    title: "United Democracy Project in the 2024 Democratic Primaries",
    subtitle: "AIPAC's super PAC, the incumbents it spent against, and the challengers it spent for",
    description:
      "AIPAC's super PAC, United Democracy Project, took in $86.8M in the 2024 cycle across the 1,345 contributions tracked here (FEC: $87.2M) and reported $24.0M in independent expenditures opposing candidates and $14.2M supporting them. Trace the money from AIPAC to UDP, then to the New York primary where most of it was spent.",
    sector: "israel_lobby",
    accentColor: "#3B82F6",
    stops: [
      {
        entityId: "a6421c1a-7f0f-450f-ac30-8b61d9699060",
        headline: "AIPAC transfers $51.6M to its super PAC across three cycles",
        // DB: a6421c1a -> d5532e7a: 7 rows, $51,555,842.93 (2022: 2 rows $10.5M; 2024: 3 rows $11,055,842.93; 2026: 2 rows $30M).
        narrative:
          "The American Israel Public Affairs Committee, long a lobbying organisation rather than an electoral spender, gave $51.6M in seven tracked transfers to United Democracy Project, the super PAC it formed in 2021: $10.5M in the 2022 cycle, $11.1M in 2024 and $30.0M so far in 2026.",
        amount: 51555842.93,
        amountLabel: "tracked transfers from AIPAC to UDP, 7 contributions, 2022-2026 cycles",
        sources: [
          { label: "FEC — United Democracy Project (C00799031) receipts", url: FEC_COMMITTEE("C00799031") },
        ],
      },
      {
        entityId: "d5532e7a-f019-4b5e-853d-b2344493f62f",
        headline: "United Democracy Project spends for and against Democratic primary candidates",
        // DB: donor d5532e7a, cycle 2024: IE support 120 rows $14,226,645.02; IE oppose 165 rows $24,004,718.55; 2024 receipts 1,345 rows $86,804,898.18 (FEC cycle total $87,176,557.14).
        narrative:
          "UDP took in $86.8M in the 2024 cycle (1,345 tracked contributions; the FEC's cycle total is $87.2M) and reported $24.0M in independent expenditures opposing candidates (165 filings) and $14.2M supporting candidates (120 filings), almost all in Democratic primaries. Reporting at the time noted the advertising rarely mentioned Israel; the FEC record shows only the amounts and targets.",
        connectionType: "donated_to",
        amount: 24004718.55,
        amountLabel: "independent expenditures OPPOSING candidates, 165 filings, 2024 cycle",
        sources: [
          { label: "FEC — independent expenditures by United Democracy Project", url: FEC_IE("United Democracy Project") },
        ],
      },
      {
        entityId: "61048e27-9cb3-49bd-98c3-7c6adbcb3e9c",
        headline: "$9.9M spent against Rep. Jamaal Bowman (NY-16)",
        // DB: d5532e7a -> 61048e27, independent_expenditure O, 44 rows, $9,865,492.96, 2024-05-13 to 2024-06-20.
        narrative:
          "UDP reported $9.9M in independent expenditures opposing Rep. Jamaal Bowman in 44 filings between May 13 and June 20, 2024, the largest single-race total in its 2024 record. Bowman, who had called for conditioning U.S. aid to Israel, lost the June 25, 2024 primary.",
        amount: 9865492.96,
        amountLabel: "independent expenditures OPPOSING Bowman, 44 filings, 2024-05-13 to 2024-06-20",
        sources: [
          { label: "FEC — independent expenditures by United Democracy Project", url: FEC_IE("United Democracy Project") },
          { label: "New York State Board of Elections — June 25, 2024 primary", url: "https://www.elections.ny.gov/2024ElectionResults.html" },
        ],
      },
      {
        entityId: "d39c889d-7109-4dac-93e6-eb40a9b3f102",
        headline: "$4.7M spent for George Latimer, Bowman's challenger",
        // DB: d5532e7a -> d39c889d, independent_expenditure S, 19 rows, $4,721,283.90, 2024-05-16 to 2024-06-27.
        narrative:
          "In the same race UDP reported $4.7M in independent expenditures supporting Westchester County Executive George Latimer in 19 filings between May 16 and June 27, 2024. Latimer won the primary and the seat.",
        amount: 4721283.9,
        amountLabel: "independent expenditures SUPPORTING Latimer, 19 filings, 2024-05-16 to 2024-06-27",
        sources: [
          { label: "FEC — independent expenditures by United Democracy Project", url: FEC_IE("United Democracy Project") },
        ],
      },
      {
        entityId: "734227a5-cb30-447e-b420-b21b13e522a4",
        headline: "The Israel Security Supplemental is enacted on April 24, 2024",
        // DB: policy_outcomes 734227a5 status enacted, date 2024-04-24; no roll-call rows in votes for this outcome.
        narrative:
          "The Israel Security Supplemental Appropriations Act (H.R. 8034) was enacted on April 24, 2024, providing additional military aid to Israel. It became law before the primary spending above (May-June 2024). This database does not hold the roll-call votes on H.R. 8034, so it does not connect individual members' votes to UDP's spending.",
        sources: [
          { label: "Congress.gov — H.R. 8034", url: "https://www.congress.gov/bill/118th-congress/house-bill/8034" },
        ],
      },
    ],
    sources: [
      { label: "OpenSecrets — AIPAC profile", url: "https://www.opensecrets.org/political-action-committees-pacs/aipac/C00104638/summary/2024" },
      { label: "FEC — United Democracy Project (C00799031)", url: FEC_COMMITTEE("C00799031") },
    ],
  },
  {
    slug: "pharma-lobbying-pipeline",
    title: "Pharmaceutical Lobbying and Drug-Pricing Policy",
    subtitle: "PhRMA's reported lobbying and Pfizer's PAC giving during the Medicare negotiation debate",
    description:
      "The pharmaceutical industry lobbied against Medicare drug-price negotiation before and after the Inflation Reduction Act of 2022. PhRMA alone reports $141.3M in LDA lobbying across the 505 filings tracked here (whole-filing totals, all issues). Follow the pipeline from the trade group to Pfizer and its corporate PAC's giving to members of Congress.",
    sector: "pharma",
    accentColor: "#10B981",
    stops: [
      {
        entityId: "567345a4-ac0c-4b0b-806c-83430961cb50",
        headline: "PhRMA reports $141.3M in lobbying across 505 filings",
        // DB: lobbying_filings client 567345a4, superseded/excluded rows removed: 505 filings, $141,333,550.
        narrative:
          "The Pharmaceutical Research and Manufacturers of America is the drug industry's trade group. The 505 LDA filings tracked here report $141.3M in lobbying spend. LDA reports cover every issue a filer lobbied on in the quarter, so this is PhRMA's total reported lobbying in these filings, not spending on drug pricing alone.",
        amount: 141333550,
        amountLabel: "LDA lobbying, whole-filing totals, all issues, 505 filings tracked here",
        sources: [
          { label: "Senate LDA database — PhRMA client filings", url: "https://lda.senate.gov/filings/public/filing/search/?client_name=Pharmaceutical+Research+and+Manufacturers" },
        ],
      },
      {
        entityId: "50377dbb-082c-4cdc-ad16-e7823208c9e8",
        headline: "Pfizer, a PhRMA member, gives through a separate corporate PAC",
        narrative:
          "Pfizer is one of the largest PhRMA members and a maker of drugs selected for Medicare negotiation. Corporate money reaches candidates through a separate FEC committee, Pfizer Inc. PAC, funded by employee contributions; the next stop shows that committee's tracked giving. This database does not record which members' positions on drug pricing the PAC's giving tracked.",
        editorial: true,
        sources: [
          { label: "CMS — drugs selected for Medicare negotiation", url: "https://www.cms.gov/inflation-reduction-act-and-medicare/medicare-drug-price-negotiation" },
        ],
      },
      {
        entityId: "5e3c159f-3295-4974-a3aa-4214e14b4a64",
        headline: "Pfizer Inc. PAC: $1.85M in tracked direct giving since 2015",
        // DB: donor 5e3c159f, non-IE, exclusions applied: 637 rows, $1,849,780, 2015-02-26 to 2026-06-30.
        narrative:
          "Pfizer Inc. PAC's 637 tracked contributions total $1.85M between February 2015 and June 2026. Its profile lists the recipients, including members of the House Energy and Commerce and Senate Finance Committees, the panels with jurisdiction over drug-pricing legislation.",
        connectionType: "donated_to",
        amount: 1849780,
        amountLabel: "tracked direct giving, 637 contributions, 2015-02-26 to 2026-06-30",
        sources: [
          { label: "FEC — Pfizer Inc. PAC (C00016683)", url: FEC_COMMITTEE("C00016683") },
        ],
      },
    ],
    sources: [
      { label: "Senate LDA database", url: "https://lda.senate.gov/filings/public/filing/search/" },
      { label: "FEC — Pfizer Inc. PAC (C00016683)", url: FEC_COMMITTEE("C00016683") },
    ],
  },
  {
    slug: "defense-revolving-door",
    title: "Defense Contracts and Defense-Industry Giving",
    subtitle: "The largest Pentagon contractors and their PACs' giving to Congress",
    description:
      "The Department of Defense awards the largest contracts in the federal government; the 230 DoD awards tracked here total $624.4B. Follow the contract dollars to Lockheed Martin, RTX and Boeing, and the giving by their PACs to the members of Congress who authorise and appropriate defense spending.",
    sector: "defense",
    accentColor: "#EF4444",
    stops: [
      {
        entityId: "8a9d4f20-699e-4c81-a402-621aa93b4a72",
        headline: "The Department of Defense: $624.4B across 230 tracked awards",
        // DB: government_contracts agency_id 8a9d4f20: 230 awards, $624,380,378,358.
        narrative:
          "The Pentagon is the federal government's largest buyer of goods and services. The 230 DoD awards tracked here total $624.4B in obligated value (USAspending; a slice of all DoD awards, not the total). Movement of senior officials between the Department and its contractors is documented by the GAO and the DoD Inspector General.",
        amount: 624380378358,
        amountLabel: "DoD contract awards tracked here, 230 awards, obligated value (USAspending)",
        sources: [
          { label: "USAspending — Department of Defense awards", url: "https://www.usaspending.gov/agency/department-of-defense" },
          { label: "GAO-21-104311 — DOD post-government employment of former officials", url: "https://www.gao.gov/products/gao-21-104311" },
        ],
      },
      {
        entityId: "80ffe896-f011-42ce-8001-891e8dba15f6",
        headline: "Lockheed Martin: $295.8B across 24 tracked awards",
        // DB: government_contracts recipient 80ffe896: 24 awards, $295,751,448,940.
        narrative:
          "Lockheed Martin is the largest defense contractor by federal obligations. The 24 awards tracked here total $295.8B. Its employee PAC's giving is the next stop.",
        amount: 295751448940,
        amountLabel: "contract awards tracked here, 24 awards, obligated value (USAspending)",
        sources: [
          { label: "USAspending — Lockheed Martin Corporation", url: "https://www.usaspending.gov/search/?hash=recipient-lockheed-martin" },
        ],
      },
      {
        entityId: "c3cacba7-032a-4b28-80c1-478542cc8a41",
        headline: "Lockheed Martin Employees PAC: $3.5M in tracked direct giving",
        // DB: donor c3cacba7, non-IE, exclusions applied: 1,614 rows, $3,521,000, 2019-02-26 to 2026-07-30.
        narrative:
          "The Lockheed Martin Employees' PAC made 1,614 tracked contributions totalling $3.5M between February 2019 and July 2026, to members of both parties. Its profile lists the recipients, including members of the Armed Services and Appropriations Committees.",
        connectionType: "donated_to",
        amount: 3521000,
        amountLabel: "tracked direct giving, 1,614 contributions, 2019-02-26 to 2026-07-30",
        sources: [
          { label: "FEC — Lockheed Martin Employees' PAC (C00303024)", url: FEC_COMMITTEE("C00303024") },
        ],
      },
      {
        entityId: "ad57718d-77fb-4bd8-bc83-5e3833183ee8",
        headline: "RTX (Raytheon): $90.3B across 46 tracked awards",
        // DB: government_contracts recipient ad57718d: 46 awards, $90,319,139,088.
        narrative:
          "RTX Corporation, formerly Raytheon Technologies, is among the five largest defense contractors. The 46 awards tracked here total $90.3B.",
        amount: 90319139088,
        amountLabel: "contract awards tracked here, 46 awards, obligated value (USAspending)",
        sources: [
          { label: "USAspending — RTX Corporation", url: "https://www.usaspending.gov/search/?hash=recipient-rtx" },
        ],
      },
      {
        entityId: "88b55cb9-3450-4a11-96e5-14675a6c17da",
        headline: "Boeing Company PAC: $4.4M in tracked direct giving",
        // DB: donor 88b55cb9, non-IE, exclusions applied: 1,470 rows, $4,379,000, 2018-09-14 to 2026-06-30.
        narrative:
          "Boeing holds large defense contracts and its PAC gives to the lawmakers who oversee them: 1,470 tracked contributions totalling $4.4M between September 2018 and June 2026. Contract dollars flow from the Treasury to the company; PAC dollars, raised from employees, flow to Congress. The record shows both flows; it does not show that one bought the other.",
        amount: 4379000,
        amountLabel: "tracked direct giving, 1,470 contributions, 2018-09-14 to 2026-06-30",
        sources: [
          { label: "FEC — Boeing Company PAC (C00142711)", url: FEC_COMMITTEE("C00142711") },
        ],
      },
    ],
    sources: [
      { label: "USAspending — Department of Defense awards", url: "https://www.usaspending.gov/agency/department-of-defense" },
      { label: "GAO-21-104311 — DOD post-government employment", url: "https://www.gao.gov/products/gao-21-104311" },
    ],
  },
];

// Lookup by slug
export function getInvestigation(slug: string): Investigation | undefined {
  return INVESTIGATIONS.find((inv) => inv.slug === slug);
}

// Get all investigations
export function getAllInvestigations(): Investigation[] {
  return INVESTIGATIONS;
}
