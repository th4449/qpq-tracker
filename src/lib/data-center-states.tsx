// src/lib/data-center-states.tsx
// The written part of each state page in the data center study
// (/data-centers/[state]): a short account of who paid, who took it and
// what the state decided, drawn from section 6 of
// docs/reports/QPQ-Data-Center-Study.md. The figures in the prose are the
// report's, checked in its verification log; the page's own tables come
// from data_center_study_cache and are recomputed nightly. Texas carries a
// Hood County section, written from the county's own meetings as the local
// press reported them, because the county is where the state's 2026
// data center fight is being had.

import Link from "next/link";
import type { ReactNode } from "react";

export type StateSource = { label: string; url: string; date?: string };

export type StateSection = {
  id: string;
  title: string;
  sub?: string;
  body: ReactNode;
  sources?: StateSource[];
};

export type StatePage = {
  /** The page title, without the site name. */
  title: string;
  description: string;
  /** Three or four short paragraphs: the state's story in the study. */
  lede: ReactNode[];
  /** Where the state's narrative sits in the findings. */
  findings: string;
  /** Extra sections, below the measures. Texas has Hood County. */
  sections?: StateSection[];
  keywords?: string[];
};

const F = "/data-centers/findings";
const A = "text-[#2563EB] hover:underline";

export const STATE_PAGES: Record<string, StatePage> = {
  VA: {
    title: "Virginia data center money: who paid, who took it, what the state decided",
    description:
      "Dominion Energy's $33.8M to Virginia candidates and committees since 2023, the legislators and the Speaker who took it, and the data center bills, vetoes and State Corporation Commission orders that followed. Every figure from VPAP and the General Assembly's own roll calls.",
    findings: `${F}#s-6-2`,
    lede: [
      <>Virginia allows unlimited corporate contributions directly to candidates. The dominant payer is the utility that will sell the power. Dominion Energy&rsquo;s net giving to candidates and committees from 2023 to October 2026 is about $33.8M. The data center industry&rsquo;s own Virginia money is an order of magnitude smaller.</>,
      <>The Speaker&rsquo;s campaign and leadership PAC took $2.89M of it. The General Assembly then decided a dozen data center bills in 2024, 2025 and 2026. The sales-tax exemption survived every challenge. Cost allocation went to the State Corporation Commission&rsquo;s dockets, not to statute.</>,
      <>The Tracker has loaded every member&rsquo;s floor vote on every tracked Virginia bill, so each legislator&rsquo;s card below shows each substantive vote and its question beside what they were paid. The reversals came from voters and courts: Prince William&rsquo;s board chair lost her primary seven months after she voted for the Digital Gateway plan, and a court voided the three rezonings.</>,
    ],
    keywords: ["Dominion Energy", "Virginia General Assembly", "State Corporation Commission", "Digital Gateway"],
  },
  TX: {
    title: "Texas data center money: who paid, who took it, what the state decided",
    description:
      "Who paid for the data centers in Texas: Oncor, Vistra, NRG and CenterPoint PACs to Gov. Abbott and the authors of SB 6, the sales-tax exemption that survived, the 2026 permit halt, and the Hood County fight over eight proposed data centers. Every figure from Texas Ethics Commission filings.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Texas bars corporate gifts to candidates. Most company money reaches them through PACs, and executives give separately with their own cheques. Oncor&rsquo;s state PAC gave Gov. Greg Abbott $300,000, Vistra&rsquo;s $150,000 and NRG&rsquo;s $75,000. Black Mountain Power&rsquo;s $500,000 to him in November 2025 and Skybox Datacenters&rsquo; $25,000 are filed as from the companies. Oncor&rsquo;s chief executive gave him $655,000 personally and Energy Transfer&rsquo;s chairman $2.26M. Executive money is a different money type and sits outside the payer total on this page.</>,
      <>Sen. Phil King wrote SB 1015 in 2023, which let Oncor file for rate increases twice a year, and SB 6 in 2025, the large-load interconnection law. Oncor&rsquo;s PAC gave him $30,000. Oncor&rsquo;s chief executive gave him $20,000 nine days after SB 1015 was signed and $20,000 ten days after SB 6 was signed, each within the first nine days after the post-session fundraising moratorium lifted. Every gatekeeper of SB 6 took utility PAC money in 2023 to 2026. No repeal of the sales-tax exemption reached a floor.</>,
      <>The exemption stands. The Comptroller put its cost at more than $1.3B in fiscal 2026 and $3.2B over two years. Then the money and the policy parted. In June 2026 Abbott told the utility commission that data centers must bring their own power and pay their own costs. At the end of June he said they should be prohibited from rural neighborhoods. On August 3 he ordered an audit of ERCOT&rsquo;s interconnection queue. On September 21 he directed TCEQ to halt data center permits until the audits finish.</>,
      <>Meta&rsquo;s treasury money went to Forge the Future, its own Texas committee: $1.37M in February 2026. Meta, Google and Crusoe gave nothing to Abbott, Patrick, King, Schwertner or Hunter in the filings.</>,
    ],
    keywords: ["Texas Ethics Commission", "SB 6", "Oncor", "Greg Abbott", "Phil King", "Hood County", "Granbury", "Comanche Circle", "ERCOT"],
    sections: [
      {
        id: "hood-county",
        title: "Hood County",
        sub: "Eight proposed data centers in a county of 62,000, a commissioners court that would not pause them, and the state law it says ties its hands.",
        body: (
          <>
            <p>
              Hood County sits an hour southwest of Fort Worth, around Granbury and the lake. By June 2026 developers had proposed eight
              data centers there, more than 7,600 acres in all. Seven went to the county. The eighth was annexed into the City of Granbury.
              The largest is Comanche Circle, about 2,100 acres on the Paluxy River valley, from Sailfish Investors of Florida. Its developer
              told the county that Comanche Circle and two smaller projects could draw up to 3 gigawatts, about the load of 3 million homes.
            </p>
            <p>
              The county&rsquo;s record on it runs through its own meetings. In July 2025 the court voted 3-1, on a nonbinding motion, to send a
              letter of support for Project Patriot. Commissioner Nannette Samuelson dissented. On January 13, 2026 the court tabled a moratorium
              and gave Comanche Circle conditional approval. Commissioner Dave Eagle was the lone dissent. In February the court rejected a
              moratorium twice, 3-2 each time. The county attorney advised against it. State Sen. Paul Bettencourt of Houston and State Rep.
              Jared Patterson wrote that counties have no such authority and urged the Attorney General to act if one tried. The county asked
              the Attorney General for an opinion instead. By June it had not come.
            </p>
            <p>
              On June 9, 2026 the court approved the Comanche Circle concept plan without conditions, 3-1. Samuelson dissented. Eagle was
              absent. Outside counsel told the court the engineering questions residents raised belong to a later stage. Days earlier, Hill
              County had rescinded its own moratorium after a developer sued it for $100M. On October 13 the court turned the other way. It
              rejected Sailfish&rsquo;s settlement offer 3-1 and denied its permit appeal 4-0. The developer told the court that Subchapter K of
              the Local Government Code limits what a county may regulate, and warned of a $100M suit.
            </p>
            <p>
              A separate fight predates the data centers. MARA runs a bitcoin mine behind the meter at the Wolf Hollow gas plant in Granbury.
              In October 2024 residents, as Citizens Concerned About Wolf Hollow, sued Marathon Digital Holdings in Hood County district
              court over the noise. The case was still in discovery in September 2025. A cryptomine is not a data center under the study&rsquo;s
              definition, but it is the county&rsquo;s first experience of a large load next to homes.
            </p>
            <h4 className="text-[14px] font-semibold text-[#10132A] mt-5 mb-2">What the Tracker can and cannot show here</h4>
            <p>
              County officials file their campaign finance reports with the county clerk, not the Texas Ethics Commission. The Tracker holds no
              Hood County commissioner&rsquo;s receipts and makes no claim about them. What it holds is the state filings. Hood County is in
              Senate District 22 and House District 59. Brian Birdwell of Granbury held the Senate seat until May 2026, when he resigned
              for a Pentagon post. The special election to replace him was set for November 3. His filings show{" "}
              <Link href="/entity/33d7f7e9-ff65-4825-a3aa-04339ba2ff7f" prefetch={false} className={A}>$8,000 from the payer set</Link> in 2023 to 2026, Oncor&rsquo;s
              state PAC $5,000 and NRG&rsquo;s PAC $3,000. Rep. Shelby Slawson of Stephenville shows{" "}
              <Link href="/entity/03c3c7aa-e59e-439f-bcfd-e7717e5d794e" prefetch={false} className={A}>$11,500</Link>: Oncor $6,500 across three cheques, Energy
              Transfer $2,000, NRG&rsquo;s PAC $2,000 and Vistra&rsquo;s PAC $1,000. Neither figure is large by the standards of this page. The
              decisions that shaped the county&rsquo;s position were made in Austin, in{" "}
              <a href="#what-they-did" className={A}>SB 6, the exemption statutes and the governor&rsquo;s 2026 directives</a>, listed above,
              and by <Link href="/entity/8ff57270-5113-4ab2-b758-89d6a9fb4fef" prefetch={false} className={A}>the senator who wrote SB 6</Link>.
            </p>
            <p>
              Readers in Hood County should start from the commissioners court&rsquo;s own agendas and minutes, then the state legislators&rsquo;
              entity pages, then the Texas Ethics Commission for anything the Tracker has not loaded.
            </p>
          </>
        ),
        sources: [
          { label: "Texas Tribune, The 8 data centers that could transform one Texas county", url: "https://www.texastribune.org/2026/06/02/texas-data-centers-hood-county-local-control-rural-water-power/", date: "June 2, 2026" },
          { label: "FOX 4, Hood County once again rejects moratorium on data centers", url: "https://www.fox4news.com/news/hood-county-once-again-rejects-moratorium-data-centers", date: "February 24, 2026" },
          { label: "Public Citizen, Hood County residents left vulnerable as commissioners reject data center moratorium", url: "https://www.citizen.org/news/hood-county-residents-left-vulnerable-as-commissioners-reject-data-center-moratorium/", date: "February 10, 2026" },
          { label: "KERA, Hood County approves Comanche Circle data center without conditions after contentious meeting", url: "https://www.kera.org/2026/06/09/hood-county-approves-comanche-circle-data-center-without-conditions-after-contentious-meeting/", date: "June 9, 2026" },
          { label: "Hood County News, Hood County rejects data center settlement offer, permit appeal", url: "https://www.southtexasnews.com/hood_county_news/news/hood-county-rejects-data-center-settlement-offer-permit-appeal/article_75b973f4-956e-4160-a0ad-c4dfb5f937d7.html", date: "October 16, 2026" },
          { label: "Texas Tribune via Houston Public Media, Gov. Greg Abbott calls for ban on data center development in rural Texas neighborhoods", url: "https://www.houstonpublicmedia.org/articles/infrastructure/2026/07/01/555991/texas-abbott-data-center-development-ban-rural-communities/", date: "July 1, 2026" },
          { label: "Earthjustice, Granbury residents sue local bitcoin mine over health-threatening noise pollution", url: "https://earthjustice.org/press/2024/granbury-residents-sue-local-bitcoin-mine-over-health-threatening-noise-pollution", date: "October 7, 2024" },
          { label: "Earthjustice, motion to compel in Citizens Concerned About Wolf Hollow v. MARA", url: "https://earthjustice.org/press/2025/granbury-residents-demand-answers-from-maras-bitcoin-mine-as-lawsuit-over-noise-nuisance-continues", date: "September 3, 2025" },
          { label: "Texas Senate membership directory (District 22 counties)", url: "https://senate.texas.gov/directory.php" },
          { label: "Texas House, Rep. Slawson, District 59 (counties represented)", url: "https://house.texas.gov/members/4055" },
          { label: "Texas Tribune, Special election set for Brian Birdwell's open Texas Senate seat", url: "https://www.texastribune.org/2026/05/18/texas-brian-birdwell-assistant-secretary-defense-department/", date: "May 18, 2026" },
        ],
      },
    ],
  },
  GA: {
    title: "Georgia data center money: who paid, who took it, what the state decided",
    description:
      "Georgia Power's $1.1M to Gov. Kemp's leadership committee, the veto that kept the data center sales-tax exemption, the Public Service Commission's gas certifications, and the 2025 election that removed the commissioners. Every figure from Georgia's own filings.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Georgia Power gave Gov. Brian Kemp&rsquo;s leadership committee $1,125,000 in six gifts from November 2023 to June 2026. $50,000 came before his veto of HB 1192. $1,075,000 came after it. The Data Center Coalition lobbied for the veto.</>,
      <>HB 1192 would have suspended the data center sales-tax exemption for two years. The House passed it 96-71 and the Senate 29-22. Kemp vetoed it on May 7, 2024. The exemption is preserved through 2031.</>,
      <>In November 2025 voters removed the two Public Service Commission incumbents on the ballot. On December 19, 2025, before their successors took office, the commission certified about 10 gigawatts of new generation on data center demand. About 20 data center bills then failed in the 2026 session. Every member&rsquo;s vote on HB 1192 is loaded, so the legislators&rsquo; cards below show the vote beside the money.</>,
    ],
    keywords: ["Georgia Power", "Brian Kemp", "HB 1192", "Public Service Commission"],
  },
  LA: {
    title: "Louisiana data center money: who paid, who took it, what the state decided",
    description:
      "Entergy's PAC and Cleco to Louisiana's Public Service Commissioners and governor, the 4-1 vote for 2,200 MW of gas plants for Meta, the motion an Entergy executive wrote, and the 20-year tax rebate. Every figure from the Ethics Administration's e-filings.",
    findings: `${F}#s-6-3`,
    lede: [
      <>The payer of record in Louisiana is Entergy, through its PAC, with Cleco behind it. On August 20, 2025 the Public Service Commission voted 4-1 to approve three gas plants, 2,200 megawatts, for Meta&rsquo;s Hyperion site. An Entergy vice president wrote the motion the moving commissioner adopted. Each commissioner&rsquo;s filings list the payer set among their donors.</>,
      <>Entergy says Meta pays. The contract runs 15 years against a plant that lasts about 30. In April 2026 the commission fast-tracked a second Meta certification 4-1 without a judge&rsquo;s recommendation. In August it vacated the subpoena for Meta&rsquo;s load data, 3-1.</>,
      <>The Legislature passed HB 827 83-4 and 35-0 in 2024, a 20-year sales and use tax rebate worth about $3.3B to Meta by one estimate. Sixteen months later Meta made its first Louisiana gifts since the rebate: $24,000 to Gov. Landry in October 2025 and $76,000 to the state Republican Party. Its only earlier gift in the file is Facebook&rsquo;s $5,000 to Landry in 2016. The study counts Louisiana&rsquo;s 2023 to 2026 rows; the older filings stay in the database.</>,
    ],
    keywords: ["Entergy", "Louisiana Public Service Commission", "Meta Hyperion", "HB 827"],
  },
  AZ: {
    title: "Arizona data center money: who paid, who took it, what the state decided",
    description:
      "Pinnacle West, SRP and Google PAC money to Arizona's parties and caucus funds, the Clean Elections commissioners who took almost none of it, Tucson's 7-0 rejection of Project Blue, and the three-year pause on the data center exemption. Every figure from See The Money.",
    findings: `${F}#s-6-3`,
    lede: [
      <>The largest recipients of Arizona&rsquo;s payer money are the parties and caucus funds. APS and Pinnacle West gave $1.1M, $741,850 of it through Pinnacle West&rsquo;s PAC. Salt River Project&rsquo;s PAC gave $305,750. Gov. Katie Hobbs took $37,800 from the two PACs. Google&rsquo;s PAC gave $185,000 in Arizona, all of it to party and PAC accounts. Microsoft&rsquo;s PAC gave Hobbs $10,400. Neither PAC is counted as an Arizona payer on this page. Corporation Commission candidates run on Clean Elections public funding and took $220 from the payer set.</>,
      <>Tucson rejected Project Blue 7-0 on August 6, 2025. In June 2026 the Legislature passed HB 4168, which pauses new applications for the data center exemption for three years: House 47-11, Senate 23-5, signed June 13. The exemption was worth about $38.5M a year. 113 applications were filed in the two weeks before the pause took hold.</>,
      <>The legislators&rsquo; votes on HB 4168 are loaded member by member. The sponsors&rsquo; payer money ranges from $7,750 to $12,500.</>,
    ],
    keywords: ["Pinnacle West", "APS", "Salt River Project", "HB 4168", "Project Blue"],
  },
  OH: {
    title: "Ohio data center money: who paid, who took it, what the state decided",
    description:
      "AEP's PAC to 55 Ohio committees, the hyperscalers that gave nothing and lost at PUCO, DeWine's veto that kept the data center exemption, and its $1.6B cost in 2025. Every figure from the Secretary of State's filings.",
    findings: `${F}#s-6-3`,
    lede: [
      <>AEP&rsquo;s federal PAC gave $257,274 to 55 Ohio committees, among them the House Republican Alliance and Senate President Rob McColley. Amazon, Google, Meta and Oracle give nothing to Ohio state candidates in the Secretary of State&rsquo;s record. Their employees do, in small amounts.</>,
      <>The same companies opposed AEP Ohio&rsquo;s data center tariff at the Public Utilities Commission. The commission approved it on July 9, 2025 and denied rehearing in September. The companies lost the docket. AEP Ohio won it.</>,
      <>Gov. DeWine signed HB 15 in May 2025 and on July 1 line-item vetoed the budget&rsquo;s end of the data center sales-tax exemption. The exemption cost $1.6B in 2025, eleven times the state&rsquo;s estimate. Four bills to repeal or cap it are pending.</>,
    ],
    keywords: ["AEP", "PUCO", "Mike DeWine", "HB 15"],
  },
  PA: {
    title: "Pennsylvania data center money: who paid, who took it, what the state decided",
    description:
      "The donors on Gov. Shapiro's summer 2026 report and the executive order he signed a week later making data center developers pay their own energy costs. Every figure from the Department of State's filings.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Pennsylvania is a case where the money and the policy point in opposite directions. Gov. Josh Shapiro&rsquo;s June to September 2026 report lists $100,000 from four Anthropic-associated donors the week before his order, $100,000 from Clayco, $25,000 from Exelon&rsquo;s Constellation employee PAC and $25,000 from Cozen O&rsquo;Connor.</>,
      <>On August 18, 2026 he signed Executive Order 2026-05. Developers pay the full energy cost of their projects. Water rules apply. Local approval is required. Nondisclosure agreements are barred. Data centers were removed from the permit fast-track.</>,
      <>The Public Utility Commission&rsquo;s large-load order is the other measure tracked here. The payer rows reconcile to the dollar with the filing the press read.</>,
    ],
    keywords: ["Josh Shapiro", "Executive Order 2026-05", "Pennsylvania PUC"],
  },
  IN: {
    title: "Indiana data center money: who paid, who took it, what the state decided",
    description:
      "Duke Energy, NiSource, CenterPoint and AEP money to Indiana's leaders, the absence of the data center companies from the filings, and the local-payment clause that shrank fourteen-fold in conference. Every figure from the Election Division's bulk files.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Utility money dominates Indiana and the data center companies are absent from the state record. Duke Energy Indiana&rsquo;s treasury gave $501,800, NiSource&rsquo;s PAC $285,500, CenterPoint&rsquo;s PAC $193,157, Duke&rsquo;s PAC $189,500 and AEP&rsquo;s PAC $175,350. Gov. Mike Braun took $51,000 from the payer set.</>,
      <>HB 1210 set what a data center pays its host community. The Senate version was about $5M a year on the largest projects. The conference committee settled at not more than 1% of the unpaid sales tax on the data center&rsquo;s electricity, about $350,000 a year. The Data Center Coalition and company lobbyists worked the conference. Braun signed it on March 12, 2026.</>,
      <>Five roll calls are loaded. The author took $7,250 from the payer set, the Senate sponsor $4,150, the conferees between $8,500 and $13,000.</>,
    ],
    keywords: ["Duke Energy Indiana", "NiSource", "HB 1210", "Mike Braun"],
  },
  WI: {
    title: "Wisconsin data center money: who paid, who took it, what the state decided",
    description:
      "WEC Energy Group and Alliant PAC money to Wisconsin's caucus committees and governor, the Public Service Commission's data center tariff, the $458M Port Washington TIF and the first-in-the-nation referendum that answered it. Every figure from the Ethics Commission's system.",
    findings: `${F}#s-6-3`,
    lede: [
      <>WEC Energy Group&rsquo;s PAC gave $277,925 in candidate money from 2023 to 2026, a figure that matches the company&rsquo;s own disclosure to the dollar for the first three years. Alliant Energy&rsquo;s PAC gave $243,500. The two Republican caucus committees took the most. Gov. Tony Evers is next with $57,500, ahead of the two Democratic caucus committees.</>,
      <>The appointed Public Service Commission approved We Energies&rsquo; Very Large Customer tariff in April 2026 and the Alliant contract for Meta&rsquo;s Beaver Dam site in May. Port Washington granted a $458M tax increment district in November 2025. On April 7, 2026 its voters passed the first referendum in the country requiring voter approval of future districts over $10M.</>,
      <>Vantage, Oracle, OpenAI and Meta have no Wisconsin committee. Four Republican legislators announced a bill to repeal the data center sales-tax exemption on October 6, 2026.</>,
    ],
    keywords: ["WEC Energy Group", "Alliant Energy", "Port Washington", "Wisconsin PSC"],
  },
  NC: {
    title: "North Carolina data center money: who paid, who took it, what the state decided",
    description:
      "Duke Energy's PAC and the three Democrats who supplied the override votes on SB 266, the carbon target it repealed, and the primaries that removed all three. Every figure from the State Board of Elections.",
    findings: `${F}#s-6-3`,
    lede: [
      <>On July 29, 2025 the General Assembly overrode Gov. Josh Stein&rsquo;s veto of SB 266, Senate 30-18 and House 74-46. Three Democrats supplied the House votes. The law repealed the state&rsquo;s interim carbon target and let Duke Energy recover construction costs while plants are still being built, for a build-out driven by data center demand.</>,
      <>Duke Energy&rsquo;s PAC gave each of the three $5,000 on their first-quarter 2026 reports, $11,000, $7,000 and $13,000 since 2023. All three lost their primaries on March 3, 2026, by wide margins.</>,
      <>Amazon, Meta, Apple and the Data Center Coalition have no North Carolina committee. The Utilities Commission has not yet ruled on Duke&rsquo;s large-load tariff. The settlement filed on October 6, 2026 carries Amazon, Google and Microsoft as parties. Meta did not sign.</>,
    ],
    keywords: ["Duke Energy", "SB 266", "North Carolina Utilities Commission"],
  },
  TN: {
    title: "Tennessee data center money: who paid, who took it, what the state decided",
    description:
      "Amazon's $774K in corporate gifts to Tennessee committees, the absence of xAI from the filings, and the 2026 law that makes data centers of 50 MW or more pay for their own electrical infrastructure and lets independent producers power them. Every figure from the Registry of Election Finance.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Tennessee allows corporate gifts, and Amazon used them: $773,608 in 337 rows to PACs, caucuses and the leadership of both chambers. xAI, Tesla and SpaceX give no corporate or PAC money to Tennessee state candidates. The Tracker searched for it and found none.</>,
      <>HB 1847 and SB 2128, Public Chapter 961, bar utilities and municipalities from paying for the electrical infrastructure that serves a data center of 50 megawatts or more. The law also lets independent power producers generate for those data centers and sell to them outside the utility system. Gov. Lee signed it on May 7, 2026. The House sponsor and the governor took nothing from the payer set.</>,
      <>The law codified what had already happened in Memphis. The Shelby County Health Department permitted 15 turbines at xAI&rsquo;s Colossus site in July 2025. The Air Pollution Control Board dismissed the appeal 6-1 in December.</>,
    ],
    keywords: ["Amazon", "xAI", "Colossus", "Public Chapter 961"],
  },
  IL: {
    title: "Illinois data center money: who paid, who took it, what the state decided",
    description:
      "Ameren, Amazon, Vistra, Constellation and Google money to Illinois's four legislative leaders, Meta's $750,000 super PAC, the 2019 incentive that still stands, and the POWER Act that missed its deadline. Every figure from the State Board of Elections.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Ameren is Illinois&rsquo;s largest payer at $2.17M, then Amazon $674,000, Vistra $598,100, Constellation $548,305 and Google $457,200. The four legislative leaders are the largest candidate recipients: Senate President Don Harmon $303,850 and Speaker Chris Welch $282,600 from the payer set. Gov. Pritzker took nothing. His campaign is self-funded.</>,
      <>The 2019 data center incentive stands: 34 agreements and $10.67B in committed investment by the state&rsquo;s own 2025 report. The Clean and Reliable Grid Affordability Act, signed January 8, 2026, touches data centers only through backup-generator air rules. The POWER Act, which the Data Center Coalition opposed, missed the May 31, 2026 deadline. Pritzker paused new incentive agreements from July 1, 2026.</>,
      <>Meta put $750,000 into Making Our Tomorrow, its Illinois super PAC, in February 2026. It spent about that much for four House candidates in the March primary. One won.</>,
    ],
    keywords: ["Ameren", "Don Harmon", "Chris Welch", "POWER Act", "Making Our Tomorrow"],
  },
  MI: {
    title: "Michigan data center money: who paid, who took it, what the state decided",
    description:
      "DTE and Consumers Energy money to Michigan's caucus committees and leaders, the data center sales-tax exemption that runs to 2050, and the Public Service Commission's ex parte approval of 1,383 MW for the Oracle–OpenAI campus in Saline Township. Every figure from MiTN exports.",
    findings: `${F}#s-6-3`,
    lede: [
      <>DTE gave $1.08M through its state PAC and treasury, Consumers Energy $792,480. The four caucus committees are the largest recipients. Consumers&rsquo; treasury also gave $65,000 to the ballot committee opposing the 2026 ban on utility donations. Oracle, OpenAI, Amazon and Meta have no Michigan contributor rows.</>,
      <>The Legislature passed the data center sales and use tax exemption in two acts in the December 2024 lame-duck session, 23-12 and 22-13 in the Senate. It runs to 2050, and to 2065 on brownfields. The sponsors&rsquo; votes and payer money are on their cards below.</>,
      <>The appointed Public Service Commission approved DTE&rsquo;s 1,383-megawatt contracts for the Oracle&ndash;OpenAI campus in Saline Township without a contested hearing on December 18, 2025. The township had denied the rezoning 4-1 in September, was sued two days later and signed a consent judgment in October. Repeal and cost bills sit in committee.</>,
    ],
    keywords: ["DTE Energy", "Consumers Energy", "Saline Township", "Michigan Public Service Commission"],
  },
  OR: {
    title: "Oregon data center money: who paid, who took it, what the state decided",
    description:
      "Amazon, Portland General Electric, PacifiCorp and Google money in a state with no contribution limits, the POWER Act's data center rate class, the enterprise-zone pause, and Gov. Kotek's 2026 permit pause. Every figure from ORESTAR.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Oregon had no contribution limits in this period. Amazon gave $824,750, Portland General Electric $583,250, PacifiCorp $435,500 and Google $221,500. The largest single gifts went to a ballot committee against a sales tax. Gov. Tina Kotek took $132,500 from the payer set.</>,
      <>HB 3546, the POWER Act, created a separate rate class for data centers of 20 megawatts or more. It passed the House 41-16, with every Democrat and seven Republicans voting yes. The Senate passed it 18-12 on party lines. Gov. Kotek signed it June 16, 2025. The Public Utility Commission set PGE&rsquo;s data center schedule in May 2026 with the Data Center Coalition and Amazon as parties. HB 4084 paused new enterprise-zone authorizations for data centers in 2026, after they took $85M in benefits that year.</>,
      <>Kotek paused state land actions for data centers in September 2026 and asked the environmental agency to pause their permits until July 2027. Twenty-six legislators&rsquo; votes are loaded from the Legislature&rsquo;s own roll calls.</>,
    ],
    keywords: ["Amazon", "Portland General Electric", "POWER Act", "Tina Kotek", "ORESTAR"],
  },
  MN: {
    title: "Minnesota data center money: who paid, who took it, what the state decided",
    description:
      "Utility PAC money to Minnesota's caucus committees in a state that bars corporate gifts, the 35-year data center exemption of 2025, and the Attorney General's $1B estimate for Google's Pine Island agreement. Every figure from the Campaign Finance Board.",
    findings: `${F}#s-6-3`,
    lede: [
      <>Minnesota bars corporate gifts to candidates and parties and caps gifts to legislators. The utilities give only through PACs and in small amounts: $190,325 in all, $137,775 of it to the four caucus committees. Meta, Google, Microsoft and Amazon have no Minnesota contributor rows. Their 2025 spending went to lobbying.</>,
      <>HF 16 extended the data center sales-tax exemption to 35 years, with prevailing wage, an annual fee and a very-large-customer class at the Public Utilities Commission. The House passed it 85-43 and the Senate 40-26 in June 2025. A companion bill repealed the exemption on electricity, worth about $140M over four years. Every 2026 moratorium, repeal, water and nondisclosure bill stalled.</>,
      <>The Attorney General put the net cost of Google&rsquo;s Pine Island service agreement to other customers at about $1B in October 2026. The commission&rsquo;s decision is pending. Forty-four legislators&rsquo; votes are loaded from the House roll calls and the Senate Journal.</>,
    ],
    keywords: ["Xcel Energy", "HF 16", "Pine Island", "Minnesota Public Utilities Commission"],
  },
  CA: {
    title: "California data center money: who paid, who took it, what the state decided",
    description:
      "PG&E, Google, Meta, Edison and Sempra money to California's leaders and ballot committees, the stripped-down study bill and veto of 2025, and the seven data center cost and disclosure laws Newsom signed in September 2026. Every figure from Cal-Access.",
    findings: `${F}#s-6-3`,
    lede: [
      <>California lets corporations give directly, and the sums are the largest in the study: PG&amp;E $30.4M, Google $14.4M, Meta $13.5M, Edison $12.4M, Sempra $10.1M, Amazon $3.7M. More than half went to three committees that spend in candidate races: California Leads, the CalChamber&rsquo;s JobsPAC and the committee against Tom Steyer&rsquo;s run for governor. PG&amp;E gave that committee $13.6M. Google gave $10M and Meta $6M to California Leads.</>,
      <>Speaker Rivas took $182,200 from the payer set, the Assembly utilities chair $173,200, Gov. Newsom $155,000. In 2025 SB 57 passed only after Assembly Appropriations removed its data center tariff. Newsom vetoed the water-reporting bill the same day.</>,
      <>In 2026 the Legislature sent him seven data center bills: cost-shift tariffs, water and energy disclosure, no environmental-review exemptions. He signed all seven on September 21, 2026. The payer money kept flowing to the same leaders and committee chairs. 204 votes are loaded from the Legislature&rsquo;s own roll-call tables.</>,
    ],
    keywords: ["PG&E", "Gavin Newsom", "Robert Rivas", "Cal-Access", "SB 57"],
  },
  WV: {
    title: "West Virginia data center money: who paid, who took it, what the state decided",
    description:
      "AEP, Dominion and FirstEnergy money to the governor and the Speaker behind HB 2014, the 2025 law that bars counties from zoning certified data centers, the coal and gas money beside it, and the permits, certifications and gas-plant order that followed. Every figure from the Secretary of State's campaign finance downloads.",
    findings: `${F}#s-6-3`,
    lede: [
      <>West Virginia&rsquo;s payer money is small, and most of it moves through the utilities&rsquo; PACs: state law bars corporations from giving to candidates. From 2023 to 2026 AEP and its PAC gave West Virginia committees $189,050, Dominion $163,400, FirstEnergy $80,550 and NextEra $40,600. Microsoft&rsquo;s PAC gave $10,300. The coal and gas companies that would fuel the new plants gave $678,386, more than the utilities. Their money is shown on this page but kept out of the payer total.</>,
      <>Gov. Patrick Morrisey asked for HB 2014 and signed it on April 30, 2025. It lets the Commerce Secretary certify data centers and private microgrids, and it bars counties and towns from zoning, permitting or licensing them. Speaker Roger Hanshaw was the lead sponsor. The payer set gave Morrisey&rsquo;s campaigns $23,400 and his inaugural committee $30,000. Fundamental Data, which plans a gas-powered data center campus in Tucker County, gave the inaugural $5,000 in January 2025.</>,
      <>In 2026 the Legislature passed the Commerce certification rule and made certified sites pay county fire and ambulance fees. Every local-control bill died in committee. The air permit for Fundamental Data&rsquo;s Tucker County plant survived two appeals. Hanshaw, a Bowles Rice lawyer, appeared for a Fidelis New Energy affiliate defending its Mason County permit in February 2026. On March 16, two days after the session ended, he was listed as Fundamental Data&rsquo;s counsel in the appeal of its Tucker County permit. In November 2026 the Public Service Commission approved FirstEnergy&rsquo;s $2.48B gas plant on a forecast of 1,012 MW of data center load by 2033. Twelve legislators&rsquo; votes are loaded from the Legislature&rsquo;s roll calls.</>,
    ],
    keywords: ["HB 2014", "Patrick Morrisey", "Roger Hanshaw", "Fundamental Data", "Appalachian Power", "FirstEnergy"],
  },
};
