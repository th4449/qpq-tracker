// src/lib/newsroom/michigan-super-pac-primary.tsx
// Republication of OpenSecrets' July 22, 2026 report on outside money
// in the Michigan Democratic Senate primary, plus the QPQ Tracker
// companion analysis.
//
// REPUBLICATION RULES OBSERVED HERE:
//  * Body text is verbatim from the original, including its own
//    spellings and phrasings — do not "fix" the original's copy.
//  * The Getty photo and Datawrapper charts are NOT republished
//    (we do not hold those rights); an editor's note points readers
//    to the original.
//  * Attribution + canonical link back to OpenSecrets, and their
//    republication tracking pixel, are kept.
//  * Our own analysis is clearly separated and labeled as ours.
//
// EVERY figure in the analysis section is either (a) an itemized
// transaction in our database with a primary-source URL, (b) an FEC
// API receipt checked 2026-07-23, or (c) a cited claim from the
// OpenSecrets article itself. Credibility invariants (docs/ENGINEERING.md)
// apply in full.

import Link from "next/link";
import type { NewsroomArticleMeta } from "./index";

export const michiganSuperPacPrimaryMeta: NewsroomArticleMeta = {
  slug: "michigan-super-pac-primary-2026",
  title:
    "‘PACs galore’: Michigan’s Democratic Senate primary is now a super PAC battleground",
  source: "OpenSecrets",
  author: "Joedy McCreary",
  publishedAt: "2026-07-22",
  republishedAt: "2026-07-23",
  originalUrl:
    "https://www.opensecrets.org/news/2026/07/pacs-galore-michigans-democratic-senate-primary-is-now-a-super-pac-battleground",
  summary:
    "Outside groups have poured more than $52 million into Michigan's open-seat Senate primary — second only to Texas — overwhelming the candidates' own fundraising. OpenSecrets maps the four super PACs driving it. Our companion analysis follows each of those machines one layer deeper: who capitalizes them, what they did last cycle, and where the disclosure gaps are.",
  licenseNote:
    "This article was originally published by OpenSecrets, a nonpartisan, nonprofit organization that tracks money in politics, and is republished here with attribution per its republishing guidelines. The original photo (Getty Images) and interactive charts are not included in this republication.",
  trackingPixelUrl:
    "https://www.opensecrets.org/news/wordpress_news/track-embed?article_id=45846",
  hasAnalysis: true,
  analysisTitle:
    "Going one layer deeper: the machines behind the Michigan money",
};

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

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

/** Internal link to an entity profile in our database */
function E({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <Link
      href={`/entity/${id}`}
      className="text-[#2563EB] font-medium underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
    >
      {children}
    </Link>
  );
}

const P = "text-[14px] leading-[1.75] text-[#334155] mb-4";
const H2 = "text-[17px] font-semibold text-[#10132A] mt-8 mb-3";

// ---------------------------------------------------------------------------
// Verbatim article body (OpenSecrets, July 22, 2026)
// ---------------------------------------------------------------------------

export function MichiganSuperPacPrimaryBody() {
  return (
    <div>
      <p className="text-[12px] italic text-[#94A3B8] border-l-2 border-[#E2E8F0] pl-3 mb-6">
        Editor&rsquo;s note: the original article&rsquo;s photograph (Getty
        Images) and interactive charts are omitted from this republication for
        licensing reasons. Both are available in the{" "}
        <A href={michiganSuperPacPrimaryMeta.originalUrl}>original article</A>.
        The original spells the surname of El-Sayed&rsquo;s father-in-law
        &ldquo;Tayed&rdquo;; FEC records, and our profile, spell it Tayeb.
      </p>

      <p className={P}>
        Outside spending has overtaken the Michigan Democratic Senate primary,
        with super PACs flooding the race with tens of millions of dollars and
        overwhelming the candidates&rsquo; own fundraising while fundamentally
        reshaping a contest that could help decide control of the chamber.
      </p>

      <p className={P}>
        Rep. Haley Stevens is backed by massive super PAC spending, and has
        also attacked the main super PAC supporting her opponent, Abdul
        El&#8209;Sayed, because one of its top donors is his
        father&#8209;in&#8209;law. Experts say the dynamic illustrates how
        national political networks, not local fundraising, are driving the
        fight for Michigan&rsquo;s open Senate seat.
      </p>

      <p className={P}>
        &ldquo;The battle for the future of the Democratic Party has come to
        Michigan,&rdquo; David Dulio, an author and political science professor
        at Oakland University, told OpenSecrets.
      </p>

      <p className={P}>
        Outside groups have poured more than $52 million into the Michigan
        Senate race through mid&#8209;July, according to an{" "}
        <A href="https://www.opensecrets.org/news/2026/07/chart-of-the-week-independent-expenditures-flood-open-seat-senate-races/">
          OpenSecrets analysis of FEC reports
        </A>
        . The contest ranks second only to the one in Texas ($63.7 million) in
        the volume of outside spending. Most was driven by four super PACs, and
        much of it has backed Stevens. Meanwhile, the three remaining
        candidates themselves &ndash; including Rep. Mike Rogers, who is
        unopposed in the Republican primary &ndash; have raised nearly $34
        million combined, according to FEC quarterly reports through June 30.
      </p>

      <p className={P}>
        The gap underscores how much of the financial muscle in this primary is
        coming from super PACs &ndash; technically, independent expenditure
        committees &ndash; compared to the campaigns.
      </p>

      <p className={P}>
        &ldquo;There&rsquo;s PACs everywhere. There&rsquo;s PACs galore,&rdquo;
        Wayne State University political science professor Marjorie
        Sarbaugh-Thompson said.
      </p>

      <p className={P}>
        That sheer scale of outside spending has shifted the center of gravity
        in the race. &ldquo;We&rsquo;re beyond that point&rdquo; where the
        outside spending controls the contest, Sarbaugh-Thompson told
        OpenSecrets.
      </p>

      <p className={P}>
        &ldquo;These external people are having their own little personal
        fiefdom battles and their disagreements on who&rsquo;s going to be the
        heart and soul of the Democratic Party. They&rsquo;re doing it in our
        primary,&rdquo; she added.
      </p>

      <p className={P}>
        The race between Stevens &ndash; a four-term House member viewed as the
        establishment candidate &ndash; and El-Sayed &ndash; an epidemiologist
        and former Wayne County health director favored by progressives &ndash;
        has split Democrats along ideological lines. Senate Minority Leader
        Chuck Schumer (N.Y.) and Sen. Gary Peters (D-Mich.), whose retirement
        opened the seat,{" "}
        <A href="https://apnews.com/article/michigan-democrats-senate-elsayed-van-hollen-506138f60767f1907340eb89373c80c8">
          have endorsed Stevens
        </A>
        . Sens. Bernie Sanders (I-Vt.) and Chris Van Hollen (D-Md.) support
        El-Sayed. State Sen. Mallory McMorrow suspended her campaign July 7 but
        remains on the Aug. 4 ballot.
      </p>

      <p className={P}>
        The winner will face Rogers in a November contest Democrats view as
        essential to their hopes of regaining control of the chamber. The Cook
        Political Report{" "}
        <A href="https://www.cookpolitical.com/senate/race/488606">
          rates the race as a tossup
        </A>
        .
      </p>

      <p className={P}>
        The establishment&rsquo;s spending surge reflects a deeper strategic
        concern, Dulio said.
      </p>

      <p className={P}>
        &ldquo;The pouring of outside money into Michigan on the Stevens side
        is because of the alarm bells that are going off in the Democratic
        establishment that, &lsquo;We cannot lose this primary,&rsquo;&rdquo;
        Dulio said. &ldquo;I think they imagine that Abdul El-Sayed will lose
        to Mike Rogers, or at least have a much more difficult time defeating
        Mike Rogers than Haley Stevens would.&rdquo;
      </p>

      <p className={P}>
        OpenSecrets reached out to both Democratic campaigns but did not
        immediately receive responses from either.
      </p>

      <h2 className={H2}>Dark money funds one key group backing Stevens</h2>

      <p className={P}>
        In what has become the race&rsquo;s dominant storyline, Stevens has
        drawn an extraordinary wave of outside support driven by two super PACs
        that have poured in more than $30 million through mid-July.
      </p>

      <p className={P}>
        The biggest player is the United Democracy Project &ndash; the super
        PAC aligned with the American-Israel Public Affairs Committee that
        works to elect pro-Israel candidates. As of July 20, it{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00799031/2001079/se#:~:text=for%20Office%20Sought%20%3D%20%24-,19925844.90,-Subtotal%20of%20Itemized">
          spent nearly $20 million
        </A>{" "}
        on this race, one of at least nine contests it is targeting this cycle.
        In a{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00799031/1998561/se">
          five-day blitz
        </A>{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00799031/1999091/se">
          in mid-July
        </A>
        , the{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00799031/1997380/se">
          group spent
        </A>{" "}
        nearly $4.7 million, with more than 85% of it aimed at opposing
        El-Sayed, who is{" "}
        <A href="https://www.cbsnews.com/detroit/news/aipac-michigan-senate-primary-stevens-abdul-el-sayed/#:~:text=El%2DSayed%20would%20become%20the%20first%20Muslim%20U.S.%20senator">
          bidding to become the first Muslim U.S. senator
        </A>
        . Michigan is home to one of the{" "}
        <A href="https://www.aaiusa.org/states-map/michigan">
          nation&rsquo;s largest Arab-American populations
        </A>
        .
      </p>

      <p className={P}>
        &ldquo;I think when we think about outside money in this race,
        there&rsquo;s only one element that matters, and it&rsquo;s
        AIPAC,&rdquo; Dulio said, calling it &ldquo;shorthand.&rdquo;
      </p>

      <p className={P}>
        &ldquo;Saying that Haley Stevens is backed by &ndash; or, in other
        words, bought and paid for &ndash; by AIPAC &hellip; conveys a lot of
        information,&rdquo; he continued.
      </p>

      <p className={P}>
        Far less is publicly known about another major force in the race: A
        Stronger Michigan, a super PAC created on June 1 that has rapidly
        become a central engine of pro-Stevens outside spending. The group
        spent{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00952259/2000981/se">
          nearly $14 million
        </A>{" "}
        through July 20 to boost Stevens and attack El-Sayed, and its funding
        stream is almost entirely tied to the dark-money nonprofit Center
        Forward.
      </p>

      <p className={P}>
        Center Forward reported $7.3 million in total revenue and $6.9 million
        in contributions in 2024, according to its{" "}
        <A href="https://apps.irs.gov/pub/epostcard/cor/272429741_202412_990O_2026040324079569.pdf">
          most recent IRS filing
        </A>{" "}
        &ndash; money that cannot be traced to specific donors because, as a
        501(c)(4) &ldquo;social welfare&rdquo; organization, it does not
        disclose who funds it. Its contributions{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00952259/2000058/sa/ALL">
          accounted for nearly 99%
        </A>{" "}
        of A Stronger Michigan&rsquo;s roughly{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00952259/2000058/">
          $11.1 million in receipts
        </A>{" "}
        received June 2-30.
      </p>

      <p className={P}>
        Center Forward&rsquo;s IRS filings list{" "}
        <A href="https://center-forward.org/who-we-are/our-team/">
          board member Jefferies Murray
        </A>
        , founder of the{" "}
        <A href="https://www.opensecrets.org/federal-lobbying/firms/535-group/lobbyists?cycle=2026&firm_id=144961">
          lobbying firm 535 Group
        </A>
        , as its principal officer and treasurer. Murray&rsquo;s McLean, Va.,
        home &ndash; a multimillion-dollar property he lists on{" "}
        <A href="https://docquery.fec.gov/cgi-bin/fecimg/?202606189870751380">
          FEC documents
        </A>{" "}
        &ndash; serves as the headquarters for both Center Forward and{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00952259/2000058/">
          A Stronger Michigan
        </A>
        . Murray is also treasurer of the Center Forward Committee super PAC,
        which{" "}
        <A href="https://www.fec.gov/data/independent-expenditures/?two_year_transaction_period=2026&data_type=efiling&committee_id=C00568444&candidate_search=stevens&is_notice=false&most_recent=true">
          spent nearly $1 million in May
        </A>{" "}
        supporting Stevens. Contributions from Center Forward made up $2.1
        million of the $2.3 million Center Forward Committee raised this cycle.
      </p>

      <p className={P}>
        The{" "}
        <A href="https://www.fec.gov/data/disbursements/?cycle=2026&data_type=efiling&committee_id=C00933374">
          remaining $150,000
        </A>{" "}
        backing A Stronger Michigan came from Michigan Forward 2026 &ndash; a{" "}
        <A href="https://www.fec.gov/data/committee/C00933374/?tab=about-committee">
          Dallas-based super PAC
        </A>{" "}
        <A href="https://www.fec.gov/data/receipts/?cycle=2026&data_type=efiling&committee_id=C00933374">
          funded by
        </A>{" "}
        KIND Snacks founder Daniel Lubetzky, the American Chemistry Council and
        another 501(c)(4), the American Foundation for Good Government.
      </p>

      <p className={P}>
        And A Stronger Michigan will not disclose the sources of any money it
        raises between July 1 and the Aug. 4 primary until weeks after voters
        cast their ballots. Because the super PAC{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00952259/1986354/">
          files monthly reports
        </A>
        , its next disclosure is not due until Aug. 20 &ndash; more than two
        weeks after the primary.
      </p>

      <p className={P}>
        &ldquo;We don&rsquo;t get the information that we need to see
        who&rsquo;s pulling the strings and what&rsquo;s going on until way
        late,&rdquo; Sarbaugh&#8209;Thompson said.
      </p>

      <p className={P}>
        A Stronger Michigan directed most of its money to two
        Democratic-aligned firms, sending nearly $9.8 million to
        Washington-based Waterfront Strategies for television and radio ads
        and another $3.6 million to Chicago-based AL Media for digital
        advertising.
      </p>

      <p className={P}>
        OpenSecrets reached out to A Stronger Michigan&rsquo;s treasurer,
        Melanie Hudson; Center Forward; and Murray but did not immediately
        receive responses.
      </p>

      <p className={P}>
        Another super PAC, Unite to Win, spent nearly $2.8 million on July 16
        to{" "}
        <A href="https://www.fec.gov/data/independent-expenditures/?two_year_transaction_period=2026&data_type=efiling&committee_id=C00739771&candidate_search=stevens&is_notice=true&most_recent=true">
          support Stevens
        </A>
        ,{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00739771/1998963/se">
          FEC records show
        </A>
        . That group{" "}
        <A href="https://docquery.fec.gov/cgi-bin/fecimg/?202607159875710986">
          received $1.4 million
        </A>{" "}
        on June 12 from Democracy Matters, a 501(c)(4) founded by former NBA
        player Adonal Foyle that promotes progressive policies on college
        campuses. Its most recent{" "}
        <A href="https://apps.irs.gov/pub/epostcard/cor/992900699_202506_990O_2026041424103916.pdf">
          IRS filing
        </A>{" "}
        showed $1.8 million in negative net assets in 2024 after it awarded
        $46.8 million in grants while raising $21 million.
      </p>

      <h2 className={H2}>
        El-Sayed&rsquo;s family ties to super PAC draw criticism
      </h2>

      <p className={P}>
        The main super PAC backing El-Sayed &ndash; Fighting for Michigan PAC
        &ndash; has played a smaller but still significant role in the
        race&rsquo;s outside-spending landscape. Through June 30, the committee{" "}
        <A href="https://www.fec.gov/data/committee/C00919373/?tab=summary">
          raised nearly $2.5 million
        </A>{" "}
        and held $1.1 million in cash on hand. As of July 17, it reported
        spending{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00919373/1999213/se#:~:text=for%20Office%20Sought%20%3D%20%24-,1830220.57,-Subtotal%20of%20Itemized">
          more than $1.8 million
        </A>{" "}
        on the race.
      </p>

      <p className={P}>
        Much like A Stronger Michigan, its operations are rooted far closer to
        the Washington Beltway than the Motor City, and its headquarters is
        also linked to its treasurer.{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00919373/1914519/">
          Peter Sarasohn
        </A>
        , who serves as both treasurer and custodian of records, runs the PAC
        out of a Silver Spring, Md., townhome that{" "}
        <A href="https://docquery.fec.gov/cgi-bin/fecimg/?202407149653226003">
          he previously listed on FEC documents
        </A>{" "}
        as his home address. Sarasohn, a veteran Democratic operative who was
        budget director for Sanders&rsquo; 2020 presidential campaign,{" "}
        <A href="https://victoryfirstconsulting.com/">
          now runs a consulting firm
        </A>{" "}
        and also serves as treasurer of{" "}
        <A href="https://docquery.fec.gov/pdf/215/202607079874772215/202607079874772215.pdf">
          Maine Senate candidate Troy Jackson&rsquo;s exploratory committee
        </A>
        . He did not immediately respond to OpenSecrets&rsquo; request for
        comment.
      </p>

      <p className={P}>
        Fighting for Michigan has drawn criticism from Stevens over its funding
        sources, with the congresswoman{" "}
        <A href="https://politifact.com/article/2026/jul/08/michigan-debate-el-sayed-stevens-campaign-finance/#:~:text=Stevens%3A%20El%2DSayed%20%E2%80%9Chas%20a%20super%20PAC%20that%20is%20run%20by%20his%20father%2Din%2Dlaw%20that%20has%20spent%20millions%20of%20dollars%20on%20his%20behalf.%E2%80%9D">
          claiming during a July 7 debate
        </A>{" "}
        that El-Sayed &ldquo;has a super PAC that is run by his
        father-in-law.&rdquo; One of the committee&rsquo;s top donors is indeed
        Michigan nephrologist Jukaku Tayed, El-Sayed&rsquo;s father-in-law, who
        has contributed $300,000{" "}
        <A href="https://www.fec.gov/data/receipts/?data_type=efiling&committee_id=C00919373&contributor_name=tayeb">
          across three $100,000 installments
        </A>{" "}
        between Feb. 3 and June 22. But while super PACs &ndash; which may
        raise and spend unlimited sums &ndash; are prohibited from{" "}
        <A href="https://electionlawblog.org/?p=28617">
          coordinating that spending
        </A>{" "}
        with federal candidates, there is no credible evidence that the super
        PAC is &ldquo;run by&rdquo; Tayed, as Stevens claimed.
      </p>

      <p className={P}>
        Another super PAC, American Priorities,{" "}
        <A href="https://docquery.fec.gov/cgi-bin/forms/C00932723/1998845/se">
          spent just over $350,000
        </A>{" "}
        as of July 16 to support El-Sayed, FEC records show. That committee{" "}
        <A href="https://www.nbcnews.com/politics/2026-election/new-super-pac-launches-counter-aipac-spending-democratic-primaries-rcna259448">
          formed earlier this year
        </A>{" "}
        to counter AIPAC spending in Democratic primaries. Funded in part by{" "}
        <A href="https://www.fec.gov/data/individual-contributions/?committee_id=C00932723&two_year_transaction_period=2026">
          $1 million contributions
        </A>{" "}
        from Omer Hasan and Mohammad Waqas &ndash; two{" "}
        <A href="https://www.nyccfb.info/ftmsearch/IndependentSpenders/Contributions?ec=2025&rt=ind&indId=Z196">
          top donors
        </A>{" "}
        to a super PAC supporting New York City Mayor Zohran Mamdani &ndash; it{" "}
        <A href="https://www.fec.gov/data/committee/C00932723/?tab=spending">
          spent $1.6 million
        </A>{" "}
        to back Adam Hamawy&rsquo;s congressional bid in New Jersey and $1.1
        million on Nida Allam&rsquo;s in North Carolina.
      </p>

      <h2 className={H2}>Outside spending dwarfs candidates&rsquo; fundraising</h2>

      <p className={P}>
        The outside spending overshadows the money both candidates have raised
        on their own.
      </p>

      <p className={P}>
        El-Sayed overtook Stevens in total fundraising during a big second
        quarter fueled by small-dollar donations. He outraised Stevens more
        than 2-to-1 from April 1 through June 30, with his $4.6 million
        quarterly haul bringing his{" "}
        <A href="https://www.fec.gov/data/candidate/S6MI00418/?cycle=2026&election_full=true">
          total to $12.2 million
        </A>
        . Stevens&rsquo; total is{" "}
        <A href="https://www.fec.gov/data/candidate/S6MI00426/?cycle=2026&election_full=false">
          just under $11 million
        </A>
        .
      </p>

      <p className={P}>
        Unitemized individual donations of less than $200 made up more than
        $1.3 million of El-Sayed&rsquo;s fundraising total for the quarter.
      </p>

      <p className={P}>
        The two candidates had a combined $6.1 million in cash on hand through
        June 30, while Rogers &ndash; the Republican awaiting the winner &ndash;
        held $5.7 million. By comparison, that total is a fraction of the
        $80.3 million war chest at the United Democracy Project&rsquo;s
        disposal.
      </p>

      <p className={P}>
        &ldquo;The story right now &hellip; is that Stevens is dominating with
        outside funding,&rdquo; Dulio said. &ldquo;El-Sayed has momentum, and
        Stevens has money.&rdquo;
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// QPQ Tracker companion analysis
// ---------------------------------------------------------------------------

// Entity IDs (canonical, post-migration-113)
const ID = {
  udp: "d5532e7a-f019-4b5e-853d-b2344493f62f",
  aipacOrg: "a6421c1a-7f0f-450f-ac30-8b61d9699060",
  aipacPac: "3bd220d4-aa74-4708-a9dd-7123a791a290",
  stevensCampaign: "20e9e285-581d-4af7-8b2d-089a6736b968",
  koum: "3d31c140-5454-4201-b2c6-3c430bfef9b7",
  jacobson: "5e78ac7e-0039-4848-b24f-7a4c03d766b5",
  saban: "db890e85-d8eb-48f0-9942-4579ac5d19c7",
  marcus: "1d9589ba-e8e0-44dc-b605-39d745813203",
  lerner: "2b935e23-4ab4-46a7-8191-ec256263a535",
  rowan: "fe877a48-0021-4f5e-9ff1-527e988bb10b",
  singer: "526a0e74-0b5f-4ccb-a8bd-7bf130637403",
  bowman: "61048e27-9cb3-49bd-98c3-7c6adbcb3e9c",
  bush: "9c54a765-fc0c-4359-82d1-582e5c69107c",
  latimer: "d39c889d-7109-4dac-93e6-eb40a9b3f102",
  elfreth: "2cc9a83e-5ac8-4d72-80c5-86b36ab82492",
  min: "60a950d6-b292-45d2-937e-74ab9b206474",
  porter: "828d5fe0-c8ea-418a-9979-77558c01d4d7",
  standingStrong: "df9580fd-f978-4cb4-bc70-4ee3f49e7078",
  centerForward: "b2d3f8fb-ed00-489f-903e-f64c9948b4d2",
  centerForwardCommittee: "6d977896-ee68-46d3-bb6a-bce2913a036c",
  conocoPhillips: "17f70cbd-370f-4a37-b533-fbe71e5d6214",
  chevron: "504c07e1-b70c-4f80-be1d-965580450551",
  group535: "83545335-29fa-463d-a9f4-4617326d039f",
  waterfront: "dea0e95b-9020-43bd-951a-e0e95a057d4f",
  democracyMatters: "f184b30a-618f-4df2-bf73-cbf1d6341497",
  democracyMattersFdn: "fde92011-b798-4cd4-89af-243bd031930e",
  aif: "86e796c5-107a-4a47-be5d-7938a19cffbe",
  tayeb: "dde871b0-88d7-48d2-a0c2-e1436c17aed4",
  lubetzky: "a2e98b1b-1284-488c-8110-98d8d37e9f29",
  // Seven-figure UDP donors omitted from the table (confirmed 2026-10-23)
  zalik: "bce11e81-584f-4d6f-acbe-deb0e7720406",
  rubin: "99b87047-3688-4ba6-8e16-fc7fa303f75b",
  deToledo: "befc1fa9-40cc-4de9-bdd4-7febd75ab200",
  leffell: "60bce60a-7c84-479d-9b07-ee32e215ef35",
  levy: "de9be7cb-02e4-4817-9b38-04c02cfe5c51",
  kraft: "7fb4c4d0-502d-46df-9f75-ecb981870d47",
  kraftGroup: "667bc265-648f-46b4-bb87-59ec4f3e3bd2",
} as const;

const UDP_FUNDERS: {
  id: string;
  name: string;
  total: string;
  note: string;
}[] = [
  {
    id: ID.aipacOrg,
    name: "American Israel Public Affairs Committee (c4)",
    total: "$51,555,843",
    note: "incl. $30M in the 2026 cycle",
  },
  { id: ID.koum, name: "Jan Koum", total: "$7,000,000", note: "WhatsApp co-founder" },
  {
    id: ID.jacobson,
    name: "Jonathon Jacobson",
    total: "$5,575,000",
    note: "Highfields Capital Management founder",
  },
  { id: ID.saban, name: "Haim Saban", total: "$4,000,000", note: "Saban Capital Group" },
  { id: ID.marcus, name: "Bernard Marcus", total: "$4,000,000", note: "Home Depot co-founder" },
  { id: ID.lerner, name: "Helaine Lerner", total: "$3,250,000", note: "philanthropist" },
  { id: ID.rowan, name: "Marc Rowan", total: "$2,500,000", note: "Apollo Global Management" },
  {
    id: ID.singer,
    name: "Paul Singer",
    total: "$2,000,000",
    note: "Elliott Management †",
  },
];

/** A single hop in a money-flow chain */
function Hop({
  from,
  via,
  to,
}: {
  from: React.ReactNode;
  via: React.ReactNode;
  to: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 text-[12.5px]">
      <div className="flex-1 bg-white border border-[#D9DEE4] rounded-md px-3 py-2 text-[#10132A]">
        {from}
      </div>
      <div className="shrink-0 text-[11px] text-[#64748B] font-mono text-center sm:w-40">
        <span className="hidden sm:block">&#8594;</span>
        <span className="sm:hidden">&#8595;</span> {via}
      </div>
      <div className="flex-1 bg-white border border-[#D9DEE4] rounded-md px-3 py-2 text-[#10132A]">
        {to}
      </div>
    </div>
  );
}

export function MichiganSuperPacPrimaryAnalysis() {
  return (
    <div>
      <p className={P}>
        OpenSecrets&rsquo; reporting maps the four super PACs that have taken
        over the Michigan primary. Our database &mdash; built transaction by
        transaction from itemized FEC receipts, IRS 990 Schedule&nbsp;I
        grants, and lobbying disclosures &mdash; lets you follow each of those
        machines one layer further back. Three things emerge that the daily
        coverage can&rsquo;t easily show: who capitalized these committees
        before they arrived in Michigan, what the same committees did with
        that money last cycle, and where the disclosure calendar goes dark.
        Every dollar figure below is an itemized transaction (or a sum of
        them) with a link to the underlying filing or profile.
      </p>

      <h2 className={H2}>
        1. The $20 million spent in this race comes from a war chest one
        organization mostly filled
      </h2>

      <p className={P}>
        The United Democracy Project&rsquo;s &ldquo;$80.3 million war
        chest&rdquo; is often described as pro-Israel donor money. The itemized
        receipts are more specific:{" "}
        <E id={ID.aipacOrg}>AIPAC&rsquo;s own 501(c)(4) treasury</E> is by far
        the dominant funder of <E id={ID.udp}>United Democracy Project</E> —
        $51.6 million in direct transfers since 2022, including{" "}
        <A href="https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00799031&contributor_name=AMERICAN%20ISRAEL%20PUBLIC%20AFFAIRS%20COMMITTEE&two_year_transaction_period=2026">
          $25 million on September 25, 2025 and $5 million on December 23,
          2025
        </A>{" "}
        for the current cycle. Because AIPAC is itself a nonprofit that does
        not disclose its donors, more than a third of the war chest behind the
        anti&#8209;El&#8209;Sayed blitz is, in disclosure terms, a dead end by
        design.
      </p>

      <p className={P}>
        The largest of the remaining seven-figure donors, from our itemized
        records:
      </p>

      <div className="overflow-x-auto mb-4">
        <table className="w-full text-[12.5px] border border-[#D9DEE4] rounded-md overflow-hidden">
          <thead>
            <tr className="bg-[#F1F5F9] text-left text-[#475569]">
              <th className="px-3 py-2 font-medium">Funder</th>
              <th className="px-3 py-2 font-medium text-right">
                Itemized receipts to UDP, 2022&ndash;2026 cycles
              </th>
              <th className="px-3 py-2 font-medium">Background</th>
            </tr>
          </thead>
          <tbody>
            {UDP_FUNDERS.map((f) => (
              <tr key={f.id} className="border-t border-[#E2E8F0] bg-white">
                <td className="px-3 py-2">
                  <E id={f.id}>{f.name}</E>
                </td>
                <td className="px-3 py-2 text-right font-mono text-[#10132A]">
                  {f.total}
                </td>
                <td className="px-3 py-2 text-[#64748B]">{f.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11.5px] text-[#94A3B8] mb-4 leading-relaxed">
        Sums of itemized FEC Schedule&nbsp;A receipts tracked in our database;
        lower bounds, not committee totals. &dagger;&nbsp;FEC also shows a
        further $2.5 million Paul Singer receipt (July&nbsp;29,&nbsp;2025,{" "}
        <A href="https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00799031&contributor_name=SINGER%2C%20PAUL&two_year_transaction_period=2026">
          FEC record
        </A>
        ) that we have not yet attached to a profile: two &ldquo;Paul
        Singer&rdquo; donor records in the raw FEC data mix several different
        people, and we don&rsquo;t merge identities until the split is
        verified. That caution is the point of this database. Seven-figure
        donors not shown above, from the same itemized records (checked
        October 23, 2026): <E id={ID.zalik}>David Zalik</E> $2,100,000,{" "}
        <E id={ID.rubin}>Linda Rubin</E> $1,650,000,{" "}
        <E id={ID.deToledo}>Phil De Toledo</E> $1,300,000,{" "}
        <E id={ID.leffell}>Michael Leffell</E> $1,000,000,{" "}
        <E id={ID.levy}>Paul Levy</E> $1,000,000, and the Kraft Group,
        $2,000,000 across two profiles we have not yet merged (
        <E id={ID.kraft}>Kraft</E> and{" "}
        <E id={ID.kraftGroup}>Kraft Group LLC</E>). We also hold 19 small
        month-end receipts reported from Chain Bridge Bank, the
        committee&rsquo;s bank, totalling $1.35 million; we do not list them
        as contributions pending review of the underlying filings.
      </p>

      <p className={P}>
        None of the donors in that table is from Michigan. And the
        independent-expenditure lane runs alongside a conventional one:{" "}
        <E id={ID.aipacPac}>AIPAC&rsquo;s regular PAC</E> gave{" "}
        <E id={ID.stevensCampaign}>Stevens&rsquo; campaign committee</E> the
        standard $10,000 maximum across two $5,000 checks in the 2024 cycle
        &mdash; the ordinary, disclosed kind of support that the super PAC
        spending then multiplies a thousandfold.
      </p>

      <h2 className={H2}>2. The same machine, last cycle: what UDP&rsquo;s playbook did in 2024</h2>

      <p className={P}>
        Michigan is not UDP&rsquo;s first Democratic primary. Our database
        holds its 2024 independent-expenditure record in itemized
        Schedule&nbsp;E transactions, and the pattern now running against
        El-Sayed &mdash; heavy spending, mostly negative, rarely mentioning
        Israel &mdash; is the same one that ran against{" "}
        <E id={ID.bowman}>Jamaal Bowman</E> (44 itemized opposition buys in
        our records; Bowman lost his primary),{" "}
        and <E id={ID.bush}>Cori Bush</E> (52 itemized opposition buys; Bush
        lost). The crypto side ran the same play: Fairshake reported roughly
        $10.1 million in independent expenditures against{" "}
        <E id={ID.porter}>Katie Porter</E> in California&rsquo;s Senate
        primary (held in our records as one FEC aggregate across 60 filings,
        not as itemized buys), and Porter lost. UDP also supported <E id={ID.latimer}>George Latimer</E> against
        Bowman and <E id={ID.elfreth}>Sarah Elfreth</E> in Maryland &mdash;
        both won. The record is not unbroken:{" "}
        <E id={ID.min}>Dave Min</E> absorbed roughly $4.6 million in UDP
        opposition spending in our itemized records and won anyway.
      </p>

      <p className={P}>
        One more 2024 detail rhymes with Michigan. UDP did not only spend
        under its own name: on February 13, 2024 it moved{" "}
        <E id={ID.standingStrong}>$5 million to Standing Strong PAC</E>, the
        super PAC backing Adam Schiff in California&rsquo;s Senate race &mdash;
        the committee that then{" "}
        <A href="https://www.politico.com/news/2024/02/09/schiff-pac-ads-fox-news-00140785">
          bought ads on Fox News
        </A>{" "}
        nominally attacking Republican Steve Garvey in a way designed to boost
        him with GOP voters, helping squeeze Katie Porter out of the top-two
        primary. Spending routed through another committee&rsquo;s banner is
        structurally the same move OpenSecrets documents in Michigan &mdash;
        Center Forward capitalizing{" "}
        <span className="whitespace-nowrap">A Stronger Michigan</span> and the{" "}
        <E id={ID.centerForwardCommittee}>Center Forward Committee</E> &mdash;
        national money arriving one step removed from its origin, wearing a
        new name.
      </p>

      <h2 className={H2}>
        3. Who buys the &ldquo;centrist&rdquo; infrastructure: oil majors, last
        cycle&rsquo;s receipts
      </h2>

      <p className={P}>
        A Stronger Michigan&rsquo;s funding is 99% Center Forward, and Center
        Forward&rsquo;s donors are undisclosed. But its affiliated super PAC
        has a disclosure history. In the 2024 cycle, the largest corporate
        receipts into the same{" "}
        <E id={ID.centerForwardCommittee}>Center Forward Committee</E> that
        spent nearly $1 million for Stevens in May were{" "}
        <E id={ID.conocoPhillips}>ConocoPhillips</E> ($300,000, August 2023)
        and <E id={ID.chevron}>Chevron</E> ($200,000 across two checks) &mdash;
        alongside $483,000 transferred in from the{" "}
        <E id={ID.centerForward}>Center Forward</E> nonprofit itself. Center
        Forward&rsquo;s principal officer Jefferies Murray founded the{" "}
        <E id={ID.group535}>535 Group</E>, whose lobbying clients in our LDA
        records include Meta Platforms and D-Wave Government. The
        &ldquo;centrist Democrat&rdquo; infrastructure now boosting Stevens is,
        on its own filings, capitalized in part by oil majors and run by
        corporate lobbyists. (Its ad dollars, OpenSecrets notes, flow to{" "}
        <E id={ID.waterfront}>Waterfront Strategies</E>, a Washington
        media-buying firm.)
      </p>

      <h2 className={H2}>
        4. The layer the article couldn&rsquo;t reach: who capitalized
        Democracy Matters
      </h2>

      <p className={P}>
        OpenSecrets traces pro-Stevens spender Unite to Win to a $1.4 million
        June contribution from{" "}
        <E id={ID.democracyMatters}>Democracy Matters</E>, a 501(c)(4) whose
        filing shows $21 million raised &mdash; and there the FEC trail ends,
        because c4 donors are not disclosed to the FEC. IRS filings go one
        step further back. The{" "}
        <E id={ID.aif}>American Independent Foundation</E> &mdash; the
        Washington, D.C. 501(c)(3) led by veteran journalist Joe Conason that
        publishes The American Independent and a network of state
        &ldquo;Independent&rdquo; news outlets &mdash; including one{" "}
        <A href="https://www.mlive.com/public-interest/2024/05/a-newspaper-delivered-to-1-million-michigan-mailboxes-might-be-pink-slime.html">
          mailed to a million Michigan households in 2024
        </A>{" "}
        &mdash; reporting $58.7 million in 2024
        contributions from donors it does not name &mdash; disclosed an{" "}
        <A href="https://projects.propublica.org/nonprofits/organizations/331137541">
          $11,000,000 grant to Democracy Matters
        </A>{" "}
        (tax year 2024, purpose: &ldquo;educational program
        activities,&rdquo; grantee EIN 99-2900699 &mdash; the same EIN as the
        filing OpenSecrets cites), plus $10.1 million to the affiliated{" "}
        <E id={ID.democracyMattersFdn}>Democracy Matters Foundation</E>, a
        501(c)(3). That single grant equals more than half of everything
        Democracy Matters reported raising.
      </p>

      <p className={P}>
        To be precise about what this shows: charitable 501(c)(3) funds cannot
        legally finance electoral spending, and the grant predates and is not
        earmarked for the Unite to Win contribution. What the chain
        demonstrates is structure, not a violation &mdash; by the time a
        dollar reaches a Michigan ad buy, it has typically crossed two or
        three corporate forms, and each crossing resets the disclosure clock.
        The &ldquo;dark money&rdquo; problem in this primary is not one
        side&rsquo;s tactic; it is the plumbing both coalitions run on.
      </p>

      <h2 className={H2}>The plumbing, drawn out</h2>

      <div className="space-y-4 mb-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-4">
        <Hop
          from={
            <>
              <E id={ID.aipacOrg}>AIPAC (c4)</E>{" "}
              <span className="text-[#64748B]">donors undisclosed</span>
            </>
          }
          via="$30M this cycle (FEC)"
          to={
            <>
              <E id={ID.udp}>United Democracy Project</E>{" "}
              <span className="text-[#64748B]">
                &#8594; ~$20M spent in the MI race
              </span>
            </>
          }
        />
        <Hop
          from={
            <>
              <E id={ID.centerForward}>Center Forward (c4)</E>{" "}
              <span className="text-[#64748B]">
                donors undisclosed; 2024 super PAC receipts incl.{" "}
                <E id={ID.conocoPhillips}>ConocoPhillips</E> +{" "}
                <E id={ID.chevron}>Chevron</E>
              </span>
            </>
          }
          via="~$11M + $2.1M (FEC)"
          to={
            <>
              A Stronger Michigan +{" "}
              <E id={ID.centerForwardCommittee}>Center Forward Committee</E>{" "}
              <span className="text-[#64748B]">&#8594; ~$15M pro-Stevens</span>
            </>
          }
        />
        <Hop
          from={
            <>
              <E id={ID.aif}>American Independent Foundation (c3)</E>{" "}
              <span className="text-[#64748B]">donors undisclosed</span>
            </>
          }
          via="$11M grant (IRS 990)"
          to={
            <>
              <E id={ID.democracyMatters}>Democracy Matters (c4)</E>{" "}
              <span className="text-[#64748B]">
                &#8594; $1.4M &#8594; Unite to Win &#8594; $2.8M pro-Stevens
              </span>
            </>
          }
        />
        <Hop
          from={
            <>
              <E id={ID.tayeb}>Jukaku Tayeb</E>{" "}
              <span className="text-[#64748B]">
                El-Sayed&rsquo;s father-in-law; prior giving to Summer Lee, Ro
                Khanna
              </span>
            </>
          }
          via="$300K (FEC)"
          to={
            <>
              Fighting for Michigan PAC{" "}
              <span className="text-[#64748B]">
                &#8594; $1.8M+ pro-El-Sayed
              </span>
            </>
          }
        />
      </div>
      <p className="text-[11.5px] text-[#94A3B8] mb-4 leading-relaxed">
        Amounts are labeled by source: FEC = itemized Schedule&nbsp;A/E
        transactions; IRS 990 = Schedule&nbsp;I grants. A Stronger Michigan,
        Unite to Win, and Fighting for Michigan totals are from the FEC
        filings cited in the OpenSecrets article above; those committees are
        new this cycle and do not yet have inflow-complete profiles in our
        database, so we deliberately do not link profile pages for them.
      </p>

      <h2 className={H2}>What to watch next</h2>

      <ul className="list-disc pl-5 mb-4 space-y-2 text-[14px] leading-[1.7] text-[#334155]">
        <li>
          <strong>August 20:</strong> A Stronger Michigan&rsquo;s next monthly
          FEC report &mdash; the first look at who funded its July ad blitz,
          due more than two weeks after the August 4 primary is over.
        </li>
        <li>
          <strong>Daily until the primary:</strong> UDP&rsquo;s 24- and
          48-hour independent-expenditure notices on its{" "}
          <A href="https://www.fec.gov/data/committee/C00799031/?tab=spending">
            FEC filing page
          </A>
          , and the running picture on our{" "}
          <Link
            href="/israel-lobby"
            className="text-[#2563EB] font-medium underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
          >
            Israel Lobby tracker
          </Link>
          .
        </li>
        <li>
          <strong>After November:</strong> whether the committees that spent
          eight figures selecting a nominee spend comparably against{" "}
          Mike Rogers &mdash; in 2024, UDP&rsquo;s general-election spending
          was a fraction of its primary spending.
        </li>
      </ul>

      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-4 text-[12px] text-[#64748B] leading-relaxed">
        <p className="font-medium text-[#475569] mb-1">Methodology &amp; corrections</p>
        <p>
          Figures labeled as ours are sums of itemized transactions ingested
          from FEC bulk data and filings (Schedules A, B, and E), IRS 990
          Schedule&nbsp;I e-file data, and Senate LDA lobbying disclosures.
          They are lower bounds &mdash; itemization thresholds and filing lag
          mean totals can exceed them &mdash; and are never presented as
          committee-level totals, which we link to at the FEC instead. In
          preparing this analysis we also corrected our own records: we
          removed an unsourced $25 million &ldquo;Adelson&rdquo; entry that
          did not exist in FEC data, reattributed a $300,000 Center Forward
          Committee receipt from a same-surname individual to ConocoPhillips
          per the FEC record, and merged ten duplicate donor profiles. On
          October 23, 2026 we corrected the American Independent
          Foundation&rsquo;s 2024 contributions figure to $58.7 million,
          re-labelled UDP&rsquo;s roughly $20 million as spending in the race
          rather than against one candidate, narrowed the donor table&rsquo;s
          heading and listed the seven-figure donors it omits, and noted that
          the Fairshake figure is an FEC aggregate. See{" "}
          <Link href="/methodology" className="text-[#2563EB] underline">
            our methodology
          </Link>{" "}
          for how to report an error.
        </p>
      </div>
    </div>
  );
}
