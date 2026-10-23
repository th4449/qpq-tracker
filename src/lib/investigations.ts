// src/lib/investigations.ts
// Curated investigation paths — story trails that walk users through
// notable corruption patterns step by step. Each path is a sequence
// of "stops" (entities, donations, outcomes) with editorial context
// explaining the significance of each connection.
//
// These are maintained as code (not database) because they represent
// editorial choices about which stories to highlight. New paths can
// be added here without a migration.

export type InvestigationStop = {
  // The entity or outcome UUID to highlight at this stop
  entityId: string;
  // Editorial headline for this stop (what happened here)
  headline: string;
  // 1-3 sentence explanation of the significance
  narrative: string;
  // Optional — if this stop connects to the next via a specific relationship
  connectionType?: string;
  // Optional — dollar amount to highlight at this stop
  amount?: number;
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

// ---------------------------------------------------------------------------
// Curated investigations
// ---------------------------------------------------------------------------

export const INVESTIGATIONS: Investigation[] = [
  {
    slug: "fairshake-crypto-congress",
    title: "How Crypto Bought Congress",
    subtitle: "Fairshake PAC and the 2024 elections",
    description:
      "In 2024, the crypto industry spent more than $135 million through Fairshake and its affiliates to elect friendly candidates and defeat critics. Follow the money from Coinbase and Ripple executives through three PACs to dozens of congressional races — and see what legislation followed.",
    sector: "crypto",
    accentColor: "#F59E0B",
    stops: [
      {
        entityId: "70e92255-099b-4a50-bdcb-fe6ba580af87",
        headline: "Coinbase bankrolls a super PAC",
        narrative: "Coinbase, the largest U.S. crypto exchange, became the single largest corporate donor to Fairshake PAC — $68.5M to Fairshake directly and $75.5M in federal political giving across the 2024 FEC cycle. The company had a direct financial interest in favorable regulation as it faced SEC enforcement actions over unregistered securities.",
      },
      {
        entityId: "33c5bea4-c65c-4cfd-b5bb-a85c90028a18",
        headline: "Ripple Labs joins the war chest",
        narrative: "Ripple Labs, locked in its own multi-year SEC lawsuit, poured millions into Fairshake's affiliates Protect Progress and Defend American Jobs ($1.5 million to each in December 2023). The company stood to benefit enormously from legislation that would move crypto oversight from the SEC to the more permissive CFTC.",
      },
      {
        entityId: "3cdf9a85-2bf8-4d54-9055-8cdf932bda88",
        headline: "Fairshake becomes crypto's political weapon",
        narrative: "Fairshake PAC collected over $100 million from crypto industry donors, making it one of the biggest super PACs of the 2024 cycle. It funneled money to two affiliated PACs — Defend American Jobs (Republican races) and Protect Progress (Democratic races) — to cover both parties.",
        connectionType: "donated_to",
      },
      {
        entityId: "828d5fe0-c8ea-418a-9979-77558c01d4d7",
        headline: "Rep. Katie Porter targeted with $10M+ blitz",
        narrative: "Fairshake spent over $10 million opposing Rep. Katie Porter in the California Senate primary. Porter, a consumer protection advocate, had been critical of crypto industry practices. She lost.",
        amount: 10102784,
      },
      {
        entityId: "209284b2-41b2-473b-a8c8-30be59248797",
        headline: "FIT21 passes — crypto gets its regulatory framework",
        narrative: "The Financial Innovation and Technology for the 21st Century Act (FIT21) passed the House with bipartisan support from many recipients of crypto PAC money. The bill shifts primary crypto oversight from the SEC to the CFTC — exactly what Coinbase and Ripple wanted.",
      },
    ],
    sources: [
      { label: "OpenSecrets — Fairshake profile", url: "https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024" },
      { label: "Follow the Crypto — 2024 spending", url: "https://www.followthecrypto.org/" },
    ],
  },
  {
    slug: "aipac-primary-challengers",
    title: "AIPAC vs. Progressive Incumbents",
    subtitle: "How the Israel lobby reshaped Democratic primaries",
    description:
      "AIPAC's United Democracy Project spent tens of millions in 2024 Democratic primaries, targeting progressive incumbents who criticized Israeli policy. Trace the spending from AIPAC's donor network through UDP to specific primary races, and see which incumbents survived.",
    sector: "israel_lobby",
    accentColor: "#3B82F6",
    stops: [
      {
        entityId: "a6421c1a-7f0f-450f-ac30-8b61d9699060",
        headline: "AIPAC builds a spending machine",
        narrative: "The American Israel Public Affairs Committee, long the most powerful foreign-policy lobby in Washington, expanded from traditional lobbying into direct electoral spending through its affiliated super PAC, United Democracy Project.",
      },
      {
        entityId: "d5532e7a-f019-4b5e-853d-b2344493f62f",
        headline: "United Democracy Project floods Democratic primaries",
        narrative: "UDP, AIPAC's super PAC arm, spent tens of millions in 2024 Democratic primaries. The spending rarely mentioned Israel — instead, ads attacked progressive incumbents on local issues like housing and crime, obscuring the lobby's true motive.",
        connectionType: "donated_to",
      },
      {
        entityId: "5951936a-8044-42df-b6e8-c5bb2d6dadfd",
        headline: "Ruben Gallego receives $4.7M in UDP support",
        narrative: "Rep. Ruben Gallego's Arizona Senate campaign received $4.7 million from United Democracy Project, making him one of the top recipients of pro-Israel PAC money in the 2024 cycle.",
        amount: 4700000,
      },
      {
        entityId: "28a0afef-84cc-4564-8c6a-272d142359ff",
        headline: "Shontel Brown backed with $3.2M against progressive challenger",
        narrative: "Rep. Shontel Brown received $3.2 million from UDP in her primary race. Brown had been a consistent supporter of Israel policy; her progressive challenger had called for conditioning U.S. aid.",
        amount: 3200000,
      },
      {
        entityId: "734227a5-cb30-447e-b420-b21b13e522a4",
        headline: "Israel Security Supplemental passes with AIPAC-backed votes",
        narrative: "The Israel Security Supplemental Appropriations Act (H.R.8034) was enacted with strong support from members who received AIPAC-aligned PAC money. The bill provided billions in additional military aid to Israel during the Gaza conflict.",
      },
    ],
    sources: [
      { label: "OpenSecrets — AIPAC profile", url: "https://www.opensecrets.org/political-action-committees-pacs/aipac/C00104638/summary/2024" },
    ],
  },
  {
    slug: "pharma-lobbying-pipeline",
    title: "From Pharma Lobby to Drug Pricing Policy",
    subtitle: "How industry spending shaped Medicare negotiation rules",
    description:
      "The pharmaceutical industry spent billions lobbying against Medicare drug price negotiation. Follow the pipeline from PhRMA and individual companies through lobbyists, campaign donations, and revolving-door hires to see how industry money influenced the final legislation.",
    sector: "pharma",
    accentColor: "#10B981",
    stops: [
      {
        entityId: "567345a4-ac0c-4b0b-806c-83430961cb50",
        headline: "PhRMA leads the lobbying campaign",
        narrative: "The Pharmaceutical Research and Manufacturers of America (PhRMA) is the drug industry's most powerful trade group. It spent hundreds of millions lobbying against Medicare drug price negotiation provisions in the Inflation Reduction Act.",
      },
      {
        entityId: "50377dbb-082c-4cdc-ad16-e7823208c9e8",
        headline: "Pfizer supports the effort through its PAC",
        narrative: "Pfizer, one of the world's largest drug companies, channeled money through its corporate PAC to members of Congress who opposed or weakened drug pricing provisions. The company had a direct financial interest in preventing government negotiation of drug prices.",
      },
      {
        entityId: "5e3c159f-3295-4974-a3aa-4214e14b4a64",
        headline: "Pfizer Inc. PAC donates to key committee members",
        narrative: "Pfizer's PAC directed donations strategically to members of the House Energy and Commerce Committee and Senate Finance Committee — the two panels with jurisdiction over drug pricing legislation.",
        connectionType: "donated_to",
      },
    ],
    sources: [],
  },
  {
    slug: "defense-revolving-door",
    title: "The Revolving Door",
    subtitle: "Pentagon officials who became defense lobbyists",
    description:
      "Senior defense officials leave government service and become lobbyists for the same contractors they once oversaw. Track the career paths from DOD to K Street, the contracts awarded during their tenure, and the lobbying activity that followed.",
    sector: "defense",
    accentColor: "#EF4444",
    stops: [
      {
        entityId: "8a9d4f20-699e-4c81-a402-621aa93b4a72",
        headline: "The Department of Defense awards billions in contracts",
        narrative: "The Pentagon is the world's largest buyer of weapons and military services. Senior officials who oversee contract decisions move between government and the defense industry in a well-documented revolving door.",
      },
      {
        entityId: "80ffe896-f011-42ce-8001-891e8dba15f6",
        headline: "Lockheed Martin dominates defense contracting",
        narrative: "Lockheed Martin, the world's largest defense contractor, maintains deep connections to DOD through former officials who become lobbyists and executives. Its PAC is one of the most prolific donors to members of the Armed Services Committees.",
      },
      {
        entityId: "c3cacba7-032a-4b28-80c1-478542cc8a41",
        headline: "Lockheed's PAC funds the appropriators",
        narrative: "The Lockheed Martin Employees PAC donates to members of Congress on both sides of the aisle, concentrating on the Armed Services and Appropriations Committees that control defense spending.",
        connectionType: "donated_to",
      },
      {
        entityId: "ad57718d-77fb-4bd8-bc83-5e3833183ee8",
        headline: "RTX (Raytheon) completes the defense oligopoly",
        narrative: "RTX Corporation, formerly Raytheon Technologies, is another top-five defense contractor. Together with Lockheed, Boeing, and Northrop Grumman, these four companies receive the majority of Pentagon contract dollars.",
      },
      {
        entityId: "88b55cb9-3450-4a11-96e5-14675a6c17da",
        headline: "Boeing's dual role — contractor and political donor",
        narrative: "Boeing simultaneously holds massive defense contracts and donates heavily to the lawmakers who oversee those contracts. This circular flow of money — from taxpayers to Boeing via contracts, then from Boeing back to Congress via PAC donations — epitomizes the military-industrial complex.",
      },
    ],
    sources: [],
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
