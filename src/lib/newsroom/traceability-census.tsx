// src/lib/newsroom/traceability-census.tsx
//
// "Where the Trail Ends" — an original Anti-Corruption Action case study: how
// far back 2024 political-committee money can be followed before it reaches
// an entity that does not disclose its own funders, and which committees and
// candidates that money reached.
//
// HELD. Not registered in ARTICLES (src/lib/newsroom/index.ts); publishedAt is
// the placeholder "HOLD". Before publishing, re-run the queries in
// docs/reports/QPQ-Traceability-Census.md, update every figure and the
// "figures as of" date below, then register the article.
//
// VERIFICATION. Database figures were computed 2026-10-28 with the queries in
// the report appendix (read-only). Independent-expenditure figures come from
// FEC Schedule E (periodic reports, memo entries excluded) retrieved the same
// day, because the database lacks WinSenate's and AFP Action's IEs. The
// largest single receipts were matched to OpenFEC Schedule A. IRS subsection
// codes come from IRS data via ProPublica Nonprofit Explorer.
//
// WORDING. Records only: who gave, who received, who spent for or against
// whom, with dates. No causal or quid-pro-quo claims. Multi-hop shares are
// labelled as modeled estimates. Support and oppose are never summed.

import Link from "next/link";
import type { NewsroomArticleMeta } from "./index";

export const traceabilityCensusMeta: NewsroomArticleMeta = {
  slug: "traceability-census",
  title: "Where the Trail Ends",
  source: "Anti-Corruption Action",
  author: "Anti-Corruption Action",
  publishedAt: "HOLD",
  republishedAt: "HOLD",
  originalUrl: "https://www.purchasingpolicy.org/newsroom/traceability-census",
  summary:
    "We followed every dollar that reached a federal political committee in " +
    "2024 back through the committees it passed through. Most of it reaches " +
    "a named person. By our estimate, about $904 million ends at groups that do not have to " +
    "disclose their own donors. This census names the committees that took " +
    "that money and the candidates those committees spent for and against.",
  licenseNote:
    "This is an original Quid Pro Quo (QPQ) Tracker case study by Anti-Corruption " +
    "Action, a 501(c)(3). Every contribution and expenditure described is " +
    "lawful and publicly disclosed. Contributions from nonprofits that do not " +
    "disclose their donors are legal. We allege no violation of law.",
  hasAnalysis: false,
  original: true,
};

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

const P = "text-[14.5px] leading-[1.75] text-[#1F2937] mb-4";
const AS_OF = "October 28, 2026";

/** External link in article body style */
function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#2563EB] underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
    >
      {children}
    </a>
  );
}

/** Internal tracker link in article body style */
function T({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="text-[#2563EB] underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
    >
      {children}
    </Link>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[19px] leading-[1.3] font-semibold tracking-[-0.02em] text-[#10132A] mt-9 mb-3">
      {children}
    </h2>
  );
}

const e = (id: string) => `/entity/${id}`;
const fecCommittee = (cid: string, cycle = 2024) =>
  `https://www.fec.gov/data/committee/${cid}/?cycle=${cycle}`;
const fecReceipts = (cid: string, contributor: string, period = 2024) =>
  `https://www.fec.gov/data/receipts/?committee_id=${cid}&contributor_name=${encodeURIComponent(contributor)}&two_year_transaction_period=${period}`;
const irs = (ein: string) =>
  `https://projects.propublica.org/nonprofits/organizations/${ein}`;

const ENTITY = {
  // non-disclosing donors
  majorityForward: e("de484bd6-854f-47c5-a9ac-7db9d2cafd6b"),
  oneNation: e("38bb9b50-e045-4f8e-96b0-7eab993927d9"),
  securingAmericanGreatness: e("09113376-9cd6-410e-96d0-e199f31c2ad6"),
  houseMajorityForward: e("83f5232d-4718-4d58-b0b7-92b11ec10d6f"),
  americanActionNetwork: e("1753dfd2-9b0d-44dc-8e0b-7d04a4f46fdf"),
  lcvInc: e("4be62609-1a44-4e0f-acfc-02a5784258f9"),
  standTogetherChamber: e("709f3ae6-21e5-4d4b-8719-0c7655daff8c"),
  carpenters: e("d0a1ad32-c2f1-4796-99c1-2d73f85d1061"),
  nea: e("ad028567-d653-4b2a-a29a-74ee63122fbf"),
  realtors: e("463d8bdc-df46-468f-98db-4c0e5657fcf0"),
  aipac: e("a6421c1a-7f0f-450f-ac30-8b61d9699060"),
  publicFirstAction: e("83dff269-844d-4216-849b-1ad0ae3d1fd8"),
  // committees
  smp: e("245ef5b9-bc8c-45df-b8a7-3a683b6cae08"),
  winSenate: e("1a42e359-26d5-4a12-b816-7e7f4bc6bd93"),
  slf: e("beecfecf-e3f1-4240-951d-2bb6bc6bdc8a"),
  crossroads: e("b88771f5-6ad7-43ae-a2d8-d7fc1a7fea6c"),
  hmp: e("fe6aa68b-2a4b-4fbb-b39c-fe3b330e01cf"),
  maga: e("6e80b500-d6b3-40ae-b5b0-d4149e070a16"),
  clf: e("41447a6e-1bc4-41f2-84c8-b57946abac22"),
  lcvVictory: e("f161d28e-7611-442b-969b-4212fcaaecab"),
  afpAction: e("7f54c016-5004-40de-b11c-ab9b1ffd60ee"),
  lastBestPlace: e("8857b5a8-73af-44a0-a68c-5252e6021a5e"),
  wfwa: e("524770ca-97d2-4b35-b4b9-6dc4bb20151c"),
  neaFund: e("6497d359-e969-4d43-aa3c-ac72aaf58d7d"),
  narFund: e("85b7c42f-b652-4846-afc6-d43546582178"),
  udp: e("d5532e7a-f019-4b5e-853d-b2344493f62f"),
  jobsAndDemocracy: e("630845d3-44b0-49df-ac4e-6d8aaaa2cf11"),
  defendingOurValues: e("5426e959-3285-4214-8ab7-57300f5dfb95"),
};

// ---------------------------------------------------------------------------
// Data — computed 2026-10-28; see docs/reports/QPQ-Traceability-Census.md.
// ---------------------------------------------------------------------------

/** 2024 committee receipts by where the trail ends, after following
 *  committee-to-committee money upstream. Hop one is documented; later hops
 *  are a modeled estimate. Total $9,749,991,171. */
const ORIGINS = [
  { label: "A named person", amount: 7023.3, share: 72.0 },
  { label: "An entity that does not disclose its donors", amount: 903.6, share: 9.3, dark: true },
  { label: "A corporation, tribe or other named organisation", amount: 568.9, share: 5.8 },
  { label: "A committee we cannot identify", amount: 41.1, share: 0.4 },
  { label: "Unknown: passed through committees whose receipts we have not loaded", amount: 1212.9, share: 12.4 },
];

const DEPTH = [
  { hop: "1 (the donor itself)", share: 57.0 },
  { hop: "2 (one committee in between)", share: 35.2 },
  { hop: "3", share: 6.8 },
  { hop: "4 or more", share: 1.0 },
];

type Recipient = {
  name: string;
  href: string;
  fec: string;
  receipts: number;
  direct: number;
  modeledPct: number | null;
  donor: string;
  donorHref: string;
  donorAmount: number;
  donorLabel: string;
  donorFec: string;
  dates: string;
};

const RECIPIENTS: Recipient[] = [
  { name: "Senate Majority PAC", href: ENTITY.smp, fec: "C00484642", receipts: 363990762, direct: 101135764, modeledPct: 36.1, donor: "Majority Forward", donorHref: ENTITY.majorityForward, donorAmount: 81750000, donorLabel: "501(c)(4)", donorFec: "MAJORITY FORWARD", dates: "2023-01-03 to 2024-12-17" },
  { name: "Senate Leadership Fund", href: ENTITY.slf, fec: "C00571703", receipts: 295298619, direct: 74780000, modeledPct: 26.0, donor: "One Nation", donorHref: ENTITY.oneNation, donorAmount: 63580000, donorLabel: "501(c)(4)", donorFec: "ONE NATION", dates: "2023-12-11 to 2024-12-19" },
  { name: "House Majority PAC", href: ENTITY.hmp, fec: "C00495028", receipts: 241770108, direct: 60056499, modeledPct: 35.0, donor: "House Majority Forward", donorHref: ENTITY.houseMajorityForward, donorAmount: 47088052, donorLabel: "501(c)(4)", donorFec: "HOUSE MAJORITY FORWARD", dates: "2023-01-10 to 2024-12-30" },
  { name: "MAGA Inc.", href: ENTITY.maga, fec: "C00825851", receipts: 419818095, direct: 59227198, modeledPct: 14.1, donor: "Securing American Greatness", donorHref: ENTITY.securingAmericanGreatness, donorAmount: 52558284, donorLabel: "501(c)(4)", donorFec: "SECURING AMERICAN GREATNESS", dates: "one receipt, 2024-10-22" },
  { name: "Congressional Leadership Fund", href: ENTITY.clf, fec: "C00504530", receipts: 245828447, direct: 54025000, modeledPct: 22.8, donor: "American Action Network", donorHref: ENTITY.americanActionNetwork, donorAmount: 43035000, donorLabel: "501(c)(4)", donorFec: "AMERICAN ACTION NETWORK", dates: "2023-01-17 to 2024-10-28" },
  { name: "LCV Victory Fund", href: ENTITY.lcvVictory, fec: "C00486845", receipts: 84512240, direct: 52181577, modeledPct: 70.9, donor: "League of Conservation Voters Inc", donorHref: ENTITY.lcvInc, donorAmount: 48675000, donorLabel: "501(c)(4)", donorFec: "LEAGUE OF CONSERVATION VOTERS", dates: "2023-01-20 to 2024-10-24" },
  { name: "AFP Action", href: ENTITY.afpAction, fec: "C00687103", receipts: 161253404, direct: 48127500, modeledPct: 29.8, donor: "Stand Together Chamber of Commerce", donorHref: ENTITY.standTogetherChamber, donorAmount: 47800000, donorLabel: "501(c)(6)", donorFec: "STAND TOGETHER CHAMBER OF COMMERCE", dates: "2023-05-11 to 2024-12-27" },
  { name: "Last Best Place PAC", href: ENTITY.lastBestPlace, fec: "C00849729", receipts: 41580000, direct: 41580000, modeledPct: 100, donor: "Majority Forward", donorHref: ENTITY.majorityForward, donorAmount: 41430000, donorLabel: "501(c)(4)", donorFec: "MAJORITY FORWARD", dates: "2023-09-08 to 2024-10-21" },
  { name: "Working for Working Americans Federal", href: ENTITY.wfwa, fec: "C00490847", receipts: 32773043, direct: 32773043, modeledPct: null, donor: "United Brotherhood of Carpenters and Joiners", donorHref: ENTITY.carpenters, donorAmount: 32773043, donorLabel: "union", donorFec: "UNITED BROTHERHOOD OF CARPENTERS", dates: "2023-04-10 to 2024-10-28" },
  { name: "NEA Advocacy Fund", href: ENTITY.neaFund, fec: "C00489815", receipts: 27851495, direct: 27837048, modeledPct: null, donor: "National Education Association", donorHref: ENTITY.nea, donorAmount: 27837048, donorLabel: "501(c)(5)", donorFec: "NATIONAL EDUCATION ASSOCIATION", dates: "2023-09-12 to 2024-10-16" },
  { name: "NAR Congressional Fund", href: ENTITY.narFund, fec: "C00488742", receipts: 20077754, direct: 20056646, modeledPct: null, donor: "National Association of Realtors", donorHref: ENTITY.realtors, donorAmount: 20055646, donorLabel: "501(c)(6)", donorFec: "NATIONAL ASSOCIATION OF REALTORS", dates: "2023-01-31 to 2024-12-31" },
];

type Target = {
  name: string;
  href: string;
  race: string;
  support: number;
  oppose: number;
  spenders: string;
};

/** Independent expenditures by the committees above (FEC Schedule E,
 *  2023-2024, periodic reports, memo entries excluded), by candidate.
 *  Millions of dollars. Support and oppose are separate and never summed. */
const TARGETS: Target[] = [
  { name: "Kamala Harris", href: e("7c7ae02e-5536-4010-9ecf-6cde03b15c98"), race: "President", support: 14.6, oppose: 251.8, spenders: "MAGA Inc. opposing $251.8M; LCV Victory Fund supporting $11.5M; Everytown Victory Fund supporting $3.0M" },
  { name: "Sherrod Brown", href: e("e941b87a-edc4-40f7-9074-ce4c0d948eea"), race: "Senate, Ohio", support: 11.0, oppose: 102.3, spenders: "Senate Leadership Fund opposing $63.7M; American Crossroads opposing $31.1M; AFP Action opposing $7.5M; WinSenate supporting $7.1M" },
  { name: "Bernie Moreno", href: e("16b8de15-1e52-48c3-a64b-3f81b6d1b46f"), race: "Senate, Ohio", support: 19.7, oppose: 74.4, spenders: "WinSenate opposing $72.3M; AFP Action supporting $12.7M; Senate Leadership Fund supporting $6.9M" },
  { name: "Bob Casey", href: e("1fbba103-126e-4299-bf18-ba074311b18c"), race: "Senate, Pennsylvania", support: 5.2, oppose: 68.6, spenders: "Senate Leadership Fund opposing $52.8M; American Crossroads opposing $8.8M; AFP Action opposing $7.0M" },
  { name: "Dave McCormick", href: e("5f3cdf7e-ccb1-4fa2-9271-1fea17723ea3"), race: "Senate, Pennsylvania", support: 12.6, oppose: 63.3, spenders: "WinSenate opposing $60.2M; AFP Action supporting $12.6M" },
  { name: "Donald J. Trump", href: e("0cfd8b46-c147-4753-bef7-3c147dcd14cb"), race: "President", support: 58.4, oppose: 11.3, spenders: "MAGA Inc. supporting $57.7M; AFP Action opposing $10.0M" },
  { name: "Tim Sheehy", href: e("2529a065-d62b-44c0-82ae-cf04eaa6893d"), race: "Senate, Montana", support: 6.0, oppose: 55.7, spenders: "Last Best Place PAC opposing $32.0M; WinSenate opposing $23.4M; AFP Action supporting $5.8M" },
  { name: "Jon Tester", href: e("e65e66e9-bfa2-45a3-84c1-1776f6548736"), race: "Senate, Montana", support: 1.9, oppose: 46.3, spenders: "Senate Leadership Fund opposing $23.1M; American Crossroads opposing $20.1M; AFP Action opposing $3.1M" },
  { name: "Joseph R. Biden Jr.", href: e("a655eedc-fe6d-4df1-af75-77894cd85a01"), race: "President", support: 0.7, oppose: 43.7, spenders: "MAGA Inc. opposing $34.3M (to July 19, 2024); AFP Action opposing $9.4M (2023)" },
  { name: "Sam Brown", href: e("296b8118-f75d-41ba-a7b6-240c7f9f7d28"), race: "Senate, Nevada", support: 7.9, oppose: 42.6, spenders: "WinSenate opposing $41.3M; AFP Action supporting $3.7M; Senate Leadership Fund supporting $3.0M" },
  { name: "Elissa Slotkin", href: e("e0b3b5b4-9110-4f4c-9e5d-438ec16f5657"), race: "Senate, Michigan", support: 3.6, oppose: 37.6, spenders: "Senate Leadership Fund opposing $32.3M; AFP Action opposing $5.3M" },
  { name: "Eric Hovde", href: e("41f43b01-f2ed-425a-9c52-06e31e0d6e57"), race: "Senate, Wisconsin", support: 7.6, oppose: 32.5, spenders: "WinSenate opposing $32.1M; AFP Action supporting $7.6M" },
  { name: "Tammy Baldwin", href: e("425463eb-7abf-46c0-9058-0073dcdde4f2"), race: "Senate, Wisconsin", support: 2.1, oppose: 28.0, spenders: "Senate Leadership Fund opposing $22.3M; AFP Action opposing $5.6M" },
  { name: "Mike Rogers", href: e("8f5fbcb4-8d5b-4718-86f3-7f00be4a16d9"), race: "Senate, Michigan", support: 6.3, oppose: 23.8, spenders: "WinSenate opposing $21.1M; AFP Action supporting $6.3M" },
  { name: "Kari Lake", href: e("dc48eabd-87d4-4e01-81bd-190a59226596"), race: "Senate, Arizona", support: 0, oppose: 25.0, spenders: "WinSenate opposing $24.5M" },
  { name: "Derek Tran", href: e("4753a8c0-e9aa-406f-97dc-9c0ab41e0fd4"), race: "House, CA-45", support: 3.0, oppose: 11.4, spenders: "Congressional Leadership Fund opposing $11.4M; House Majority PAC supporting $1.9M" },
  { name: "Mondaire Jones", href: e("ed05e343-5663-4f85-a719-34dd9975a280"), race: "House, NY-17", support: 1.3, oppose: 10.8, spenders: "Congressional Leadership Fund opposing $10.8M; House Majority PAC supporting $1.2M" },
];

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const m = (n: number) => `$${n.toFixed(1)}M`;

const TH = "px-3 py-2 font-medium";
const TD = "px-3 py-2 align-top";

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------

export function TraceabilityCensusBody() {
  return (
    <div>
      <p className="text-[13px] italic text-[#64748B] mb-5">
        Following 2024&rsquo;s political money back to its source, and the
        untraceable part forward to the candidates. A Quid Pro Quo Tracker
        census. Figures as of {AS_OF}.
      </p>

      <div className="border border-[#D9DEE4] bg-[#F8FAFC] rounded-md p-4 mb-6">
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-2">
          <b className="text-[#10132A]">Verification.</b> Every committee
          receipt below is an itemized FEC filing held in the tracker, and the
          largest were matched to the FEC&rsquo;s public API on {AS_OF}.
          Independent expenditures come from FEC Schedule E, retrieved the same
          day; each committee&rsquo;s totals match what it reported to the FEC.
          Nonprofit tax status comes from IRS data. Shares that follow money
          through more than one committee are a modeled estimate, labeled as
          such, because money in a committee&rsquo;s account is pooled. The
          full method, every query, and the classifier&rsquo;s measured error
          rate are published with this census.
        </p>
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-0">
          <b className="text-[#10132A]">What this census does not claim.</b>{" "}
          Contributions from 501(c)(4) groups, unions, trade associations and
          LLCs to super PACs are legal and publicly reported by the committees
          that receive them. What is not public is where those groups got the
          money. This census measures that gap. It does not allege that any
          person or organization broke any law, and it does not say that any
          contribution caused any vote, outcome or result.
        </p>
      </div>

      <H2>The question</H2>

      <p className={P}>
        Every federal political committee itemizes its donors. When the donor
        is another committee, you can open that committee&rsquo;s report and
        keep going. The trail ends in one of two places. It reaches a person, a
        company or a government, whose name is the answer. Or it reaches an
        organization that is not required to say where its own money came
        from: a 501(c)(4) &ldquo;social welfare&rdquo; group, a union, a trade
        association, or an LLC with no owner on the record. That last group is
        what is usually called dark money.
      </p>

      <p className={P}>
        We asked that question of every dollar that reached a federal
        political committee in the 2024 cycle: $9.75 billion of itemized
        receipts into super PACs, PACs, party committees and campaigns, as
        held in the tracker. Then we asked the question that matters more:
        where did the money that cannot be traced go?
      </p>

      <H2>Where the trail ends</H2>

      <p className={P}>
        At the first step, 44% of 2024 committee receipts came straight from
        people, 43% from other committees, and 7.7% ($749.5 million) from
        organizations that do not disclose their donors. Following the
        committee money upstream, through as many as seven committees, the
        $9.75 billion resolves like this (from the second step on, a modeled
        estimate):
      </p>

      <div className="overflow-x-auto mb-4">
        <table className="w-full text-[12.5px] border border-[#D9DEE4] rounded-md overflow-hidden">
          <thead className="bg-[#1A3656] text-white/85 text-left">
            <tr>
              <th className={TH}>The trail ends at</th>
              <th className={`${TH} text-right`}>2024 receipts</th>
              <th className={`${TH} text-right`}>Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {ORIGINS.map((o) => (
              <tr key={o.label} className={o.dark ? "bg-[#FDF6EC]" : ""}>
                <td className={TD}>{o.label}</td>
                <td className={`${TD} text-right font-mono`}>
                  {o.amount >= 1000 ? `$${(o.amount / 1000).toFixed(2)}B` : m(o.amount)}
                </td>
                <td className={`${TD} text-right font-mono ${o.dark ? "font-semibold" : ""}`}>
                  {o.share.toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className={P}>
        The last row is a gap in our data, not dark money. It is money that
        passed through committees that spent more than ten times the receipts
        we have loaded for them. Most of it moved through joint fundraising
        committees and conduits like WinRed, whose donors are itemized at the
        FEC and mostly individuals. So the untraceable share is close to 9%,
        not 9% plus 12%.
      </p>

      <p className={P}>
        Most trails are short. For 57% of the dollars, the donor named on the
        receipt is already the end of the trail. Another 35% end one committee
        further back, 6.8% two committees back, and 1% three or more.
      </p>

      <div className="overflow-x-auto mb-4">
        <table className="w-full text-[12.5px] border border-[#D9DEE4] rounded-md overflow-hidden">
          <thead className="bg-[#1A3656] text-white/85 text-left">
            <tr>
              <th className={TH}>Steps back to the origin</th>
              <th className={`${TH} text-right`}>Share of 2024 receipts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {DEPTH.map((d) => (
              <tr key={d.hop}>
                <td className={TD}>{d.hop}</td>
                <td className={`${TD} text-right font-mono`}>{d.share.toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className={P}>
        Counting only the money that left the committee system, as
        independent expenditures or contributions to candidates ($2.92
        billion), the tracker&rsquo;s chain model puts $348 million (11.9%)
        at a non-disclosing origin. That is a modeled estimate. Nonprofit money
        is concentrated in super PACs that spend almost all of it on
        advertising for and against candidates. That is why the share is
        higher at the point of spending than at intake.
      </p>

      <H2>Who took it</H2>

      <p className={P}>
        These are the committees that took the most money directly from
        organizations that do not disclose their donors in 2024. &ldquo;Direct&rdquo;
        is the sum of itemized FEC receipts. The modeled column adds
        non-disclosing money that arrived through other committees.
      </p>

      <div className="overflow-x-auto mb-4">
        <table className="w-full text-[12px] border border-[#D9DEE4] rounded-md overflow-hidden">
          <thead className="bg-[#1A3656] text-white/85 text-left">
            <tr>
              <th className={TH}>Committee</th>
              <th className={`${TH} text-right`}>Direct from non-disclosing donors</th>
              <th className={`${TH} text-right`}>Share of receipts</th>
              <th className={`${TH} text-right`}>All steps (modeled)</th>
              <th className={TH}>Largest such donor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {RECIPIENTS.map((r) => (
              <tr key={r.fec}>
                <td className={TD}>
                  <T href={r.href}>{r.name}</T>{" "}
                  <span className="font-mono text-[11px] text-[#64748B]">
                    <A href={fecCommittee(r.fec)}>{r.fec}</A>
                  </span>
                </td>
                <td className={`${TD} text-right font-mono`}>{usd(r.direct)}</td>
                <td className={`${TD} text-right font-mono`}>
                  {((100 * r.direct) / r.receipts).toFixed(1)}%
                </td>
                <td className={`${TD} text-right font-mono`}>
                  {r.modeledPct === null ? "—" : `${r.modeledPct.toFixed(1)}%`}
                </td>
                <td className={TD}>
                  <T href={r.donorHref}>{r.donor}</T> ({r.donorLabel}):{" "}
                  <A href={fecReceipts(r.fec, r.donorFec)}>{usd(r.donorAmount)}</A>,{" "}
                  {r.dates}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className={P}>
        Shares are of receipts held in the tracker. For AFP Action, which
        reported $181.5 million to the FEC against $161.3 million held, the
        share on its FEC total is 26.5%. The other committees here are within
        8% of their FEC totals.
      </p>

      <p className={P}>
        IRS records list{" "}
        <A href={irs("474368320")}>Majority Forward</A>,{" "}
        <A href={irs("271937961")}>One Nation</A>,{" "}
        <A href={irs("991771141")}>Securing American Greatness</A>,{" "}
        <A href={irs("834185105")}>House Majority Forward</A>,{" "}
        <A href={irs("270730508")}>American Action Network</A> and the{" "}
        <A href={irs("521733698")}>League of Conservation Voters</A> as
        501(c)(4) organizations; the{" "}
        <A href={irs("453732750")}>Stand Together Chamber of Commerce</A> and
        the <A href={irs("361520690")}>National Association of Realtors</A> as
        501(c)(6) organizations; and the{" "}
        <A href={irs("530115260")}>National Education Association</A> as a
        501(c)(5). None is required to disclose its donors publicly.
      </p>

      <H2>Two committees in between</H2>

      <p className={P}>
        For the two largest Senate committees, the spending happened one step
        further on. <T href={ENTITY.smp}>Senate Majority PAC</T> transferred
        $312.85 million to <T href={ENTITY.winSenate}>WinSenate</T> in the
        2024 cycle, according to its{" "}
        <A href={fecCommittee("C00484642")}>FEC disbursement records</A>. That
        was 99.9% of WinSenate&rsquo;s $313.1 million in receipts. WinSenate
        then reported $311.3 million in independent expenditures (
        <A href={fecCommittee("C00865444")}>C00865444</A>). Of the money Senate
        Majority PAC took in, 27.8% came directly from organizations that do
        not disclose their donors, $81.75 million of it from{" "}
        <T href={ENTITY.majorityForward}>Majority Forward</T>. Majority Forward
        also supplied $41.43 million of the $41.58 million received by{" "}
        <T href={ENTITY.lastBestPlace}>Last Best Place PAC</T>, which spent
        $32.0 million opposing Tim Sheehy in Montana.
      </p>

      <p className={P}>
        <T href={ENTITY.slf}>Senate Leadership Fund</T> sent $62.52 million in
        ten transfers between June 7 and October 18, 2024 to{" "}
        <T href={ENTITY.crossroads}>American Crossroads</T>. That was nearly all
        of American Crossroads&rsquo; $62.9 million in receipts. American
        Crossroads spent $60.1 million opposing candidates (
        <A href={fecCommittee("C00487363")}>C00487363</A>). A quarter (25.3%) of
        what Senate Leadership Fund took in came directly from non-disclosing
        organizations, $63.58 million of it from{" "}
        <T href={ENTITY.oneNation}>One Nation</T> in six receipts between
        December 11, 2023 and December 19, 2024.
      </p>

      <p className={P}>
        The tracker does not yet hold Senate Majority PAC&rsquo;s transfers to
        WinSenate or the independent expenditures of WinSenate and AFP Action.
        The figures for those three come from FEC filings directly.
      </p>

      <H2>What those committees spent, and on whom</H2>

      <p className={P}>
        This table adds up the independent expenditures by the committees
        above, and by WinSenate and American Crossroads, for each candidate
        they spent the most on. It is spending by committees that took
        untraceable money. It is not untraceable money spent on a candidate.
        Money in a committee&rsquo;s account is pooled, and no record shows
        which dollars paid for which advertisement. Support and opposition
        are shown separately. An &ldquo;opposing&rdquo; figure is money spent
        against that candidate.
      </p>

      <div className="overflow-x-auto mb-4">
        <table className="w-full text-[12px] border border-[#D9DEE4] rounded-md overflow-hidden">
          <thead className="bg-[#1A3656] text-white/85 text-left">
            <tr>
              <th className={TH}>Candidate</th>
              <th className={TH}>Race</th>
              <th className={`${TH} text-right`}>Supporting</th>
              <th className={`${TH} text-right`}>Opposing</th>
              <th className={TH}>Who spent it</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {TARGETS.map((t) => (
              <tr key={t.name}>
                <td className={TD}>
                  <T href={t.href}>{t.name}</T>
                </td>
                <td className={TD}>{t.race}</td>
                <td className={`${TD} text-right font-mono`}>{m(t.support)}</td>
                <td className={`${TD} text-right font-mono`}>{m(t.oppose)}</td>
                <td className={TD}>{t.spenders}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className={P}>
        The pattern is plain in the filings. The committees that took the most
        nonprofit money spent most of it opposing candidates, and they spent
        it in the 2024 Senate races and the presidential race.{" "}
        <T href={ENTITY.maga}>MAGA Inc.</T> received $52,558,284 from{" "}
        <T href={ENTITY.securingAmericanGreatness}>Securing American Greatness</T>{" "}
        in a single receipt dated October 22, 2024 (
        <A href={fecReceipts("C00825851", "SECURING AMERICAN GREATNESS")}>
          FEC Schedule A
        </A>
        ). Over the cycle, MAGA Inc. reported $319.3 million opposing
        candidates, $251.8 million of it against Kamala Harris, and $57.7
        million supporting Donald Trump. In the House,{" "}
        <T href={ENTITY.clf}>Congressional Leadership Fund</T> took $43.0
        million from <T href={ENTITY.americanActionNetwork}>American Action Network</T>{" "}
        and <T href={ENTITY.hmp}>House Majority PAC</T> took $47.1 million from{" "}
        <T href={ENTITY.houseMajorityForward}>House Majority Forward</T>. Each
        then spent about $180 million to $200 million opposing House
        candidates.
      </p>

      <p className={P}>
        Not all of this money went into elections between the two parties.{" "}
        <T href={ENTITY.afpAction}>AFP Action</T>, whose largest non-disclosing donor was the{" "}
        <T href={ENTITY.standTogetherChamber}>Stand Together Chamber of Commerce</T>{" "}
        ($47.8 million), spent $31.2 million supporting Nikki Haley in the
        Republican primary. <T href={ENTITY.udp}>United Democracy Project</T>,
        funded in part by <T href={ENTITY.aipac}>AIPAC</T>&rsquo;s 501(c)(4),
        spent $9.9 million opposing Jamaal Bowman and $5.2 million opposing
        Cori Bush in Democratic primaries.
      </p>

      <H2>2026 so far</H2>

      <p className={P}>
        Our 2026 records are partial ($420.8 million of committee receipts
        loaded). Of that money, 13.3% ends at a non-disclosing organization.
        The largest single source is <T href={ENTITY.aipac}>AIPAC</T>, which
        gave $25 million on September 25, 2025 and $5 million on December 23,
        2025 to <T href={ENTITY.udp}>United Democracy Project</T> (
        <A href={fecReceipts("C00799031", "AMERICAN ISRAEL PUBLIC AFFAIRS", 2026)}>
          FEC Schedule A
        </A>
        ). That is 26.6% of the $112.8 million UDP reported to the FEC through
        October 14, 2026. Since 2022, AIPAC has given UDP $51.56 million. In
        2026 UDP has reported $30.1 million in opposition spending, $20.1
        million of it against Abdul El-Sayed in Michigan, and $23.3 million in
        support, $10.5 million of it for Haley Stevens.
      </p>

      <p className={P}>
        A newer organization, <T href={ENTITY.publicFirstAction}>Public First Action</T>,
        is the main source for two 2026 super PACs. It gave $15.4 million to{" "}
        <T href={ENTITY.jobsAndDemocracy}>Jobs and Democracy PAC</T>, 82% of
        what the tracker holds for that committee, and $7.9 million to{" "}
        <T href={ENTITY.defendingOurValues}>Defending Our Values PAC</T>, 95%
        of its receipts. Jobs and Democracy PAC has spent $15.0 million
        supporting Alexander Bores (
        <A href={fecCommittee("C00928374", 2026)}>C00928374</A>). We found no
        IRS record for Public First Action. It is classified here as a
        nonprofit by its name only.
      </p>

      <H2>Method and sources</H2>

      <p className={P}>
        Each donor to a federal committee was assigned a disclosure regime.
        The regimes are: a person; an FEC committee, which itemizes its own
        donors; a 501(c)(3), (4), (5) or (6) or other nonprofit; an LLC, LP or
        trust with no owner on record; a corporation; a tribal government; a
        527 political organization; or another organization. The assignment
        used the tracker&rsquo;s IRS tax-status labels, FEC committee IDs and
        name rules. Eighteen large donors were corrected by hand against IRS
        and SEC records. We hand-checked the 100 largest donors, a random 100
        donors, and a random 100 organization donors. The classifier made no
        family-level error in the first two samples. It misclassified 13 of
        the 100 organization donors, and 5 of those errors moved a donor into
        or out of the non-disclosing group. Those 5 carried $103,275 in
        receipts.
      </p>

      <p className={P}>
        Committee-to-committee money was followed upstream in proportion to
        each committee&rsquo;s own sources, through up to seven committees. A
        committee that spent more than ten times the receipts we hold for it
        was not apportioned. Money through it is counted as unknown, not as
        dark. Committee receipts come from FEC Schedule A as loaded in the
        tracker. Conduit memo lines, self-transfers, superseded filings,
        quarantined rows, unverified name matches and memo entries are
        excluded. Independent expenditures come from FEC Schedule E periodic
        reports, with 24- and 48-hour notices and memo entries excluded,
        retrieved {AS_OF}. Tax status comes from IRS data via ProPublica&rsquo;s
        Nonprofit Explorer.
      </p>

      <p className={P}>
        Limits. Money is fungible, so shares beyond the first step are modeled
        estimates. About 12% of 2024 committee receipts passed through
        committees whose receipts we have not loaded. Ingested receipts for
        AFP Action are 11.2% below its FEC total. 2026 is partial. A 501(c)(4)
        need not disclose its donors publicly, though some choose to. All of
        the conduct described is lawful and publicly reported.
      </p>
    </div>
  );
}
