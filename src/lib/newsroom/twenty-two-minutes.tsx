// src/lib/newsroom/twenty-two-minutes.tsx
// "Twenty-Two Minutes" — original QPQ Tracker case study on the American
// sugar program and the money that defends it. Text approved via Google Doc
// review 2026-07-30 with additional sections requested in editorial notes
// (Cuban origins, subsidy history, Jamaican cutters, health costs, the
// Rubio callout). Every tracker figure links to its live entity page; every
// external claim carries its published source. Two short quotations appear
// under fair use with attribution: the Bluhdorn lawyer's five words from
// Vanity Fair (Feb. 2001) and Rubio's autobiography line via Bloomberg
// (Jan. 28, 2016). Litigation posture: sequence not causation, court and
// government documents preferred, denials and reversals reported.

import React from "react";
import type { NewsroomArticleMeta } from "./index";

export const twentyTwoMinutesMeta: NewsroomArticleMeta = {
  slug: "twenty-two-minutes",
  title: "Twenty-Two Minutes",
  source: "Anti-Corruption Action",
  author: "Anti-Corruption Action",
  publishedAt: "2026-07-30",
  republishedAt: "2026-07-30",
  originalUrl: "https://www.purchasingpolicy.org/newsroom/twenty-two-minutes",
  summary:
    "Money, the American sugar program, and the defense of a protected " +
    "market. On Presidents' Day 1996, hours after Al Gore proposed a " +
    "penny-a-pound tax on sugar to repair the Everglades, the President " +
    "spent twenty-two minutes on the phone with Alfonso Fanjul. This case " +
    "study traces the machine that call was defending, from the cane " +
    "fields of pre-revolutionary Cuba to the 2024 checks in the QPQ " +
    "Tracker, through government documents, court records, and the " +
    "tracker's own data.",
  licenseNote:
    "This is an original Quid Pro Quo Tracker case study by Anti-Corruption " +
    "Action, a 501(c)(3). Except where a court or federal agency found " +
    "otherwise, the conduct described is lawful and publicly disclosed, and " +
    "no violation of law is alleged.",
  hasAnalysis: false,
  original: true,
};

/* ---------- palette: raw sugar / cane ---------- */
const INK = "#1C1410";
const CANE = "#8A5A20";
const CANE_DEEP = "#6B4013";
const PAPER = "#FBF7F0";
const RULE = "#E4D9C8";
const MUTED = "#8A7B66";

function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#8A5A20] underline decoration-[#DCC49A] underline-offset-2 hover:decoration-[#8A5A20]"
    >
      {children}
    </a>
  );
}

/** Tracker link — internal, no new tab. */
function T({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="text-[#8A5A20] underline decoration-[#DCC49A] underline-offset-2 hover:decoration-[#8A5A20]"
    >
      {children}
    </a>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2
      className="text-[20px] leading-[1.25] font-semibold tracking-[-0.02em] mt-10 mb-3"
      style={{ color: INK }}
    >
      {children}
    </h2>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[15.5px] leading-[1.75] mb-4" style={{ color: "#2A241C" }}>
      {children}
    </p>
  );
}

const ENTITY = {
  floridaCrystals: "/entity/f49587d5-7666-4e75-95b4-e63ac9eba6b6",
  usSugar: "/entity/984326dd-eb71-413e-a155-2a65444ba7a4",
  amCrystalPac: "/entity/1e5d7c6e-3551-41e2-8740-9b86c9a448a2",
  caneLeaguePac: "/entity/664d2c9e-ad2e-4e03-9c16-f4dd1d04df10",
  maga: "/entity/6e80b500-d6b3-40ae-b5b0-d4149e070a16",
  projectRescue: "/entity/66abf76c-64eb-4814-b02f-cb6f57b2923d",
  thompson: "/entity/8c0c9f01-00b5-4410-b4c7-4a4ad287eff9",
  klobuchar: "/entity/e65117a9-9584-43e5-a3cd-8bb77c013392",
  dscc: "/entity/0ced9c94-4890-4ed5-be87-959a9d7e87b9",
  beetAssn: "/entity/4d3ac0d3-ca90-4d1a-ae15-9be9180b7770",
  amCrystalCo: "/entity/26899b40-18b3-4f42-82d0-e8b8338ff3e6",
  sugarAlliance: "/entity/5a6d467e-a16e-49d3-8c38-7a7a8891f614",
  soMinnBeet: "/entity/16cadcca-6f81-4f76-a515-8d5c308d6d7f",
  flCrystalsLobby: "/entity/9581c126-874e-49a3-b8f7-144093ba9785",
  fscl: "/entity/fae66da4-5240-4804-8356-03f945704a32",
};

const SRC = {
  starr: "https://www.govinfo.gov/content/pkg/CDOC-105hdoc310/pdf/CDOC-105hdoc310.pdf",
  klein: "https://www.motherjones.com/politics/1998/11/sweet-rewards/",
  gao: "https://www.gao.gov/products/gao-24-106144",
  jama2016: "https://jamanetwork.com/journals/jamainternalmedicine/article-abstract/2548255",
  siegel: "https://jamanetwork.com/journals/jamainternalmedicine/fullarticle/2530901",
  wro: "https://www.cbp.gov/newsroom/national-media-release/cbp-issues-withhold-release-order-central-romana-corporation",
  wroLifted: "https://www.strtrade.com/trade-news-resources/str-trade-report/trade-report/march/forced-labor-order-on-major-sugar-producer-modified",
  mj2021: "https://www.motherjones.com/politics/2021/09/sugar-central-romana-fanjul-dominican-republic/",
  brenner: "https://www.vanityfair.com/news/2001/02/floridas-fanjuls-200102",
  npr2008: "https://www.npr.org/2008/06/24/91853375/florida-gains-everglades-land-from-u-s-sugar",
  crs: "https://www.everycrsreport.com/reports/R41383.html",
  tcpalm2016: "https://archive.tcpalm.com/news/indian-river-lagoon/politics/marco-rubio-rick-scott-are-top-recipients-of-sugar-contributions-36708251-99bb-3b77-e053-0100007f41b-386087411.html",
  tcpalmCozy: "https://www.tcpalm.com/story/news/politics/elections/2016/11/03/marco-rubio-fanjul-sugar-family/92475664/",
  bloomberg: "https://www.bloomberg.com/politics/articles/2016-01-28/rubio-s-deep-sugar-ties-frustrate-conservatives",
  phoenix: "https://floridaphoenix.com/tag/project-rescue-america/",
  rmn: "https://migration.ucdavis.edu/rmn/more.php?id=2567",
  hahamovitch: "https://www.tandfonline.com/doi/abs/10.1080/03066150802682029",
  sunSentinel: "https://www.sun-sentinel.com/1986/12/08/cutters-unrest-blamed-on-a-few/",
  wapo1989: "https://www.washingtonpost.com/archive/lifestyle/1989/09/17/the-bitter-lot-of-the-sugar-cane-cutter/4f350f11-42d2-49e0-a9cc-92bff3faff24/",
  hrw: "https://www.hrw.org/reports/pdfs/d/domnrep/domrep.906/domrep906full.pdf",
  reveal: "https://revealnews.org/podcast/the-bitter-work-behind-sugar-2022/",
};

/* ---------- charts ---------- */

const LOBBY = [
  { name: "U.S. Beet Sugar Assn.", href: ENTITY.beetAssn, v: 8.87 },
  { name: "American Crystal Sugar", href: ENTITY.amCrystalCo, v: 8.47 },
  { name: "American Sugar Alliance", href: ENTITY.sugarAlliance, v: 5.96 },
  { name: "So. Minn. Beet Sugar Co-op", href: ENTITY.soMinnBeet, v: 3.72 },
  { name: "Florida Crystals", href: ENTITY.flCrystalsLobby, v: 3.58 },
  { name: "Florida Sugar Cane League", href: ENTITY.fscl, v: 0.84 },
];

function LobbyChart() {
  const W = 680;
  const rowH = 34;
  const H = LOBBY.length * rowH + 26;
  const max = 9.5;
  const x0 = 210;
  return (
    <figure className="my-7">
      <figcaption className="text-[12px] font-semibold mb-1" style={{ color: INK }}>
        The defense, priced. Federal lobbying reported by sugar clients, 2023 through 2025
      </figcaption>
      <p className="text-[11.5px] mb-2" style={{ color: MUTED }}>
        Lobbying Disclosure Act filings as ingested in QPQ Tracker. The filings name the
        farm bill and the sugar program in plain language. Each bar links to the client&apos;s entity page.
      </p>
      <div className="overflow-x-auto rounded-md" style={{ border: `1px solid ${RULE}`, background: "#fff" }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[600px] w-full" role="img"
          aria-label="Bar chart of sugar industry lobbying totals 2023 to 2025">
          {LOBBY.map((d, i) => {
            const y = 10 + i * rowH;
            const w = ((W - x0 - 70) * d.v) / max;
            return (
              <g key={d.name}>
                <a href={d.href}>
                  <text x={x0 - 8} y={y + 15} textAnchor="end" fontSize="11.5" fill={CANE_DEEP}
                    style={{ textDecoration: "underline" }}>
                    {d.name}
                  </text>
                </a>
                <rect x={x0} y={y} width={w} height={20} rx={2} fill={CANE} opacity={0.85} />
                <text x={x0 + w + 6} y={y + 14.5} fontSize="11.5" fill={INK} fontWeight={600}>
                  ${d.v.toFixed(2)}M
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

const TIMELINE: { yr: string; label: string; kind: "threat" | "money" }[] = [
  { yr: "1959", label: "Castro expropriates the family's 150,000 Cuban acres", kind: "threat" },
  { yr: "1961", label: "Embargo. Everglades drained, Osceola Farms' first crop", kind: "money" },
  { yr: "1974", label: "Market collapses. Guaranteed loans become the program", kind: "money" },
  { yr: "1984", label: "Fanjuls buy Gulf & Western's sugar lands for $240M", kind: "money" },
  { yr: "1986", label: "Cutters strike at Okeelanta. ~300 deported in the Dog War", kind: "threat" },
  { yr: "1992", label: "Judge orders back wages for cutters. Mills appeal, pay nothing", kind: "threat" },
  { yr: "1996", label: "Gore's penny tax. The 22-minute call. Miller loses 217-208", kind: "threat" },
  { yr: "2008", label: "Crist announces $1.75B buyout of U.S. Sugar's 187,000 acres", kind: "threat" },
  { yr: "2010", label: "Deal closes at 26,800 acres. Industry money backs Rubio", kind: "money" },
  { yr: "2022", label: "CBP bars Central Romana sugar over forced-labor indicators", kind: "threat" },
  { yr: "2024", label: "Florida Crystals writes MAGA Inc. a $1,000,000 check", kind: "money" },
  { yr: "2025", label: "The import ban is quietly lifted. No explanation given", kind: "money" },
];

function MachineTimeline() {
  const W = 680;
  const rowH = 30;
  const H = TIMELINE.length * rowH + 20;
  return (
    <figure className="my-7">
      <figcaption className="text-[12px] font-semibold mb-1" style={{ color: INK }}>
        The machine, 1959 to 2025. Threats to the position, and what followed
      </figcaption>
      <p className="text-[11.5px] mb-2" style={{ color: MUTED }}>
        Dark markers are moments the position was threatened. Amber markers are the
        machine answering. Sources for each entry appear in the text.
      </p>
      <div className="overflow-x-auto rounded-md" style={{ border: `1px solid ${RULE}`, background: "#fff" }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[600px] w-full" role="img"
          aria-label="Timeline of threats to the sugar program and industry responses, 1959 to 2025">
          <line x1={64} y1={8} x2={64} y2={H - 8} stroke={RULE} strokeWidth={2} />
          {TIMELINE.map((d, i) => {
            const y = 18 + i * rowH;
            const fill = d.kind === "threat" ? INK : CANE;
            return (
              <g key={d.yr + d.label}>
                <text x={52} y={y + 4} textAnchor="end" fontSize="11.5" fontWeight={700} fill={fill}>
                  {d.yr}
                </text>
                <circle cx={64} cy={y} r={5} fill={fill} />
                <text x={80} y={y + 4} fontSize="11.5" fill="#2A241C">
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

function RubioCallout() {
  return (
    <aside
      className="my-9 rounded-lg px-7 py-6"
      style={{ background: INK, borderLeft: `5px solid ${CANE}` }}
    >
      <p className="text-[11px] uppercase tracking-[0.18em] mb-3" style={{ color: "#C9A972" }}>
        In his own words
      </p>
      <p className="text-[22px] leading-[1.4] font-serif" style={{ color: PAPER }}>
        &ldquo;for believing in me early on when few did&rdquo;
      </p>
      <p className="text-[12.5px] mt-4 leading-[1.6]" style={{ color: "#B7A68C" }}>
        Marco Rubio, thanking the Fanjul family in his autobiography, as reported by{" "}
        <a href={SRC.bloomberg} target="_blank" rel="noopener noreferrer"
          style={{ color: "#DCC49A", textDecoration: "underline" }}>
          Bloomberg
        </a>
        , January 28, 2016. Treasure Coast Newspapers{" "}
        <a href={SRC.tcpalmCozy} target="_blank" rel="noopener noreferrer"
          style={{ color: "#DCC49A", textDecoration: "underline" }}>
          reported
        </a>{" "}
        that Rubio has credited the family with helping him win his Senate seat. With his
        supporting super PAC, he received{" "}
        <a href={SRC.tcpalm2016} target="_blank" rel="noopener noreferrer"
          style={{ color: "#DCC49A", textDecoration: "underline" }}>
          $486,765
        </a>{" "}
        in sugar industry support, most of it from the Fanjuls.
      </p>
    </aside>
  );
}

/* ---------- body ---------- */

export function TwentyTwoMinutesBody() {
  return (
    <div style={{ background: PAPER, margin: "-1rem", padding: "1rem" }}>
      <div className="max-w-none">
        <p className="text-[13px] italic mb-8 mt-2" style={{ color: MUTED }}>
          Money, the American sugar program, and the defense of a protected market
        </p>

        <H2>Presidents&apos; Day, 1996</H2>
        <P>
          On the morning of February 19, 1996, Vice President Al Gore stood in Everglades
          National Park and announced a plan to levy a tax of one cent per pound on Florida
          sugar growers. The proceeds would help fund a cleanup of the Everglades, whose
          waters had been degraded by decades of agricultural runoff flowing south from the
          cane fields below Lake Okeechobee. The announcement and the sequence of events that
          followed it that afternoon were reconstructed in detail by Jeffrey Klein in Mother
          Jones in November 1998, working from White House phone logs that had entered the
          public record.
        </P>
        <P>
          A few hours after Gore spoke, a call came in to the White House for the President.
          The <A href={SRC.starr}>Starr Report</A>, House Document 105-310, records what
          happened next. &ldquo;Consistent with Ms. Lewinsky&apos;s recollection of a call
          from a sugar grower named &lsquo;Fanuli,&rsquo; the President talked with Alfonso
          Fanjul of Palm Beach, Florida, from 12:42 to 1:04 p.m.&rdquo; Twenty-two minutes,
          on a federal holiday, within hours of the announcement. Alfonso Fanjul was chairman
          and chief executive of Flo-Sun, the family sugar enterprise that held Florida
          Crystals. The primary document confirms that this call occurred and lasted
          twenty-two minutes. It happened the day the administration proposed making sugar
          growers pay for the Everglades.
        </P>
        <P>
          We know the White House quietly set the plan aside, if not why. When it resurfaced
          that November as a Florida ballot initiative, the sugar industry spent an estimated
          $25 million against it. It failed. Klein <A href={SRC.klein}>reported</A> that the
          Fanjuls contributed roughly $3.6 million to that campaign, and that a Fanjul
          company, Flo-Sun Land, sent the Clinton campaign a $50,000 contribution timed close
          enough to Election Day that it would not surface in press coverage before the vote.
        </P>
        <P>This paper is about the machine that twenty-two minutes of presidential time was spent defending.</P>
        <P>
          The American sugar program is one of the oldest and most durable market protections
          in the federal code. It has survived free-trade administrations of both parties,
          repeated reform amendments, its own economics, and every farm bill since 1981. The
          record assembled below, from government documents, court records, and the QPQ
          Tracker&apos;s own data, supports a simple description.
        </P>

        <MachineTimeline />

        <H2>Out of Cuba</H2>
        <P>
          The Fanjuls did not arrive in Florida as strangers to sugar. Through marriage the
          family led the G&oacute;mez-Mena empire, one of the largest sugar holdings in
          pre-revolutionary Cuba, with 150,000 acres and ten mills. Marie Brenner&apos;s
          February 2001 Vanity Fair investigation,{" "}
          <A href={SRC.brenner}>In the Kingdom of Big Sugar</A>, records the family&apos;s
          standing among the island&apos;s nine great sugar clans. The Lobos were considered
          the most decent of them. The G&oacute;mez-Menas had a reputation for ruthlessness.
          While the young Alfy and Pepe Fanjul attended dances at the Havana Yacht Club,
          Brenner wrote, Cuba&apos;s half million cane cutters virtually starved for the six
          months of each year the harvest did not employ them. Havana&apos;s Museum of the
          Revolution today devotes display cases to conditions in the sugar fields, and
          presents them as part of what brought the Batista government down. The anger of the
          cane fields was fuel for Castro&apos;s revolution, and in 1959 the revolution
          arrived at the family&apos;s door. Rebels laid their machine guns on the conference
          table at the headquarters on the street named for the family&apos;s patriarch,
          circled the wall map, and announced that all of it now belonged to the state. The
          childhood home of Alfy and Pepe Fanjul is today one of Fidel Castro&apos;s former
          residences.
        </P>
        <P>
          The family fled to Florida and landed inside an extraordinary piece of timing.
          After Castro&apos;s victory the United States embargoed Cuban sugar, stripped Cuba
          of its American sugar quota, and created what Brenner describes as massive
          incentives for domestic production, an economic campaign aimed squarely at the
          island&apos;s one great export. Engineers were draining thousands of acres of
          Everglades swamp, the continuation of the Army Corps of Engineers&apos; Central and
          Southern Florida flood-control project that had carved the Everglades Agricultural
          Area out of the marsh, and U.S. Sugar was expanding rapidly onto the new land. The
          Fanjuls bought three dilapidated Louisiana mills for $165,000, barged them to a
          4,000-acre parcel called Osceola Farms, and took their first crop in the 1961-62
          season. The empire that Castro seized was rebuilt on drained American wetland,
          financed in part by an American policy of making sugar grown against Cuba pay.
        </P>

        <H2>The subsidy program</H2>
        <P>
          Sugar protection is nearly as old as the republic. Congress taxed imported sugar
          from 1789, set import quotas from the Depression onward under the Sugar Act of
          1934, and kept some version of quota protection in place until the Act lapsed in
          1974. What happened next created the modern program. A 1974 price spike drove the
          industry into overproduction and the bottom fell out of the market. The government
          rushed in with guaranteed loans and financing, and Brenner records the industry
          realization that followed. If prices fell short, growers could forfeit their crops
          to the government and could not lose money converting cattle or vegetable acreage
          to cane. The 1981 farm bill wrote the arrangement into Title I, where it has lived
          ever since.
        </P>
        <P>
          The mechanics interlock. The Department of Agriculture makes nonrecourse loans to
          processors at a statutory floor price, which growers can satisfy by forfeiting
          sugar rather than repaying cash. This sets an artificial price floor for the US
          sugar industry, regardless of global market conditions. The US sugar market has a
          guaranteed minimum. The global market does not. Tariff-rate quotas then erect trade
          barriers by restricting the amount of foreign sugar that can enter before
          prohibitive duties apply. And when supply still outruns demand, the Feedstock
          Flexibility Program directs the government to buy surplus sugar and resell it to
          ethanol producers at a loss.
        </P>
        <P>
          The domestic price holds reliably above the world price. Because Americans pay for
          it in higher grocery, health and manufacturing prices rather than as an
          appropriation, it appears in no budget line. The health share of that bill is
          measurable. A 2016 study in JAMA Internal Medicine by CDC researchers,{" "}
          <A href={SRC.siegel}>Siegel and colleagues</A>, found that US adults who consumed
          the most calories from subsidized food commodities, sugar prominent among them,
          had a 14 to 41 percent higher probability of obesity, abnormal blood sugar,
          elevated CRP and other cardiometabolic risk factors than those who consumed the
          least.
        </P>
        <P>
          Said plainly, losing money as a US sugar producer is almost impossible. American
          fiscal hawks do not notice because this US government support is not a simple
          transfer payment. Instead of stemming from simple wealth redistribution, the
          culprit is market manipulation created by political interference. That political
          interference comes at the behest of the American sugar industry.
        </P>
        <P>
          In its October 2023 report, <A href={SRC.gao}>GAO-24-106144</A>, the Government
          Accountability Office estimated the value of intervention for America&apos;s sugar
          producers. According to the GAO, they receive an estimated $1.4 to $2.7 billion per
          year in additional benefits from the program, and studies the GAO reviewed put the
          cost to consumers at $2.5 to $3.5 billion per year. Roughly forty-five
          congressional districts grow sugar, but every American buys food. The concentrated
          benefit set against a diffuse cost is the textbook condition under which a small
          industry can outspend and outlast the general public, and the sugar industry is the
          textbook case.
        </P>
        <P>
          In 1998, Klein, citing the General Accounting Office, put the program&apos;s value
          to the Fanjul family alone at $65 million a year, flowing through Florida Crystals
          and the family&apos;s share of the American Sugar Refining group.
        </P>

        <H2>What the defense costs</H2>
        <P>
          Although the QPQ Tracker&apos;s lobbying coverage is currently limited to 2023
          through 2025, that period captures the current farm bill fight from filings under
          the Lobbying Disclosure Act. The{" "}
          <T href={ENTITY.beetAssn}>U.S. Beet Sugar Association</T> reported at least{" "}
          <T href={ENTITY.beetAssn}>$8.87 million</T> in lobbying spending.{" "}
          <T href={ENTITY.amCrystalCo}>American Crystal Sugar Company</T>, the Moorhead,
          Minnesota cooperative, reported <T href={ENTITY.amCrystalCo}>$8.47 million</T>. The{" "}
          <T href={ENTITY.sugarAlliance}>American Sugar Alliance</T>, the joint cane-and-beet
          trade association, reported <T href={ENTITY.sugarAlliance}>$5.96 million</T>. The{" "}
          <T href={ENTITY.soMinnBeet}>Southern Minnesota Beet Sugar Cooperative</T> reported{" "}
          <T href={ENTITY.soMinnBeet}>$3.72 million</T>.{" "}
          <T href={ENTITY.flCrystalsLobby}>Florida Crystals</T> reported{" "}
          <T href={ENTITY.flCrystalsLobby}>$3.58 million</T>. The{" "}
          <T href={ENTITY.fscl}>Florida Sugar Cane League</T> reported{" "}
          <T href={ENTITY.fscl}>$840,000</T>. The filings name their subject in plain
          language, over and over. Farm bill. Sugar program. Implementation of the 2018 sugar
          program. Legislation affecting the U.S. sugar program.
        </P>

        <LobbyChart />

        <P>
          The tracker also holds the sugar industry&apos;s itemized campaign giving.{" "}
          <T href={ENTITY.amCrystalPac}>American Crystal Sugar&apos;s PAC</T> has given{" "}
          <T href={ENTITY.amCrystalPac}>$1.18 million</T>. The{" "}
          <T href={ENTITY.caneLeaguePac}>American Sugar Cane League&apos;s PAC</T> has given{" "}
          <T href={ENTITY.caneLeaguePac}>$1.43 million</T>. The recipients concentrate
          exactly where a program written in the farm bill would predict.{" "}
          <T href={ENTITY.thompson}>Friends of Glenn Thompson</T>, the committee of the House
          Agriculture Committee chairman, received{" "}
          <T href={ENTITY.thompson}>$58,500</T> across seventeen contributions in 2023 and
          2024. <T href={ENTITY.klobuchar}>Klobuchar for Minnesota</T> received{" "}
          <T href={ENTITY.klobuchar}>$55,500</T> across eighteen. Jim Costa for Congress
          received $31,000. The <T href={ENTITY.dscc}>DSCC</T> has received{" "}
          <T href={ENTITY.dscc}>$282,500</T> from sugar PACs since 2015. Sugar money is
          rigorously bipartisan. The industry buys insurance and hedges.
        </P>
        <P>
          In July 2024, <T href={ENTITY.floridaCrystals}>Florida Crystals Corporation</T>{" "}
          gave <T href={ENTITY.floridaCrystals}>$1 million</T> to{" "}
          <T href={ENTITY.maga}>Make America Great Again Inc.</T>, the super PAC supporting
          Donald Trump&apos;s presidential campaign. In 2023 and 2024,{" "}
          <T href={ENTITY.usSugar}>United States Sugar Corporation</T> gave{" "}
          <T href={ENTITY.usSugar}>$500,000</T> in two checks, and Florida Crystals another{" "}
          <T href={ENTITY.floridaCrystals}>$250,000</T>, to{" "}
          <T href={ENTITY.projectRescue}>Project Rescue America</T>, the super PAC supporting
          Senator Rick Scott&apos;s re-election. Project Rescue America raised $10.76 million
          in that cycle, which makes the tracked sugar money roughly 7 percent of the
          committee&apos;s total.
        </P>
        <P>
          Reform, meanwhile, gets introduced and dies. The Sugar Reform Act, S.832, was
          introduced in March 2023. It did not advance. Instead, the 2018 sugar program
          carried forward under Public Law 115-334.
        </P>

        <H2>The machine at work</H2>
        <P>
          The clearest single demonstration of the machine at work remains the 1996 farm
          bill. That spring, Representative Dan Miller of Florida sponsored a measure to
          phase out the sugar program entirely. The coalition behind it was, on paper,
          unbeatable. Fiscal conservatives opposed the program, calling it corporate welfare.
          Food manufacturers opposed it because it inflated their input costs.
          Environmentalists opposed it because of the Everglades. Consumer advocates opposed
          it because it doubled retail sugar prices. Only those forty-five sugar districts
          had a constituent interest in keeping it.
        </P>
        <P>
          Still, the measure failed 217 to 208. Klein&apos;s reconstruction records that six
          members who had co-signed the bill switched their votes at the end, and five more
          did not vote. The Clinton White House, weeks after the Fanjul call, offered no
          support for the measure. Speaker Gingrich did not push his side either. What the
          leadership did instead was amend the farm bill so that $200 million of public money
          would go toward Everglades cleanup, removing the environmental pressure while
          leaving the program intact. Senator Bob Dole sponsored that provision in the Senate
          in the months before his presidential run. Jos&eacute; Fanjul served on Dole&apos;s
          campaign finance committee. Alfonso served as a co-chairman of the Clinton campaign
          in Florida in 1992.
        </P>
        <P>
          A proposal that threatened the program appeared. Money and access were applied. The
          proposal disappeared. A tracker built on itemized public records can document the
          pattern, every year.
        </P>

        <H2>The Everglades</H2>
        <P>
          The river of grass is fed by water that now passes through several hundred thousand
          acres of sugarcane in the Everglades Agricultural Area. Its restoration has been,
          for thirty years, hostage to an industry built, sustained and subsidized by the US
          government. The thread runs continuously from Gore&apos;s penny-a-pound proposal of
          1996 to the land fights of the last two decades, and the money followed the thread.
        </P>
        <P>
          In June 2008, Governor Charlie Crist announced what would have been the largest
          conservation land purchase in Florida history. The state would buy United States
          Sugar Corporation outright, 187,000 acres south of Lake Okeechobee, for $1.75
          billion, and then retire the land for restoration.{" "}
          <A href={SRC.npr2008}>NPR reported the announcement</A> on June 24, 2008. What
          closed, twenty-eight months later, was something else. After the financial crisis,
          litigation, and a sustained opposition campaign in which Florida Crystals fought
          the deal, the purchase closed in October 2010 at just 26,800 acres for $197
          million, per the <A href={SRC.crs}>Congressional Research Service</A>.
        </P>
        <P>
          Crist&apos;s political career and the deal&apos;s collapse ran on the same clock.
          The money moved as the deal shrank. A{" "}
          <A href={SRC.tcpalm2016}>Treasure Coast Newspapers analysis</A> published in July
          2016 found that sugar industry contributions since 2011 totaled $2.7 million across
          six Florida politicians and the state party apparatus. The two largest individual
          beneficiaries were Rick Scott, whose political committee received nearly $980,000,
          including almost $960,000 from U.S. Sugar, and Marco Rubio, who, with his
          supporting super PAC, received $486,765, mostly from the Fanjul family. Rubio took
          Crist&apos;s Senate seat in 2010 after Crist left the party, with the Fanjuls
          behind him from that first Senate run onward. He opposed completing the land
          purchase and argued for water storage north of the lake, the same position U.S.
          Sugar was advancing in newspaper advertisements at the time. Asked directly by a
          reporter in 2016 whether Fanjul money influenced that position, Rubio did not
          answer.
        </P>

        <RubioCallout />

        <H2>The cutters</H2>
        <P>
          The industry that Everglades drainage made possible was harvested by hand for
          thirty years, and the hands were rented from the Caribbean. Under the federal H-2
          guest worker program, Florida&apos;s sugar mills brought in roughly ten thousand
          cutters a season through the 1980s, most of them Jamaican, housed in remote camps
          on the farms. Alfy Fanjul himself told Brenner that the development of the
          farmworker program was what really made the business take off. The program&apos;s
          discipline was deportation. Cutters were assigned a task rate, a number of feet of
          cane to cut per hour. Those who fell behind were checked out and sent to sit on the
          bus. Three check-outs and a man could be fired and flown home, and Brenner records
          that men who refused work were marked with a code meaning do not rehire. In the
          entire Southeast, one Department of Labor official monitored the conditions.
        </P>
        <P>
          The wage arithmetic was the quiet part. As the{" "}
          <A href={SRC.rmn}>University of California&apos;s Rural Migration News</A>{" "}
          reconstructed from the litigation record, the mills&apos; job orders promised terms
          that worked out to $5.30 a ton, but the task rates were set in feet, only the
          companies knew the tonnage in each field, and the mills budgeted about $3.75 a ton.
          Class actions filed in 1989 on behalf of the cutters claimed roughly $100 million
          in back wages. In August 1992 a Florida judge agreed and ordered $1,000 to $1,500
          per cutter. U.S. Sugar settled its share for $5.6 million. The mills owned by the
          Fanjuls, Okeelanta and Atlantic, appealed instead, persuaded juries that the
          contracts had never explicitly promised a per-ton rate, and paid the cutters
          nothing.
        </P>
        <P>
          The men had little leverage to object. When cutters struck at Okeelanta in November
          1986, the response was police with dogs and the mass deportation of roughly three
          hundred workers, an episode contemporaneously reported by the{" "}
          <A href={SRC.sunSentinel}>Sun-Sentinel</A> and documented in the historian Cindy
          Hahamovitch&apos;s <A href={SRC.hahamovitch}>scholarship</A> on the program, where
          it is remembered as the Dog War. The Washington Post&apos;s 1989 report,{" "}
          <A href={SRC.wapo1989}>The Bitter Lot of the Sugar Cane Cutter</A>, noted that it
          had taken the Labor Department twelve years of litigation just to get toilets into
          the fields. After the wage lawsuits, the industry mechanized the entire Florida
          harvest within a few years, and the cutters were not needed at all. The sugar
          towns they left behind, Belle Glade, Pahokee and South Bay, remain among the
          poorest places in the United States.
        </P>

        <H2>The labor, offshore</H2>
        <P>
          The program&apos;s beneficiaries do not only grow sugar in Florida. Central Romana
          Corporation is the largest private landowner, employer, and sugar producer in the
          Dominican Republic, and its cane is overwhelmingly harvested by Haitian migrant
          workers. Mother Jones, in a{" "}
          <A href={SRC.mj2021}>September 2021 investigation</A> conducted with the Fund for
          Investigative Journalism, reported that Central Romana is owned in part by Alfonso
          and Pepe Fanjul, that the family acquired it in 1984, and that its raw sugar ships
          to the Fanjuls&apos; American Sugar Refining plant in Baltimore, where roughly one
          in seven tons arriving at the refinery originated at Central Romana&apos;s port.
        </P>
        <P>
          What the family bought in 1984 was already notorious. The operation came out of
          Gulf &amp; Western&apos;s Dominican holdings, and Brenner reports that a lawyer
          close to the conglomerate&apos;s late chairman, preparing the sugar business for
          sale, went down to inspect the cane cutters&apos; barracks and found them
          &ldquo;one degree short of Dachau.&rdquo; The next day, by his account, Alfy Fanjul
          walked in to buy. The family closed the $240 million acquisition, and the
          conditions outlived the change in ownership. Human Rights Watch documented forced
          Haitian labor in the Dominican harvest in{" "}
          <A href={SRC.hrw}>a 1990 report</A>. The Canadian Broadcasting Corporation&apos;s
          2005 documentary Big Sugar filmed cutters on Central Romana land working
          twelve-hour days for around two dollars.
        </P>
        <P>
          In November 2022, U.S. Customs and Border Protection issued a{" "}
          <A href={SRC.wro}>Withhold Release Order</A> against Central Romana, barring its
          sugar from American ports on information reasonably indicating forced labor. CBP
          stated that its investigation had identified five of the International Labour
          Organization&apos;s eleven indicators. Abuse of vulnerability. Isolation.
          Withholding of wages. Abusive working and living conditions. Excessive overtime.
          Central Romana has denied that its workers labor under forced conditions. Then, in
          March 2025, CBP <A href={SRC.wroLifted}>modified the order</A> without explanation,
          and its public listing now shows the ban inactive. The Dominican Republic&apos;s
          industry ministry welcomed what it described as the normalization of Dominican
          sugar&apos;s access to the American market. The Department of Labor&apos;s List of
          Goods Produced by Child Labor or Forced Labor has, throughout, included Dominican
          sugarcane.
        </P>

        <H2>The &ldquo;science&rdquo;</H2>
        <P>
          In 2016, researchers at the University of California, San Francisco published an
          analysis of the Sugar Research Foundation&apos;s internal documents in{" "}
          <A href={SRC.jama2016}>JAMA Internal Medicine</A>. They studied a 1965 project to
          fight the growing national concern about sugar&apos;s role in coronary heart
          disease.
        </P>
        <P>
          The foundation commissioned a literature review from three Harvard nutritionists
          and paid them $6,500, equivalent to about $48,900 in 2016 dollars. A two-part
          review published in the New England Journal of Medicine followed in 1967. The
          review discounted the evidence against sugar and directed suspicion toward fat. It
          did not disclose that the Sugar Research Foundation funded it. NEJM did not require
          such disclosures until 1984.
        </P>
        <P>
          The JAMA authors discussed documents showing that the industry paid for a review,
          shaped its scope, and received a conclusion favorable to sugar at the time the
          country was debating the question. The health consensus that followed, which
          treated fat as the villain and carbohydrates as safe, held for a generation. The
          bill for that generation is the one the CDC researchers priced in 2016, in the
          cardiometabolic profiles of the Americans who ate what the subsidies made cheap.
        </P>

        <H2>Reading it in the tracker</H2>
        <P>
          Every tracker figure in this paper resolves to a live entity page, and the claims
          above can be re-run against the underlying rows.{" "}
          <T href={ENTITY.floridaCrystals}>Florida Crystals Corporation</T> holds $1.26
          million in tracked giving, including the MAGA Inc. contribution.{" "}
          <T href={ENTITY.usSugar}>United States Sugar Corporation</T> holds $525,000,
          including both Project Rescue America checks. The merged{" "}
          <T href={ENTITY.amCrystalPac}>American Crystal Sugar Company PAC</T> and the{" "}
          <T href={ENTITY.caneLeaguePac}>American Sugar Cane League PAC</T> carry the
          committee giving, and <T href={ENTITY.maga}>Make America Great Again Inc.</T> and{" "}
          <T href={ENTITY.projectRescue}>Project Rescue America</T> carry the receipts. Each
          donation row carries its FEC source link.
        </P>
        <P>
          The tracker&apos;s FEC itemization window effectively begins in 2015 and is densest
          from 2023 onward, so the historical episodes above rest on the cited documents.
          Florida state money, where much of the industry&apos;s Tallahassee influence
          originates, is outside the tracker&apos;s current database. The Fanjul
          family&apos;s personal giving is spread across 28 fragmented tracker rows under
          various name spellings. Alfonso, Jos&eacute; senior, Jos&eacute; junior,
          Andr&eacute;s, Alexander, and Emilia Fanjul are different people and are kept
          separate. The rows sum, across all family variants, to roughly $1.8 million in the
          post-2015 window, a figure usable only with that fragmentation caveat attached
          until row-by-row verification against FEC records completes.
        </P>

        <H2>The shape of the machine</H2>
        <P>
          When a threat to the program appears, whether a phase-out amendment with majority
          logic behind it, a vice president&apos;s tax, a governor&apos;s land deal, a wage
          lawsuit, a scientific finding, or an import ban, money is then applied. A White
          House call and a well-timed contribution in 1996. A $25 million campaign against a
          ballot initiative. Contributions flowing to the politicians who decide whether the
          state completes a land purchase. Appeals that outlast the cutters who won at
          trial. A commissioned literature review. Seven-figure annual lobbying
          expenditures. The threat goes away. The program lives on. Wash. Rinse. Repeat.
          History and the tracker document how the same families and organizations paid at
          every decision point across six decades, ensuring the program&apos;s survival.
        </P>
        <P>
          The sugar program will be before Congress again in the next farm bill cycle. The
          lobbying filings for that fight are already in the tracker and are updated
          quarterly. The contributions are itemized nightly at the FEC. Whatever happens to
          the next reform amendment will be public and traceable here.
        </P>

        <H2>Sources</H2>
        <p className="text-[13px] leading-[1.8]" style={{ color: "#57503F" }}>
          <A href={SRC.starr}>Referral from Independent Counsel Kenneth W. Starr</A>, H. Doc.
          105-310, 105th Congress, 1998. Jeffrey Klein,{" "}
          <A href={SRC.klein}>Sweet Rewards</A>, Mother Jones, November 1998. Government
          Accountability Office, <A href={SRC.gao}>Sugar Program</A>, GAO-24-106144, October
          2023. Kearns, Schmidt, and Glantz,{" "}
          <A href={SRC.jama2016}>Sugar Industry and Coronary Heart Disease Research</A>, JAMA
          Internal Medicine 2016;176:1680-1685. Siegel et al.,{" "}
          <A href={SRC.siegel}>
            Association of Higher Consumption of Foods Derived From Subsidized Commodities
            With Adverse Cardiometabolic Risk
          </A>
          , JAMA Internal Medicine 2016;176(8):1124-1132. U.S. Customs and Border
          Protection, <A href={SRC.wro}>Withhold Release Order on Central Romana</A>,
          November 23, 2022, and the{" "}
          <A href={SRC.wroLifted}>March 2025 modification</A> as reported by Sandler, Travis
          &amp; Rosenberg. Sandy Tolan and Euclides Cordero Nuel,{" "}
          <A href={SRC.mj2021}>The High Human Cost of America&apos;s Sugar Habit</A>, Mother
          Jones, September 2021. Marie Brenner,{" "}
          <A href={SRC.brenner}>In the Kingdom of Big Sugar</A>, Vanity Fair, February 2001.
          Big Sugar, CBC, dir. Brian McKenna, 2005. Human Rights Watch,{" "}
          <A href={SRC.hrw}>Harvesting Oppression</A>, 1990.{" "}
          <A href={SRC.npr2008}>NPR</A>, June 24, 2008. Congressional Research Service,{" "}
          <A href={SRC.crs}>R41383</A>. Isadora Rangel, Treasure Coast Newspapers,{" "}
          <A href={SRC.tcpalm2016}>July 9, 2016</A> and{" "}
          <A href={SRC.tcpalmCozy}>November 3, 2016</A>.{" "}
          <A href={SRC.bloomberg}>Bloomberg</A>, January 28, 2016. Cindy Hahamovitch,{" "}
          <A href={SRC.hahamovitch}>
            Reform, Revolution, and the Secret Rebellion in Florida&apos;s Sugarcane Fields
          </A>
          , Journal of Peasant Studies, 2008, and No Man&apos;s Land (Princeton, 2011).{" "}
          <A href={SRC.sunSentinel}>Sun-Sentinel</A>, December 8, 1986.{" "}
          <A href={SRC.wapo1989}>The Washington Post</A>, September 17, 1989.{" "}
          <A href={SRC.rmn}>Rural Migration News</A>, UC Davis, March 2021.{" "}
          <A href={SRC.reveal}>Reveal</A>, The Bitter Work Behind Sugar, 2022. Florida
          Phoenix, <A href={SRC.phoenix}>September 12, 2024</A>. FEC committee records
          C00825851 and C00837427. Lobbying Disclosure Act filings 2023 through 2025 and the
          QPQ Tracker production database, queried July 29 and 30, 2026.
        </p>
      </div>
    </div>
  );
}
