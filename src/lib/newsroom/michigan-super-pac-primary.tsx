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
// transaction in our database with a primary-source URL, (b) a public
// record checked 2026-12-15, or (c) a claim cited to the OpenSecrets
// article or another named outlet. Credibility invariants
// (docs/ENGINEERING.md) apply in full.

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
  updatedAt: "2026-12-15",
  originalUrl:
    "https://www.opensecrets.org/news/2026/07/pacs-galore-michigans-democratic-senate-primary-is-now-a-super-pac-battleground",
  summary:
    "By mid-July outside groups had spent more than $52 million on Michigan's open Senate seat, most of it through four super PACs that OpenSecrets mapped here. Abdul El-Sayed won the August 4 primary and then the general election. Our companion analysis covers both: who funded the groups, when voters could see it, and where the money went in October.",
  licenseNote:
    "This article was originally published by OpenSecrets, a nonpartisan, nonprofit organization that tracks money in politics. It is republished here with attribution per its republishing guidelines. The original photo (Getty Images) and interactive charts are not included in this republication.",
  trackingPixelUrl:
    "https://www.opensecrets.org/news/wordpress_news/track-embed?article_id=45846",
  hasAnalysis: true,
  analysisTitle: "Who funded the outside money in Michigan’s Senate race",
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
      prefetch={false}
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
      <p className="mb-5 border-b border-[#D9DEE4] pb-3 text-[14px] leading-[1.7] text-[#10132A]">
        <strong className="font-semibold">Updated December 15, 2026.</strong>{" "}
        Abdul El-Sayed won the August 4 primary and the November 3 general
        election. OpenSecrets published the article below on July 22, before
        either vote, and its text is unchanged.{" "}
        <a
          href="#qpq-analysis"
          className="text-[#2563EB] underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
        >
          Our own analysis
        </a>{" "}
        follows it. It now covers both results and the campaign finance
        reports filed since.
      </p>

      <p className="text-[12px] italic text-[#64748B] border-l-2 border-[#E2E8F0] pl-3 mb-6">
        Editor&rsquo;s note: we omit the original article&rsquo;s photograph
        (Getty Images) and interactive charts for licensing reasons. Both
        appear in the{" "}
        <A href={michiganSuperPacPrimaryMeta.originalUrl}>original article</A>.
        The original spells the surname of El-Sayed&rsquo;s father-in-law
        &ldquo;Tayed&rdquo;. FEC records and our profile spell it Tayeb. The
        original also says the Democracy Matters that funded Unite to Win was
        founded by Adonal Foyle. Tax records show two groups. The funder is{" "}
        <A href="https://projects.propublica.org/nonprofits/organizations/992900699">
          a Washington 501(c)(4)
        </A>{" "}
        led by Bradley Beychok. Foyle&rsquo;s group is the{" "}
        <A href="https://projects.propublica.org/nonprofits/organizations/161609711">
          Democracy Matters Institute
        </A>{" "}
        of New Paltz, New York.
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
//
// Rewritten 2026-12-15 for the certified results of both 2026 elections and
// the reports filed through the December 3 post-general deadline.
//  * Results: Michigan Department of State, certified, 83 of 83 counties.
//  * Spending: Schedule E lines from regular FEC reports, split by the
//    election code each filer reported. Memo entries and 24/48-hour notices
//    are left out, because the regular reports repeat them.
//  * Receipts and transfers: Schedules A and B. The FEC file numbers are in
//    the filing links below.
// Receipts, transfers and spending are stages of one flow. Never add them.
// ---------------------------------------------------------------------------

// Entity IDs (canonical, post-migration-113)
const ID = {
  udp: "d5532e7a-f019-4b5e-853d-b2344493f62f",
  aipacOrg: "a6421c1a-7f0f-450f-ac30-8b61d9699060",
  aipacPac: "3bd220d4-aa74-4708-a9dd-7123a791a290",
  stevensHouseCampaign: "20e9e285-581d-4af7-8b2d-089a6736b968",
  koum: "3d31c140-5454-4201-b2c6-3c430bfef9b7",
  jacobson: "5e78ac7e-0039-4848-b24f-7a4c03d766b5",
  saban: "db890e85-d8eb-48f0-9942-4579ac5d19c7",
  marcus: "1d9589ba-e8e0-44dc-b605-39d745813203",
  lerner: "2b935e23-4ab4-46a7-8191-ec256263a535",
  rowan: "fe877a48-0021-4f5e-9ff1-527e988bb10b",
  singer: "98473a19-1d68-4570-8b47-745976a72589",
  bowman: "61048e27-9cb3-49bd-98c3-7c6adbcb3e9c",
  bush: "9c54a765-fc0c-4359-82d1-582e5c69107c",
  latimer: "d39c889d-7109-4dac-93e6-eb40a9b3f102",
  elfreth: "2cc9a83e-5ac8-4d72-80c5-86b36ab82492",
  min: "60a950d6-b292-45d2-937e-74ab9b206474",
  porter: "828d5fe0-c8ea-418a-9979-77558c01d4d7",
  standingStrong: "df9580fd-f978-4cb4-bc70-4ee3f49e7078",
  senateLeadershipFund: "beecfecf-e3f1-4240-951d-2bb6bc6bdc8a",
  winSenate: "1a42e359-26d5-4a12-b816-7e7f4bc6bd93",
  centerForward: "b2d3f8fb-ed00-489f-903e-f64c9948b4d2",
  centerForwardCommittee: "6d977896-ee68-46d3-bb6a-bce2913a036c",
  realtors: "463d8bdc-df46-468f-98db-4c0e5657fcf0",
  conocoPhillips: "17f70cbd-370f-4a37-b533-fbe71e5d6214",
  chevron: "504c07e1-b70c-4f80-be1d-965580450551",
  group535: "83545335-29fa-463d-a9f4-4617326d039f",
  waterfront: "dea0e95b-9020-43bd-951a-e0e95a057d4f",
  democracyMatters: "f184b30a-618f-4df2-bf73-cbf1d6341497",
  democracyMattersFdn: "fde92011-b798-4cd4-89af-243bd031930e",
  aif: "86e796c5-107a-4a47-be5d-7938a19cffbe",
  tayeb: "dde871b0-88d7-48d2-a0c2-e1436c17aed4",
  // Seven-figure UDP donors omitted from the table (confirmed 2026-12-15).
  // Tony Rubin has no profile we can match with certainty, so no link.
  kraftGroup: "667bc265-648f-46b4-bb87-59ec4f3e3bd2",
  zalik: "bce11e81-584f-4d6f-acbe-deb0e7720406",
  frank: "bed4bf33-3022-426b-b087-86dba0d53138",
  lindaRubin: "99b87047-3688-4ba6-8e16-fc7fa303f75b",
  kohn: "2b3fb9bd-d585-46bd-90de-8dc7d6c2e216",
  hartman: "5c7dc7f5-7597-4bd5-8b6a-211d697c884b",
  manzanita: "3b17042d-fb8a-45fc-908b-37a190f8aaef",
  schwartzberg: "c84d7494-3c66-4a5c-9922-ee4eef33e513",
  leffell: "60bce60a-7c84-479d-9b07-ee32e215ef35",
  deToledo: "befc1fa9-40cc-4de9-bdd4-7febd75ab200",
  grossman: "c5af6c53-bee1-4498-9515-ceaedaf4c08b",
  messer: "639cd46f-b001-4900-beb3-9ccdf7fd05f2",
  rayant: "2b45174e-4611-4551-a8ed-bfe7b07ddc5f",
  levy: "de9be7cb-02e4-4817-9b38-04c02cfe5c51",
} as const;

const EL_SAYED = "S6MI00418";
const STEVENS = "S6MI00426";

/** FEC search: independent spending on these candidates, by one group or all */
function fecSpending(candidates: string[], committee?: string) {
  const query = [
    "data_type=processed",
    "is_notice=false",
    "most_recent=true",
    ...candidates.map((c) => `candidate_id=${c}`),
    ...(committee ? [`q_spender=${committee}`] : []),
  ];
  return `https://www.fec.gov/data/independent-expenditures/?${query.join("&")}`;
}

/** FEC search: one committee's payments to other committees in a cycle */
function fecTransfers(committee: string, cycle: number) {
  return `https://www.fec.gov/data/disbursements/?data_type=processed&committee_id=${committee}&two_year_transaction_period=${cycle}&line_number=F3X-23`;
}

/** One report, as filed with the FEC */
function fecReport(committee: string, file: number) {
  return `https://docquery.fec.gov/cgi-bin/forms/${committee}/${file}/`;
}

// Tailwind does not scan src/lib (see the @source lines in globals.css). A class used only here never loads,
// so use classes that a file under src/app or src/components already uses.
const TABLE =
  "w-full border-y border-[#94A3B8] text-[13px] leading-normal text-[#334155]";
const ROW = "border-t border-[#E2E8F0] align-top";
const TH_END = "py-2 font-medium text-[#475569] align-bottom";
const TH = `${TH_END} pr-3`;
const CELL_END = "py-2";
const CELL = `${CELL_END} pr-3`;
const NUM = `${CELL} text-right tabular-nums text-[#10132A]`;
const NOTE = "mt-3 mb-5 text-[12.5px] leading-relaxed text-[#64748B]";

/** Keeps a name or a tax-code section on one line in a narrow table cell. */
function NoBreak({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap">{children}</span>;
}

const PRIMARY_SPENDING: {
  side: React.ReactNode;
  total: string;
  groups: {
    name: React.ReactNode;
    /** FEC committee id; left out for the row that gathers smaller groups */
    committee?: string;
    spent: string;
    funder: React.ReactNode;
  }[];
}[] = [
  {
    side: (
      <>
        For Stevens or against <NoBreak>El-Sayed</NoBreak>
      </>
    ),
    total: "$54,258,518",
    groups: [
      {
        name: <E id={ID.udp}>United Democracy Project</E>,
        committee: "C00799031",
        spent: "$30,658,730",
        funder: (
          <>
            <E id={ID.aipacOrg}>AIPAC</E>, 26%
          </>
        ),
      },
      {
        name: "A Stronger Michigan",
        committee: "C00952259",
        spent: "$17,344,929",
        funder: (
          <>
            <E id={ID.centerForward}>Center Forward</E>, 98%
          </>
        ),
      },
      {
        name: "Unite to Win",
        committee: "C00739771",
        spent: "$3,987,047",
        funder: (
          <>
            <E id={ID.democracyMatters}>Democracy Matters</E>, more than 99%
          </>
        ),
      },
      {
        name: "Fight for Michigan PAC",
        committee: "C00956904",
        spent: "$1,038,514",
        funder: "American Center, 100%",
      },
      {
        name: <E id={ID.centerForwardCommittee}>Center Forward Committee</E>,
        committee: "C00568444",
        spent: "$999,999",
        funder: (
          <>
            <E id={ID.centerForward}>Center Forward</E>, 80%
          </>
        ),
      },
      { name: "Ten other groups", spent: "$229,299", funder: "" },
    ],
  },
  {
    side: (
      <>
        For <NoBreak>El-Sayed</NoBreak> or against Stevens
      </>
    ),
    total: "$4,960,551",
    groups: [
      {
        name: "Fighting for Michigan PAC",
        committee: "C00919373",
        spent: "$2,982,257",
        funder: "UAW V-CAP, the autoworkers’ union PAC, 16%",
      },
      {
        name: "American Priorities",
        committee: "C00932723",
        spent: "$678,200",
        funder: "Mohammad Waqas, 13%",
      },
      { name: "Seventeen other groups", spent: "$1,300,093", funder: "" },
    ],
  },
];

const UDP_FUNDERS: {
  id: string;
  name: string;
  total: string;
  note: string;
}[] = [
  {
    id: ID.aipacOrg,
    name: "American Israel Public Affairs Committee (c4)",
    total: "$51,500,000",
    note: "incl. $30M in the 2026 cycle",
  },
  { id: ID.koum, name: "Jan Koum", total: "$7,000,000", note: "WhatsApp co-founder" },
  {
    id: ID.jacobson,
    name: "Jonathon Jacobson",
    total: "$6,575,000",
    note: "Highfields Capital Management founder",
  },
  { id: ID.singer, name: "Paul Singer", total: "$5,600,000", note: "Elliott Management" },
  { id: ID.saban, name: "Haim Saban", total: "$5,000,000", note: "Saban Capital Group" },
  { id: ID.marcus, name: "Bernard Marcus", total: "$4,000,000", note: "Home Depot co-founder" },
  { id: ID.lerner, name: "Helaine Lerner", total: "$3,250,000", note: "philanthropist" },
  { id: ID.rowan, name: "Marc Rowan", total: "$3,000,000", note: "Apollo Global Management" },
];

/** Stages of the flow, in order. Rows overlap, so the table has no total. */
const MONEY_FLOW: {
  from: React.ReactNode;
  amount: string;
  to: React.ReactNode;
  spent?: string;
}[] = [
  {
    from: (
      <>
        <E id={ID.aipacOrg}>AIPAC</E>, a <NoBreak>501(c)(4)</NoBreak>
      </>
    ),
    amount: "$30M",
    to: <E id={ID.udp}>United Democracy Project</E>,
    spent: "Spent $30.7M on the primary",
  },
  {
    from: <E id={ID.udp}>United Democracy Project</E>,
    amount: "$12M",
    to: "GLCF, Inc.",
    spent: "Spent $25.6M on the general election",
  },
  {
    from: "GLCF, Inc.",
    amount: "$13.5M",
    to: "TFM",
    spent: "Spent $15.3M on the general election",
  },
  {
    from: (
      <>
        <E id={ID.centerForward}>Center Forward</E>, a <NoBreak>501(c)(4)</NoBreak>
      </>
    ),
    amount: "$17.8M",
    to: "A Stronger Michigan",
    spent: "Spent $17.3M on the primary",
  },
  {
    from: <E id={ID.centerForward}>Center Forward</E>,
    amount: "$4.9M",
    to: <E id={ID.centerForwardCommittee}>Center Forward Committee</E>,
    spent: "Spent $1.0M on the primary",
  },
  {
    from: (
      <>
        <E id={ID.aif}>American Independent Foundation</E>, a <NoBreak>501(c)(3)</NoBreak>
      </>
    ),
    amount: "$11M",
    to: (
      <>
        <E id={ID.democracyMatters}>Democracy Matters</E>, a <NoBreak>501(c)(4)</NoBreak>
      </>
    ),
  },
  {
    from: <E id={ID.democracyMatters}>Democracy Matters</E>,
    amount: "$5.4M",
    to: "Unite to Win",
    spent: "Spent $4.0M on the primary",
  },
  {
    from: (
      <>
        American Center, a <NoBreak>501(c)(4)</NoBreak>
      </>
    ),
    amount: "$1.0M",
    to: "Fight for Michigan PAC",
    spent: "Spent $1.0M on the primary",
  },
  {
    from: "IMEU Policy Project, a nonprofit",
    amount: "$0.4M",
    to: "Fighting for Michigan PAC",
    spent: "Spent $3.0M on the primary",
  },
  {
    from: (
      <>
        <E id={ID.tayeb}>Jukaku Tayeb</E>, El-Sayed&rsquo;s father-in-law
      </>
    ),
    amount: "$0.3M",
    to: "Fighting for Michigan PAC",
  },
  {
    from: (
      <>
        Fig and Olive Action, a <NoBreak>501(c)(4)</NoBreak>
      </>
    ),
    amount: "$0.8M",
    to: "American Priorities",
    spent: "Spent $0.7M on the primary",
  },
];

export function MichiganSuperPacPrimaryAnalysis() {
  return (
    <div>
      <p className={P}>
        Abdul El-Sayed won the Democratic primary for Michigan&rsquo;s open
        Senate seat on August 4, 2026 with{" "}
        <A href="https://mvic.sos.state.mi.us/votehistory/Index?type=C&electionDate=8-4-2026">
          48.4% of the vote
        </A>
        . Haley Stevens took 47.6%. The certified margin was 13,792 votes out
        of 1.5 million. On November 3 El-Sayed beat Republican Mike Rogers,{" "}
        <A href="https://mvic.sos.state.mi.us/votehistory/Index?type=C&electionDate=11-3-2026">
          52.6% to 45.4%
        </A>
        .
      </p>

      <p className={P}>
        OpenSecrets counted more than $52 million of outside spending through
        mid-July. Reports filed since then put the primary total at $74.3
        million. About $15 million of that concerned Rogers, who had no
        primary opponent. Of the rest, groups spent{" "}
        <A href={fecSpending([EL_SAYED, STEVENS])}>
          $54.3 million for Stevens or against El-Sayed
        </A>
        . They spent $5.0 million for El-Sayed or against Stevens. That is 11
        to 1.
      </p>

      <p className={P}>
        The side with less outside money won. It won again in November. By our
        count, groups spent about $172 million for Rogers or against El-Sayed
        in the general election and about $93 million on the other side.
        Bridge Michigan{" "}
        <A href="https://bridgemi.com/michigan-politics/us-senate-race-was-michigans-most-expensive-ever-it-wasnt-even-close/">
          counted $342 million
        </A>{" "}
        of outside spending over both elections. We count $339 million.
      </p>

      <p className={P}>
        We followed the primary money back one layer, then forward into the
        general election. The figures come from federal campaign finance
        filings and nonprofit tax returns. The links open the filing or our
        profile.
      </p>

      <h2 className={H2}>1. Who paid for the primary</h2>

      <p className={P}>
        Seven groups did more than 97% of the spending that named a Democrat.
      </p>

      <table className={TABLE}>
        <thead>
          <tr>
            <th scope="col" className={`${TH} text-left`}>
              Group
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Spent on the primary
            </th>
            <th scope="col" className={`${TH_END} text-left`}>
              Largest funder, and its share of the group&rsquo;s receipts
            </th>
          </tr>
        </thead>
        {PRIMARY_SPENDING.map((s) => (
          <tbody key={s.total}>
            <tr className="border-t border-[#94A3B8] align-top font-semibold text-[#10132A]">
              <th scope="rowgroup" className={`${CELL} text-left`}>
                {s.side}
              </th>
              <td className={NUM}>{s.total}</td>
              <td className={CELL_END} />
            </tr>
            {s.groups.map((g) => (
              <tr key={g.spent} className={ROW}>
                <td className={CELL}>{g.name}</td>
                <td className={NUM}>
                  {g.committee ? (
                    <A href={fecSpending([EL_SAYED, STEVENS], g.committee)}>
                      {g.spent}
                    </A>
                  ) : (
                    g.spent
                  )}
                </td>
                <td className={CELL_END}>{g.funder}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>

      <p className={NOTE}>
        Independent spending reported for the August 4 primary, rounded to the
        dollar. The dollar links open each group&rsquo;s FEC rows, including
        any for the general election. Shares are of all the money each group
        reported raising in the 2026 cycle. Fight for Michigan PAC and Fighting for
        Michigan PAC are different committees. They backed different
        candidates.
      </p>

      <p className={P}>
        The largest funder of every Stevens-side group named in that table is
        a nonprofit that does not name its donors. Four of the five got at
        least 80% of their money from one.
      </p>

      <h2 className={H2}>
        2. $11.9 million was first reported after the vote
      </h2>

      <p className={P}>
        Groups must report large ad buys within 24 or 48 hours. They can name
        the donors later, in their next regular report. For much of the money
        that came in during July, that report was due after the August 4
        primary.
      </p>

      <p className={P}>
        <E id={ID.centerForward}>Center Forward</E> gave A Stronger Michigan
        $6.9 million in July.{" "}
        <A href={fecReport("C00952259", 2008224)}>The report naming it</A> was
        filed on August 20.{" "}
        <E id={ID.democracyMatters}>Democracy Matters</E> gave Unite to Win $3
        million on July 14 and $1 million on July 21.{" "}
        <A href={fecReport("C00739771", 2025662)}>That report</A> was filed on
        October 15, 72 days after the primary. American Center gave Fight for
        Michigan PAC $1 million on July 22.{" "}
        <A href={fecReport("C00956904", 2026872)}>That report</A> was also
        filed on October 15. Together the three gave $11.9 million in July.
      </p>

      <p className={P}>
        The El-Sayed side had the same gap at a smaller scale, $350,000. The
        IMEU Policy Project gave Fighting for Michigan PAC $100,000 on July
        27,{" "}
        <A href={fecReport("C00919373", 2009043)}>reported on August 20</A>.
        Fig and Olive Action gave American Priorities $250,000 on July 17,{" "}
        <A href={fecReport("C00932723", 2021005)}>reported on October 13</A>.
      </p>

      <p className={P}>
        The rules allow this. They let a committee raise the money, run the
        ads and name the donor after the count. The Campaign Legal Center
        found{" "}
        <A href="https://campaignlegal.org/document/pop-super-pacs-2026-election">
          65 super PACs
        </A>{" "}
        that kept their backers hidden until after a 2026 vote, with money
        from both parties&rsquo; sides. Fight for Michigan PAC is one of them.
        It is a corrupt system, and a lawful one.
      </p>

      <h2 className={H2}>3. United Democracy Project spent the most</h2>

      <p className={P}>
        <E id={ID.udp}>United Democracy Project</E> (UDP) spent{" "}
        <A href={fecSpending([EL_SAYED, STEVENS], "C00799031")}>
          $30.7 million on the primary
        </A>
        , more than half of the money on the Stevens side. It spent $20.1
        million against El-Sayed and $10.5 million for Stevens. As of mid-July
        the ads{" "}
        <A href="https://www.ap.org/news-highlights/elections/2026/aipac-has-spent-a-record-amount-on-michigans-senate-primary-the-biggest-test-of-its-influence-yet/">
          never mentioned Israel
        </A>
        , the AP reported.
      </p>

      <p className={P}>
        <E id={ID.aipacOrg}>AIPAC&rsquo;s own 501(c)(4) treasury</E> is
        UDP&rsquo;s largest funder. It gave{" "}
        <A href="https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00799031&contributor_name=AMERICAN%20ISRAEL%20PUBLIC%20AFFAIRS%20COMMITTEE&two_year_transaction_period=2026">
          $25 million on September 25, 2025 and $5 million on December 23,
          2025
        </A>
        . That is 26% of the $113.9 million UDP raised in the 2026 cycle
        through November 23. AIPAC is itself a nonprofit that does not disclose
        its donors. Thus about a quarter of UDP&rsquo;s money is, in
        disclosure terms, a dead end.
      </p>

      <p className={P}>
        AIPAC has given UDP $51.5 million since 2022. Seven other donors gave
        $3 million or more as individuals:
      </p>

      <table className={TABLE}>
        <thead>
          <tr>
            <th scope="col" className={`${TH} text-left`}>
              Funder
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Given to UDP, 2022&ndash;2026 cycles
            </th>
            <th scope="col" className={`${TH_END} text-left`}>
              Background
            </th>
          </tr>
        </thead>
        <tbody>
          {UDP_FUNDERS.map((f) => (
            <tr key={f.id} className={ROW}>
              <td className={CELL}>
                <E id={f.id}>{f.name}</E>
              </td>
              <td className={NUM}>{f.total}</td>
              <td className={CELL_END}>{f.note}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className={NOTE}>
        Sums of itemized{" "}
        <A href="https://www.fec.gov/data/receipts/?committee_id=C00799031&two_year_transaction_period=2022&two_year_transaction_period=2024&two_year_transaction_period=2026">
          FEC receipts
        </A>{" "}
        through November 23, 2026. AIPAC&rsquo;s figure leaves out $55,843 of
        rent and benefit reimbursements. Our profile pages can lag these
        figures. Two organizations and 13 more individuals gave $1 million or
        more: <E id={ID.kraftGroup}>Kraft Group LLC</E> $3,000,000,{" "}
        <E id={ID.zalik}>David Zalik</E> $2,100,000,{" "}
        <E id={ID.frank}>Blair Frank</E> $1,903,150,{" "}
        <E id={ID.lindaRubin}>Linda Rubin</E> $1,900,000,{" "}
        <E id={ID.kohn}>Victor Kohn</E> $1,650,000,{" "}
        <E id={ID.hartman}>Alan Hartman</E> $1,600,000,{" "}
        <E id={ID.manzanita}>Manzanita Action Fund</E>, a 501(c)(4),
        $1,600,000, <E id={ID.schwartzberg}>Andrew Schwartzberg</E>{" "}
        $1,558,600, <E id={ID.leffell}>Michael Leffell</E> $1,500,000,{" "}
        <E id={ID.deToledo}>Phil De Toledo</E> $1,300,000,{" "}
        <E id={ID.grossman}>Sanford Grossman</E> $1,250,000,{" "}
        <E id={ID.messer}>David Messer</E> $1,200,000,{" "}
        <E id={ID.rayant}>Garry Rayant</E> $1,200,000,{" "}
        <E id={ID.levy}>Paul Levy</E> $1,000,000 and Tony Rubin $1,000,000.
      </p>

      <p className={P}>
        None of the donors in that table listed a Michigan address. Direct
        giving ran alongside the ads. <E id={ID.aipacPac}>AIPAC&rsquo;s regular PAC</E>{" "}
        gave{" "}
        <E id={ID.stevensHouseCampaign}>Stevens&rsquo; House campaign</E>{" "}
        $10,000, the legal maximum, in each of the last three cycles.
        UDP&rsquo;s spending on the primary is about 3,000 times that. The PAC
        also passed along{" "}
        <A href="https://www.fec.gov/data/disbursements/?data_type=processed&committee_id=C00797670&recipient_name=STEVENS&two_year_transaction_period=2026">
          $371,000 in earmarked gifts
        </A>{" "}
        from individuals to Stevens&rsquo; House and Senate campaigns in the
        2026 cycle. On October 21 AIPAC told its members it will{" "}
        <A href="https://www.cnbc.com/2026/10/21/aipac-candidate-endorsements-pac-contributions-israel-election.html">
          stop endorsing candidates and stop giving through its PAC
        </A>
        . UDP continues. Thus the channel with a limit closes and the one
        without a limit stays open.
      </p>

      <h2 className={H2}>4. UDP in other races</h2>

      <p className={P}>
        Michigan was not UDP&rsquo;s first Democratic primary. Our database
        holds its 2024 spending in itemized Schedule&nbsp;E transactions. It
        spent $9.9 million against <E id={ID.bowman}>Jamaal Bowman</E> in 44
        buys. Bowman lost. It spent $5.2 million against{" "}
        <E id={ID.bush}>Cori Bush</E> in 52 buys. Bush lost. It backed{" "}
        <E id={ID.latimer}>George Latimer</E> against Bowman and{" "}
        <E id={ID.elfreth}>Sarah Elfreth</E> in Maryland. Both won. But it
        also spent $4.6 million against <E id={ID.min}>Dave Min</E>, who won
        anyway. The crypto side ran the same play. Fairshake reported roughly
        $10.0 million against <E id={ID.porter}>Katie Porter</E> in
        California&rsquo;s Senate primary. Porter lost.
      </p>

      <p className={P}>
        UDP also pays other committees. It sent $8.55 million to six of them
        in the 2024 cycle. The largest payment was{" "}
        <E id={ID.standingStrong}>$5 million to Standing Strong PAC</E> on{" "}
        <A href={fecReport("C00799031", 1765117)}>February 13, 2024</A>. That
        super PAC backed Adam Schiff in
        California&rsquo;s Senate race. Four days before the payment, Politico
        had reported that group&rsquo;s first ads. They ran on Fox News
        against Republican Steve Garvey. Politico called them{" "}
        <A href="https://www.politico.com/news/2024/02/09/schiff-pac-ads-fox-news-00140785">
          an indirect effort
        </A>{" "}
        to keep Porter out of the runoff. The other five committees got{" "}
        <A href={fecTransfers("C00799031", 2024)}>$3.55 million</A>. In the
        2026 cycle UDP sent{" "}
        <A href={fecTransfers("C00799031", 2026)}>
          $13.1 million to six committees
        </A>{" "}
        through September. Then it sent nearly as much to a seventh in
        October.
      </p>

      <h2 className={H2}>
        5. In October UDP sent $12 million to another super PAC
      </h2>

      <p className={P}>
        UDP spent $0.8 million under its own name on the general election. It
        sent $12 million to GLCF, Inc., a super PAC registered in 2023 as
        Great Lakes Conservatives Fund. GLCF backed Rogers. The payments were
        $3 million on October 15, $5 million on October 22 and $4 million on
        October 26. The last reports due before the election covered money
        through October 14.{" "}
        <A href={fecReport("C00799031", 2057564)}>UDP&rsquo;s report</A> and{" "}
        <A href={fecReport("C00853861", 2058134)}>GLCF&rsquo;s report</A>{" "}
        itemized the payments on December 3, 30 days after the election. News
        reports in October had described{" "}
        <A href="https://www.newsweek.com/aipac-dumps-last-minute-9m-behind-mike-rogers-in-rebuke-of-abdul-el-sayed-12607752">
          a plan of up to $9 million
        </A>
        .
      </p>

      <p className={P}>
        GLCF also paid another committee. It sent $13.5 million to{" "}
        <A href="https://www.fec.gov/data/committee/C00960138/">
          a Detroit super PAC
        </A>{" "}
        that registered on August 27 as Democrats for Mike Rogers. It has
        since renamed itself twice and is now TFM. Of that money, $7.75
        million moved on October 22 and 26, the same days UDP&rsquo;s second
        and third payments reached GLCF. GLCF supplied 86% of TFM&rsquo;s
        receipts. TFM spent{" "}
        <A href={fecReport("C00960138", 2057827)}>
          $15.3 million on the race
        </A>
        , including $11.4 million against El-Sayed. The Detroit News{" "}
        <A href="https://www.detroitnews.com/story/news/politics/2026/12/04/aipac-abdul-el-sayed-mike-rogers-michigan-senate/93086887007/">
          reported the payments
        </A>{" "}
        on December 4. The filings show dates and amounts. They do not show
        which dollars paid for which ads.
      </p>

      <p className={P}>
        UDP put $43.5 million into the two elections: $31.5 million in its own
        ads and $12 million to GLCF. The largest spenders in the general
        election were the super PACs aligned with each party&rsquo;s Senate
        leadership. The{" "}
        <E id={ID.senateLeadershipFund}>Senate Leadership Fund</E> spent{" "}
        <A href={fecReport("C00571703", 2057236)}>$47.3 million</A> on
        Rogers&rsquo; side. <E id={ID.winSenate}>WinSenate</E> spent{" "}
        <A href={fecReport("C00865444", 2059198)}>$46.6 million</A> on
        El-Sayed&rsquo;s.
      </p>

      <h2 className={H2}>
        6. One nonprofit supplied 98% of A Stronger Michigan&rsquo;s money
      </h2>

      <p className={P}>
        A Stronger Michigan registered on June 1 and filed its{" "}
        <A href={fecReport("C00952259", 2011334)}>final report</A> on
        September 10. It raised $18.1 million.{" "}
        <E id={ID.centerForward}>Center Forward</E> gave $17.8 million of that
        between June 2 and July 23. Center Forward is a 501(c)(4) that does
        not name its donors. It reported{" "}
        <A href="https://projects.propublica.org/nonprofits/organizations/272429741">
          $7.3 million of revenue for 2024
        </A>{" "}
        and{" "}
        <A href="https://www.irs.gov/charities-non-profits/exempt-organizations-business-master-file-extract-eo-bmf">
          $9.5 million for 2025
        </A>
        . Thus in under eight weeks it gave one super PAC nearly twice what it
        took in during all of 2025. OpenSecrets found that A Stronger Michigan
        had sent nearly $9.8 million by mid-July to{" "}
        <E id={ID.waterfront}>Waterfront Strategies</E>, a Washington
        media-buying firm.
      </p>

      <p className={P}>
        Center Forward also has its own super PAC,{" "}
        <E id={ID.centerForwardCommittee}>Center Forward Committee</E>, which
        spent nearly $1 million for Stevens in May. A super PAC has to name
        its donors. In the 2026 cycle 80% of its money came from Center
        Forward itself, $4.9 million. The{" "}
        <E id={ID.realtors}>National Association of Realtors</E> gave{" "}
        <A href={fecReport("C00568444", 2039520)}>$750,000 on October 1</A>.{" "}
        <E id={ID.chevron}>Chevron</E> gave{" "}
        <A href="https://www.fec.gov/data/receipts/?data_type=processed&committee_id=C00568444&two_year_transaction_period=2026">
          $200,000
        </A>
        , the same as in the 2024 cycle.{" "}
        <E id={ID.conocoPhillips}>ConocoPhillips</E> gave $300,000 in August
        2023. Center Forward&rsquo;s treasurer, Jefferies Murray, founded the{" "}
        <E id={ID.group535}>535 Group</E>. That firm&rsquo;s lobbying clients
        in our LDA records include Meta Platforms and D-Wave Government.
      </p>

      <h2 className={H2}>7. Who paid Democracy Matters</h2>

      <p className={P}>
        Unite to Win raised{" "}
        <A href="https://www.fec.gov/data/committee/C00739771/?cycle=2026">
          $5.4 million in the 2026 cycle
        </A>
        . All but $10,000 came from{" "}
        <E id={ID.democracyMatters}>Democracy Matters</E>, a 501(c)(4). The
        FEC trail ends there, because c4 donors are not disclosed to the FEC.
        But IRS filings go one step further back. The{" "}
        <E id={ID.aif}>American Independent Foundation</E> is a Washington,
        D.C. 501(c)(3) led by veteran journalist Joe Conason. It publishes The
        American Independent and a network of state
        &ldquo;Independent&rdquo; news outlets. One of them was{" "}
        <A href="https://www.mlive.com/public-interest/2024/05/a-newspaper-delivered-to-1-million-michigan-mailboxes-might-be-pink-slime.html">
          mailed to a million Michigan households in 2024
        </A>
        . The foundation reported $58.7 million in 2024 contributions from
        donors it does not name. It disclosed an{" "}
        <A href="https://projects.propublica.org/nonprofits/organizations/331137541">
          $11 million grant to Democracy Matters
        </A>{" "}
        (tax year 2024, purpose: &ldquo;educational program
        activities,&rdquo; grantee EIN 99-2900699, the same EIN as the filing
        OpenSecrets cites). It also disclosed $10.1 million to the affiliated{" "}
        <E id={ID.democracyMattersFdn}>Democracy Matters Foundation</E>, a
        501(c)(3). The $11 million grant equals 22% of the{" "}
        <A href="https://projects.propublica.org/nonprofits/organizations/992900699">
          $49.3 million
        </A>{" "}
        Democracy Matters reported raising in its first two tax years, which
        ended in June 2024 and June 2025.
      </p>

      <p className={P}>
        Charitable 501(c)(3) funds cannot legally finance electoral spending.
        The grant predates the Unite to Win contributions and is not earmarked
        for them. The chain shows how the money is structured. It does not
        show a violation. But by the time a dollar reaches a Michigan ad buy,
        it has typically crossed two or three corporate forms. Each crossing
        resets the disclosure clock.
      </p>

      <h2 className={H2}>8. Who paid on the El-Sayed side</h2>

      <p className={P}>
        Fighting for Michigan PAC raised $3.9 million through July 31. Stevens
        criticized it over one donor, <E id={ID.tayeb}>Jukaku Tayeb</E>,
        El-Sayed&rsquo;s father-in-law. Tayeb gave $300,000. A nonprofit gave
        more. The IMEU Policy Project, which{" "}
        <A href="https://jewishinsider.com/2026/12/imeu-policy-project-anti-israel-nbc-ad-dark-money/">
          does not disclose its donors
        </A>
        , gave $400,000, or 10% of the total. The PAC&rsquo;s first reports
        named that donor as Institute for Middle East Understanding, Inc.{" "}
        <A href={fecReport("C00919373", 2029348)}>An amendment</A> filed on
        October 17 changed it to the Policy Project.
      </p>

      <p className={P}>
        Fig and Olive Action,{" "}
        <A href="https://insidepoliticalmoney.com/news/american-priorities-scored-big-wins-against-aipac-now-what/">
          a 501(c)(4)
        </A>
        , gave American Priorities $820,000 in the 2026 cycle, also about 10%
        of its receipts. Both sides took money from nonprofits that do not name their
        donors. The amounts differ. The four Stevens-side groups funded mainly
        that way spent $23.4 million on the primary. The two El-Sayed-side
        groups in our table spent $3.7 million in all.
      </p>

      <h2 className={H2}>How the money moves</h2>

      <table className={TABLE}>
        <thead>
          <tr>
            <th scope="col" className={`${TH} text-left`}>
              Paid by
            </th>
            <th scope="col" className={`${TH} text-right`}>
              Amount
            </th>
            <th scope="col" className={`${TH_END} text-left`}>
              Paid to
            </th>
          </tr>
        </thead>
        <tbody>
          {MONEY_FLOW.map((m, i) => (
            <tr key={i} className={ROW}>
              <td className={CELL}>{m.from}</td>
              <td className={NUM}>{m.amount}</td>
              <td className={CELL_END}>
                {m.to}
                {m.spent && (
                  <span className="block text-[#64748B]">{m.spent}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className={NOTE}>
        Payments are 2026-cycle totals from FEC reports through November 23,
        2026. The $11 million grant is from the foundation&rsquo;s 2024 tax
        return. Spending is on the Michigan Senate race only. Each row is one
        stage of a flow, so the rows cannot be added together. We link a
        profile only where our database holds that group&rsquo;s receipts.
      </p>

      <h2 className={H2}>What is still undisclosed</h2>

      <ul className="list-disc pl-5 mb-5 space-y-2 text-[14px] leading-[1.7] text-[#334155]">
        <li>
          UDP and GLCF owe year-end reports on January 31, 2027. Those reports
          cover November 24 to December 31. The running picture is on our{" "}
          <Link
            href="/israel-lobby"
            className="text-[#2563EB] font-medium underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
          >
            Israel Lobby tracker
          </Link>
          .
        </li>
        <li>
          Center Forward&rsquo;s 2026 tax return is due in May 2027, or in
          November with an extension. It will show the money going out. The
          public copy will not name donors.
        </li>
        <li>
          A Stronger Michigan and Fight for Michigan PAC have filed their
          final reports. Neither will disclose anything more.
        </li>
      </ul>

      <div className="border-t border-[#D9DEE4] pt-4 text-[12.5px] text-[#64748B] leading-relaxed">
        <p className="font-medium text-[#475569] mb-1">
          Methodology &amp; corrections
        </p>
        <p className="mb-3">
          Figures labeled as ours are sums of itemized transactions from FEC
          bulk data and filings (Schedules A, B, and E), IRS 990
          Schedule&nbsp;I e-file data, and Senate LDA lobbying disclosures.
          They are lower bounds. Itemization thresholds and filing lag mean
          totals can exceed them. The reports we used run through November 23,
          2026. The FEC&rsquo;s search pages lag the filings. On December 15
          they stopped at September 30, so our totals include some payments
          that those pages do not show yet. Committee receipts are the totals
          each committee reported to the FEC. Spending is split by the
          election each group reported. Groups often report an estimate when
          an ad runs and the payment in a later report. We count the payment.
          We leave out the estimates and the 24- and 48-hour notices. Vote
          totals are the certified results from the Michigan Department of
          State. We checked every figure on December 15, 2026.
        </p>
        <p className="mb-3">
          On December 15, 2026 we updated this analysis for the results of
          both elections and corrected our earlier version. The $11 million
          grant equals 22% of what Democracy Matters reported raising, not
          more than half. We had counted one of its two tax returns. Standing
          Strong PAC&rsquo;s first ads were reported four days before
          UDP&rsquo;s payment, not after it. Unite to Win registered in 2020 and is not new this
          cycle. Our list of seven-figure UDP donors had left out nine names.
          The month-end receipts from Chain Bridge Bank are interest, not
          contributions. We also removed a line saying corporate lobbyists run
          the Center Forward network. Our records support that for one
          officer.
        </p>
        <p>
          Earlier corrections: we removed an unsourced $25 million
          &ldquo;Adelson&rdquo; entry that did not exist in FEC data,
          reattributed a $300,000 Center Forward Committee receipt from a
          same-surname individual to ConocoPhillips per the FEC record, and
          merged ten duplicate donor profiles. On October 23, 2026 we
          corrected the American Independent Foundation&rsquo;s 2024
          contributions figure to $58.7 million, re-labelled UDP&rsquo;s
          roughly $20 million as spending in the race rather than against one
          candidate, narrowed the donor table&rsquo;s heading and listed the
          seven-figure donors it omits, and noted that the Fairshake figure is
          an FEC aggregate. See{" "}
          <Link href="/methodology" className="text-[#2563EB] underline">
            our methodology
          </Link>{" "}
          for how to report an error.
        </p>
      </div>
    </div>
  );
}
