// src/lib/newsroom/revolving-door.tsx
//
// "The Door Swings Both Ways" — an original Anti-Corruption Action case
// study on former congressional staff who register to lobby, the clients
// who hire them, and those clients' PAC giving to the offices they left.
//
// HELD FOR PUBLICATION. Not registered in ARTICLES (src/lib/newsroom/index.ts).
// publishedAt is "HOLD" until an editor sets a date. Before publishing,
// re-run docs/reports/revolving-door-scripts/ (figures are pinned to
// 2026-11-11 and the FEC's 2026-cycle files grow weekly), update the
// "as of" dates below, add the article to ARTICLES, merge the branch.
//
// METHOD AND EVERY FIGURE: docs/reports/QPQ-Revolving-Door-Report.md.
// Covered positions are quoted as filed on Senate LDA filings. Giving is
// FEC direct PAC contributions (24K/24Z, refunds netted) from the FEC bulk
// files downloaded 2026-11-11 and re-checked against the OpenFEC API the
// same day; the tracker's own donations table does not hold these rows,
// so entity links are for navigation only. Nothing here is alleged to be
// unlawful.

import Link from "next/link";
import type { NewsroomArticleMeta } from "./index";

export const revolvingDoorMeta: NewsroomArticleMeta = {
  slug: "revolving-door",
  title: "The Door Swings Both Ways",
  source: "Anti-Corruption Action",
  author: "Anti-Corruption Action",
  publishedAt: "HOLD",
  republishedAt: "HOLD",
  originalUrl: "https://www.purchasingpolicy.org/newsroom/revolving-door",
  summary:
    "Every registered lobbyist must disclose the government jobs they held. " +
    "We parsed 16,721 of those disclosures, resolved 8,873 of them to a " +
    "named member of Congress, matched the lobbyists' clients to their " +
    "federal PACs, and read the FEC's own files. A client's PAC gives to a " +
    "lobbyist's former boss about one and a half times as often as it gives " +
    "to a comparable member, and at nearly twice the dollars. Most of that " +
    "giving was already flowing before the hire.",
  licenseNote:
    "This is an original Quid Pro Quo (QPQ) Tracker case study by Anti-Corruption " +
    "Action, a 501(c)(3). Every conduct described is lawful and publicly " +
    "disclosed. We allege no violation of law.",
  hasAnalysis: false,
  original: true,
};

// ---------------------------------------------------------------------------
// Shared bits (same conventions as rules-came-first.tsx)
// ---------------------------------------------------------------------------

const P = "text-[14.5px] leading-[1.75] text-[#1F2937] mb-4";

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

function H3({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[15.5px] leading-[1.35] font-semibold text-[#10132A] mt-7 mb-2">
      {children}
    </h3>
  );
}

const TH = "text-left text-[12px] font-semibold text-[#10132A] py-2 pr-4 border-b border-[#D9DEE4] align-bottom";
const TD = "text-[13px] text-[#1F2937] py-2 pr-4 border-b border-[#EEF1F5] align-top";
const TDN = TD + " tabular-nums whitespace-nowrap";

function Caption({ children }: { children: React.ReactNode }) {
  return <p className="text-[11.5px] text-[#64748B] mt-2 mb-6">{children}</p>;
}

/** Senate LDA filing, public print view */
function lda(uuid: string): string {
  return `https://lda.senate.gov/filings/public/filing/${uuid}/print/`;
}
/** FEC committee page */
function fec(id: string): string {
  return `https://www.fec.gov/data/committee/${id}/`;
}

// Tracker entity ids, read 2026-11-11.
const ENTITY = {
  guthrie: "/entity/7dd8226a-ef7c-4b3f-b7b1-effd11ca6866",
  jasonSmith: "/entity/c00af04e-cc5e-4298-a331-c208895dab9a",
  lofgren: "/entity/1af40e6c-a0ae-4df7-a9ea-3bcf3017a662",
  delauro: "/entity/c7914ad0-bbad-42a6-982a-d5f7a33fdc6b",
  calvert: "/entity/24fc1000-740a-4d2d-bc09-aea9086e0be7",
  emmer: "/entity/e975e626-c1d8-40ed-8b3e-6d1eb5fae67b",
  toddStrategy: "/entity/b48acec5-0be6-4a76-affb-c3abb05fc165",
  richFeuerAnderson: "/entity/53ce67d4-94ba-42f2-837d-600330a9db88",
  actum: "/entity/c30282b1-9c04-4efd-86da-bd3c982a37e4",
  porterfield: "/entity/d1f7bd77-8623-4253-957a-9685921eabe4",
  novartisPac: "/entity/2e03ce6c-a55a-4d45-8631-eff2ff67c77f",
  lillyPac: "/entity/01f5714d-7a0b-4f45-9623-49aa94aaebec",
  amaPac: "/entity/392f5cc3-5d3b-42c3-aa7a-ebfbe32076e7",
  merckPac: "/entity/ae8ae0c0-83e5-479d-b8c9-5054f0ab9a1f",
  gileadPac: "/entity/25d5e9e0-8e17-466e-b3e9-f5edf434fba7",
  alkermesPac: "/entity/2013fc48-d9a2-42ec-bdb0-a2cbe63b1ebc",
  bmsPac: "/entity/be94c4b2-f4ca-4beb-b1f2-7eb24b0a3810",
  amgenPac: "/entity/8ab4b376-1117-4af3-96b8-af0d638074a5",
  pfizerPac: "/entity/5e3c159f-3295-4974-a3aa-4214e14b4a64",
  sifmaPac: "/entity/d03c3d35-15c1-4045-ad72-7bca9f90c948",
  mbaPac: "/entity/27e615fe-741c-47ea-a4fe-79142d111c36",
  abaPac: "/entity/ee4ff9dd-3a3f-45e9-b47c-0370142f89ec",
  deloittePac: "/entity/25b48ae4-5cab-4fcc-9112-dd1a14c03fbb",
  ciscoPac: "/entity/0135a583-a389-47f3-9257-082353dbe0eb",
  neaFund: "/entity/86cbd799-867a-4a89-92a1-8c9feeb1a3f7",
  northropPac: "/entity/aa52f8a8-30fb-4d29-8bd0-d4d49d4f397a",
  naaPac: "/entity/af6564ec-8322-432f-9d50-45141b211bee",
  massMutualPac: "/entity/4f3ece8f-ea50-41a8-9f6d-891a3dd199b3",
  nadaPac: "/entity/b9c11de9-6054-411f-9207-9c2e506d2215",
  novartis: "/entity/0b06595a-07b8-41ea-a07d-83abd44ee36a",
  lilly: "/entity/430fec08-f3ed-4fef-95bc-d5bcb3d44850",
  ama: "/entity/8a377fac-43bd-4c77-b24a-1751afb8ede1",
  merck: "/entity/0fdf7e1a-855d-4418-9839-74e61926beea",
  gilead: "/entity/ef4293d8-d31a-4a96-a9f5-99475725e678",
  alkermes: "/entity/62d831d1-0edf-47f8-9e27-46bb8c30fd45",
  bms: "/entity/0682bd9e-ebd8-42bc-a9d3-960e329a94ed",
  amgen: "/entity/588036dc-a901-42ca-96c7-931c76291505",
  pfizer: "/entity/a0e4d1a3-e2ca-42ee-950a-856c2e3bc368",
  sifma: "/entity/4fbfbc91-2735-4d82-b2b8-6d7b763a21b2",
  aba: "/entity/f353adc0-66ac-443b-9991-d8cc1ae35113",
  nea: "/entity/ad028567-d653-4b2a-a29a-74ee63122fbf",
  naa: "/entity/f3f62cff-387f-46ca-855a-69260b1deaa8",
  nada: "/entity/c182eef9-40dc-40eb-b158-c2c9baf9599c",
};

// ---------------------------------------------------------------------------
// Figures, pinned to 2026-11-11 (docs/reports/QPQ-Revolving-Door-Report.md)
// ---------------------------------------------------------------------------

const COMPARISON = [
  { cut: "All exposed pairs", e24: "852 of 4,067", r24: "20.9%", b24: "13.2%", e26: "1,188 of 6,669", r26: "17.8%", b26: "11.2%" },
  { cut: "Former chief of staff or deputy", e24: "300 of 1,108", r24: "27.1%", b24: "14.3%", e26: "355 of 1,612", r26: "22.0%", b26: "13.0%" },
  { cut: "Former legislative director", e24: "181 of 871", r24: "20.8%", b24: "14.0%", e26: "283 of 1,443", r26: "19.6%", b26: "11.8%" },
  { cut: "Senior staff (chief, deputy, director, counsel, staff director)", e24: "455 of 2,084", r24: "21.8%", b24: "13.4%", e26: "603 of 3,131", r26: "19.3%", b26: "11.7%" },
  { cut: "Legislative assistants and professional staff", e24: "249 of 1,227", r24: "20.3%", b24: "13.7%", e26: "324 of 2,018", r26: "16.1%", b26: "12.1%" },
  { cut: "Every other congressional job", e24: "148 of 756", r24: "19.6%", b24: "15.7%", e26: "261 of 1,520", r26: "17.2%", b26: "13.1%" },
  { cut: "House members", e24: "591 of 2,271", r24: "26.0%", b24: "13.4%", e26: "795 of 3,787", r26: "21.0%", b26: "11.3%" },
  { cut: "Senators", e24: "261 of 1,796", r24: "14.5%", b24: "12.0%", e26: "393 of 2,882", r26: "13.6%", b26: "10.4%" },
];

const COMMITTEES = [
  { c: "House Financial Services", e24: "37.3%", b24: "9.8%", e26: "27.3%", b26: "7.3%" },
  { c: "House Ways and Means", e24: "29.2%", b24: "14.7%", e26: "26.1%", b26: "12.4%" },
  { c: "House Energy and Commerce", e24: "23.7%", b24: "11.2%", e26: "22.1%", b26: "10.1%" },
  { c: "House Agriculture", e24: "23.4%", b24: "9.9%", e26: "20.5%", b26: "7.8%" },
  { c: "Senate Banking", e24: "19.8%", b24: "8.3%", e26: "20.7%", b26: "8.0%" },
  { c: "House Transportation and Infrastructure", e24: "18.3%", b24: "7.5%", e26: "16.7%", b26: "6.2%" },
  { c: "House Appropriations", e24: "17.4%", b24: "10.0%", e26: "14.4%", b26: "7.7%" },
];

const GUTHRIE_PACS = [
  { pac: "Novartis", pacId: "C00033969", pacHref: ENTITY.novartisPac, client: "Novartis", clientHref: ENTITY.novartis, y22: "$8,500", y24: "$10,000", y26: "$10,000", filing: "6d45c3a8-c1bd-4fe0-81fc-f54b4726117e", when: "Q4 2023" },
  { pac: "Eli Lilly", pacId: "C00082792", pacHref: ENTITY.lillyPac, client: "Eli Lilly", clientHref: ENTITY.lilly, y22: "$9,000", y24: "$10,000", y26: "$10,000", filing: "8cf2f428-93c2-439c-9908-b0d09949bb1d", when: "Q2 2024" },
  { pac: "American Medical Association", pacId: "C00000422", pacHref: ENTITY.amaPac, client: "American Medical Association", clientHref: ENTITY.ama, y22: "$10,000", y24: "$10,000", y26: "$10,000", filing: "6175151c-e9ee-4380-9c72-82d093d26c75", when: "Q4 2023" },
  { pac: "Merck", pacId: "C00097485", pacHref: ENTITY.merckPac, client: "Merck", clientHref: ENTITY.merck, y22: "$7,500", y24: "$10,000", y26: "$10,000", filing: "b8f3532d-3168-4eb4-8893-6cdc5e5503fe", when: "Q4 2023" },
  { pac: "Gilead Sciences", pacId: "C00396895", pacHref: ENTITY.gileadPac, client: "Gilead Sciences", clientHref: ENTITY.gilead, y22: "$6,500", y24: "$10,000", y26: "$10,000", filing: "1b9c6e86-e5db-45bf-bf8b-283a378de38a", when: "Q4 2023" },
  { pac: "Alkermes", pacId: "C00525063", pacHref: ENTITY.alkermesPac, client: "Alkermes", clientHref: ENTITY.alkermes, y22: "$8,500", y24: "$10,000", y26: "$10,000", filing: "ea5b8736-5aab-4577-8d6e-d3418fd05fb5", when: "Q4 2023" },
  { pac: "Bristol-Myers Squibb", pacId: "C00035675", pacHref: ENTITY.bmsPac, client: "Bristol-Myers Squibb", clientHref: ENTITY.bms, y22: "$10,000", y24: "$10,000", y26: "$10,000", filing: "857105f8-a46d-44e8-b1aa-45147dbcd7a0", when: "Q1 2023" },
  { pac: "Amgen", pacId: "C00251876", pacHref: ENTITY.amgenPac, client: "Amgen", clientHref: ENTITY.amgen, y22: "$10,000", y24: "$10,000", y26: "$10,000", filing: "489d6cf6-799d-419c-8876-70a45d30c764", when: "Q4 2023" },
  { pac: "Pfizer", pacId: "C00016683", pacHref: ENTITY.pfizerPac, client: "Pfizer", clientHref: ENTITY.pfizer, y22: "$7,500", y24: "$10,000", y26: "$7,500", filing: "2b808564-fcf4-45f3-bae5-662c556738aa", when: "Q4 2023" },
];

// ---------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------

export function RevolvingDoorBody() {
  return (
    <div>
      <p className={P}>
        Every lobbyist who registers under the Lobbying Disclosure Act must
        say which government jobs they held in the previous twenty years.
        The answer goes on the registration or on the first quarterly report
        that names them, in whatever words the filer chooses. &ldquo;Chief
        of Staff, Rep. Brett Guthrie.&rdquo; &ldquo;Legislative Director Rep
        Jason Smith (2013-2018).&rdquo; &ldquo;CoS, Sen. McConnell,
        2000-02.&rdquo; The Senate publishes the field. Nobody indexes it.
      </p>
      <p className={P}>
        We did. We read 16,721 distinct disclosures from 6,740 lobbyists on
        2023 to 2026 filings, parsed each into a job and an office, and
        resolved 8,873 of the office references to a named member of
        Congress. Then we matched the lobbyists&rsquo; clients to the
        clients&rsquo; federal PACs and read the FEC&rsquo;s own record of
        what those PACs gave, and to whom.
      </p>
      <p className={P}>
        The result is a measurement, not an accusation. Hiring a former
        chief of staff is lawful. A corporate PAC giving to that chief of
        staff&rsquo;s old boss is lawful. Both happen every day. But the
        records show the two happen together far more often than chance
        would put them together, and the pattern is strongest exactly where a
        corrupt system would want it: former chiefs of staff, House members,
        and the committees that write tax, banking and health law.
      </p>

      <H2>What the record shows</H2>
      <p className={P}>
        Take a lobbyist whose disclosure names a former boss. Take a client
        on the same filing whose PAC we can identify. That is one
        &ldquo;exposed pair&rdquo;: the client&rsquo;s PAC and the
        lobbyist&rsquo;s former member. There are 11,252 such pairs across
        1,196 PACs and 2,266 lobbyists. For each, we asked whether the PAC
        gave the member a direct contribution in the 2024 cycle, and again
        in the 2026 cycle so far.
      </p>
      <p className={P}>
        The comparison is the same PAC and a member of the same chamber and
        party, first elected within six years of the former boss, with no
        former staffer of theirs on the client&rsquo;s filings. Only PACs
        that gave to at least one federal candidate in the cycle count on
        either side.
      </p>

      <div className="overflow-x-auto my-4">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}>Pairs</th>
              <th className={TH}>2024 cycle: exposed pairs that received a gift</th>
              <th className={TH}>Comparable members</th>
              <th className={TH}>2026 cycle to date</th>
              <th className={TH}>Comparable members</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON.map((r) => (
              <tr key={r.cut}>
                <td className={TD}>{r.cut}</td>
                <td className={TDN}>{r.e24} ({r.r24})</td>
                <td className={TDN}>{r.b24}</td>
                <td className={TDN}>{r.e26} ({r.r26})</td>
                <td className={TDN}>{r.b26}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Caption>
        Direct PAC contributions (FEC types 24K and 24Z, refunds netted), FEC
        bulk files as posted 2026-11-11. Baseline: same PAC, same chamber and
        party, first term within six years, no former staffer on the
        client&rsquo;s filings, 147,211 pairs in 2024 and 203,774 in 2026.
        Every gap is far outside sampling noise.
      </Caption>

      <p className={P}>
        A client&rsquo;s PAC gave to a lobbyist&rsquo;s former boss in 20.9%
        of pairs in 2024. It gave to a comparable member in 13.2%. The
        dollars widen the gap: $959 per exposed pair against $546, and a
        typical gift of $4,000 against $3,000. For former chiefs of staff
        the rate is 27.1% against 14.3%, and $1,343 against $595.
      </p>
      <p className={P}>
        The comparison members are not perfect twins. A member whose former
        chief of staff is at a firm is likelier to be a chair, a whip, or
        senior on the committee the client cares about. So we ran it again
        requiring the comparison member to sit on at least one of the same
        committees as the former boss. The gap narrows and stays: 25.0%
        against 18.0% in 2024, 20.3% against 15.1% in 2026. And nothing here
        says the hire caused the cheque. The records give sequence and
        rates. Readers should draw their own line.
      </p>

      <H2>The money was mostly already there</H2>
      <p className={P}>
        Our lobbying filings start in 2023. Many of these lobbyists were on
        the same clients&rsquo; filings before that. So we looked back. Among
        exposed pairs where the PAC was active in both the 2022 and 2024
        cycles, 824 received money in 2024. Of those, 530 had also received
        money in 2022. The revolving door does not usually open a new tap. It
        runs beside one that was already open, and in the largest cases
        below the flow steps up to the legal maximum after the hire.
      </p>

      <H2>Committees</H2>
      <p className={P}>
        Committee staff are the other half of the disclosure field: 3,032
        references to a committee, 2,593 of them resolved. We asked a
        parallel question. When a client&rsquo;s PAC has a former staffer of
        a committee on its filings, how often does it give to that
        committee&rsquo;s current members, against every other active client
        PAC?
      </p>
      <div className="overflow-x-auto my-4">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}>Committee</th>
              <th className={TH}>2024: PACs with a former staffer</th>
              <th className={TH}>Other client PACs</th>
              <th className={TH}>2026 to date</th>
              <th className={TH}>Other client PACs</th>
            </tr>
          </thead>
          <tbody>
            {COMMITTEES.map((r) => (
              <tr key={r.c}>
                <td className={TD}>{r.c}</td>
                <td className={TDN}>{r.e24}</td>
                <td className={TDN}>{r.b24}</td>
                <td className={TDN}>{r.e26}</td>
                <td className={TDN}>{r.b26}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Caption>
        Share of PAC-and-member pairs with a direct contribution, members
        from the 119th Congress rosters. Across all committees: 19.1% against
        9.1% in 2024, 16.0% against 7.6% in 2026.
      </Caption>
      <p className={P}>
        Financial Services alumni lead. Ways and Means, Energy and Commerce,
        Agriculture and Senate Banking follow. These are the committees that
        set the rules for banks, drugmakers, insurers and commodity markets,
        and they are also where the alumni are: Energy and Commerce has 146
        former staff on current lobbying filings, Senate Finance 134, Ways
        and Means 106.
      </p>

      <H2>Who hires them</H2>
      <p className={P}>
        3,479 of the lobbyists with a congressional past work through firms;
        1,479 are in-house. Brownstein Hyatt Farber Schreck names 78 of them
        on its filings, Invariant 76, Cornerstone Government Affairs 74,
        Akin Gump 60, Holland &amp; Knight 59. Among clients, Comcast has 83
        former congressional staff on its filings, PhRMA 76, Boeing 58,
        Intuit 51, Gilead 49, Scale AI 48, Novo Nordisk 47.
      </p>
      <p className={P}>
        The offices they came from are the offices with the most to give
        away. Schumer&rsquo;s alumni number 47, Boehner&rsquo;s and
        McConnell&rsquo;s 36 each, Pelosi&rsquo;s, Murray&rsquo;s and
        Reid&rsquo;s 31. And 137 lobbyists disclose that they were members
        of Congress themselves; 131 resolved to a bioguide record. Ed
        Whitfield is named with 64 clients, Norm Coleman with 53, Jeff Miller
        with 51, Mark Pryor with 48.
      </p>

      <H2>The largest cases</H2>
      <p className={P}>
        These are the senior-staff pairs with the most direct giving in the
        2024 and 2026 cycles. Positions are quoted as filed. Every figure was
        re-checked against the FEC&rsquo;s API on November 11, 2026.
      </p>

      <H3>Nine drug and medical PACs and the chair of Energy and Commerce</H3>
      <p className={P}>
        <T href={ENTITY.guthrie}>Brett Guthrie</T> of Kentucky chairs the
        House Energy and Commerce Committee in the 119th Congress. Eric
        Bergren, disclosed as &ldquo;Chief of Staff, Rep. Brett
        Guthrie,&rdquo; appears on{" "}
        <T href={ENTITY.toddStrategy}>Todd Strategy Group</T> filings from
        late 2023 for nine health clients. Each client&rsquo;s PAC gave to
        Guthrie&rsquo;s campaign committee (
        <A href={fec("C00445023")}>C00445023</A>) before and after.
      </p>
      <div className="overflow-x-auto my-4">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}>Client</th>
              <th className={TH}>PAC</th>
              <th className={TH}>2022 cycle</th>
              <th className={TH}>2024 cycle</th>
              <th className={TH}>2026 to date</th>
              <th className={TH}>First filing naming Bergren</th>
            </tr>
          </thead>
          <tbody>
            {GUTHRIE_PACS.map((r) => (
              <tr key={r.pacId}>
                <td className={TD}><T href={r.clientHref}>{r.client}</T></td>
                <td className={TD}><T href={r.pacHref}>{r.pac} PAC</T> (<A href={fec(r.pacId)}>{r.pacId}</A>)</td>
                <td className={TDN}>{r.y22}</td>
                <td className={TDN}>{r.y24}</td>
                <td className={TDN}>{r.y26}</td>
                <td className={TD}><A href={lda(r.filing)}>{r.when}</A></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Caption>
        $77,500 across the nine PACs in 2022, $90,000 in 2024, $87,500 so far
        in 2026. The Novartis 2024 figure nets a $2,500 refund in June 2023.
        $10,000 is the legal maximum for a primary and a general election.
      </Caption>

      <H3>Three finance PACs and the chair of Ways and Means</H3>
      <p className={P}>
        <T href={ENTITY.jasonSmith}>Jason Smith</T> of Missouri chairs House
        Ways and Means. Justin Sok, disclosed as &ldquo;Legislative Director
        Rep Jason Smith (2013-2018),&rdquo; appears on{" "}
        <T href={ENTITY.richFeuerAnderson}>Rich Feuer Anderson</T> filings
        for the <T href={ENTITY.aba}>American Bankers Association</T> from{" "}
        <A href={lda("60f36f26-54c3-4fea-9795-7840d0a383bb")}>Q4 2024</A>,
        the Mortgage Bankers Association from{" "}
        <A href={lda("21c8cc06-a9de-4e37-97e6-7e7e72738f69")}>Q1 2025</A>{" "}
        and <T href={ENTITY.sifma}>SIFMA</T> from{" "}
        <A href={lda("232eeb9c-bda8-44f1-8421-cc36a44636cb")}>Q2 2025</A>.
        To Smith&rsquo;s committee (<A href={fec("C00541862")}>C00541862</A>
        ): <T href={ENTITY.sifmaPac}>SIFMA PAC</T> gave $2,000 in the 2022
        cycle, $10,000 in 2024 and $10,000 in 2026, the last of it $4,500 on
        August 21, 2026. <T href={ENTITY.mbaPac}>MORPAC</T> gave $5,000,
        then $10,000, then $10,000, including $5,000 on January 31, 2025 and
        $5,000 on July 31, 2026. <T href={ENTITY.abaPac}>BankPAC</T> gave
        $10,000 in every cycle, two cheques of $5,000 on February 27, 2025.
      </p>

      <H3>Deloitte, Cisco and the ranking member of Science</H3>
      <p className={P}>
        <T href={ENTITY.lofgren}>Zoe Lofgren</T> of California is ranking
        member of House Science, Space and Technology. Stacey Leavandosky,
        disclosed as &ldquo;Chief of Staff, U.S. Representative Zoe
        Lofgren,&rdquo; appears on Federal Street Strategies filings for{" "}
        <A href={lda("1f4cc5e0-594e-4f3e-927e-42b0334d3771")}>Deloitte</A>{" "}
        and <A href={lda("a468f486-1e46-475f-a68c-1adff8229c5c")}>Cisco</A>{" "}
        from Q3 2024. <T href={ENTITY.deloittePac}>Deloitte PAC</T> and{" "}
        <T href={ENTITY.ciscoPac}>Cisco&rsquo;s federal PAC</T> each gave
        Lofgren&rsquo;s committee (<A href={fec("C00289603")}>C00289603</A>)
        $10,000 in 2022, $10,000 in 2024 and $10,000 in 2026: Deloitte on
        March 18 and June 17, 2025, Cisco two cheques on June 19, 2025.
      </p>

      <H3>The teachers&rsquo; union and the ranking member of Appropriations</H3>
      <p className={P}>
        <T href={ENTITY.delauro}>Rosa DeLauro</T> of Connecticut is ranking
        member of House Appropriations. Leticia Mederos, disclosed as
        &ldquo;Leg Dir/Chief of Staff - Cong. Rosa DeLauro,&rdquo; appears on{" "}
        <T href={ENTITY.actum}>Actum</T> filings for the{" "}
        <T href={ENTITY.nea}>National Education Association</T> from{" "}
        <A href={lda("8017929b-176f-4190-93cd-d3e30d739094")}>Q1 2023</A>.
        The <T href={ENTITY.neaFund}>NEA Fund for Children and Public
        Education</T> gave DeLauro&rsquo;s committee (
        <A href={fec("C00238865")}>C00238865</A>) $7,000 in the 2022 cycle,
        $10,000 in 2024 and $10,000 in 2026, the last $5,000 on August 20,
        2026.
      </p>

      <H3>Northrop Grumman and the defense appropriator</H3>
      <p className={P}>
        <T href={ENTITY.calvert}>Ken Calvert</T> of California chairs the
        House Appropriations defense subcommittee. Dave Kirk Ramey, disclosed
        as &ldquo;Rep. Ken Calvert (1993-October 2016) - Chief of
        Staff,&rdquo; appears on Kadesh &amp; Associates filings for{" "}
        <A href={lda("0516f8e1-21e1-4fef-b766-5341db361a83")}>Northrop
        Grumman</A> and{" "}
        <A href={lda("730152ac-1ede-4259-83d2-bc434095fdae")}>Edison
        International</A> from Q1 2023.{" "}
        <T href={ENTITY.northropPac}>Northrop Grumman&rsquo;s PAC</T> gave
        Calvert&rsquo;s committee (<A href={fec("C00257337")}>C00257337</A>)
        $10,000 in each of the three cycles, most recently $5,000 on May 20,
        2025 and $5,000 on April 28, 2026. Edison International PAC gave
        $7,500, $7,000 and $10,000.
      </p>

      <H3>Four PACs and the Majority Whip</H3>
      <p className={P}>
        <T href={ENTITY.emmer}>Tom Emmer</T> of Minnesota is House Majority
        Whip. Chris Maneval, disclosed as &ldquo;Chiefof Staff, Rep.
        Emmer,&rdquo; appears on Q3 2024{" "}
        <T href={ENTITY.porterfield}>Porterfield, Fettig &amp; Sears</T>{" "}
        filings for the{" "}
        <A href={lda("1d16d789-4af0-4b7c-a04b-47d83aedd721")}>National
        Apartment Association</A>,{" "}
        <A href={lda("9d40396c-1c95-4283-90ac-3f39a2036158")}>MassMutual</A>,{" "}
        <A href={lda("7260f57e-4f5e-4895-95d6-ba2540aa5e84")}>Synchrony
        Financial</A> and the{" "}
        <A href={lda("7bba28ac-6646-4f25-84a7-d21a6ada2d41")}>National
        Automobile Dealers Association</A>. To Emmer&rsquo;s committee (
        <A href={fec("C00545749")}>C00545749</A>):{" "}
        <T href={ENTITY.naaPac}>NAA PAC</T> $10,000, $7,500, $10,000;{" "}
        <T href={ENTITY.massMutualPac}>MassMutual PAC</T> $10,000 in each
        cycle; Synchrony $10,000, $7,500, $10,000; and{" "}
        <T href={ENTITY.nadaPac}>NADA&rsquo;s PAC</T> $3,500 in the 2022
        cycle, then $10,000 in 2024 (November 21, 2023 and October 2, 2024)
        and $10,000 in 2026.
      </p>

      <H2>What to make of it</H2>
      <p className={P}>
        In every case above the PAC was giving before the filing that names
        the former staffer. In most, the amount then rose to the maximum and
        stayed there. That is the shape of the whole dataset: a 64%
        continuation rate, a higher gift rate, a higher gift. The records do
        not show a former chief of staff opening a locked door. They show a
        door that was already open, and cheques that grow to the legal
        maximum once the former staffer&rsquo;s name is on the client&rsquo;s
        filings.
      </p>
      <p className={P}>
        None of this is hidden. The disclosure field exists because Congress
        decided in 1995 that the public should know who its former staff now
        work for. The FEC publishes every PAC cheque. The two records sat in
        separate databases, in separate formats, under separate agencies, and
        that separation is the system working as designed. Readers should
        start from the member&rsquo;s entity page, read the filings linked
        above, and ask the question the two records cannot answer alone: what
        the client was asking for when the cheque arrived.
      </p>

      <H2>Method</H2>
      <p className={P}>
        Source rows are the 291,688 lobbyist-by-filing rows in the
        tracker&rsquo;s Senate LDA table (147,116 filings, 2023 to 2026). The
        covered-position text was parsed with a rule-based parser built
        against 500 randomly drawn, hand-labelled rows; half were used to
        tune it and half held out. On the held-out half it finds the right
        office with 94.2% precision and 94.5% recall, and the right job and
        office with 84.2% precision and 91.3% recall. Member names were
        resolved to bioguide ids against the unitedstates
        congress-legislators files (compiled from House and Senate records,
        fetched November 11, 2026): 8,873 of 10,185 member references
        (87.1%), and 2,593 of 3,032 committee references (85.5%). Clients
        were matched to PACs through the FEC committee master files by exact
        name; 18.7% of the clients of these lobbyists have a matching federal
        PAC. Giving is from the FEC&rsquo;s bulk committee-to-candidate
        files for the 2022, 2024 and 2026 cycles, downloaded November 11,
        2026, direct contributions only, refunds netted; independent
        expenditures are excluded and none of these PACs made any.
        Contributions in the cases were re-checked against the OpenFEC API
        the same day. The tracker&rsquo;s own donations table does not hold
        these PAC rows, so entity links are for navigation. Every table,
        query and script is in the companion report, with the labelled
        sample, so the figures can be re-run as the 2026 files grow.
        Revolving-door employment and PAC giving to a former employer are
        lawful and common; this study describes rates and dates and makes no
        claim about any official act.
      </p>
    </div>
  );
}
