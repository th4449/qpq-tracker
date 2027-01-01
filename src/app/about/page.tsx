// src/app/about/page.tsx
// About page — explains the project, its mission, data sources, methodology,
// and best practices for data integrity and attribution.

import type { Metadata } from "next";


export const metadata: Metadata = {
  title: "About",
  description:
    "About the Quid Pro Quo (QPQ) Tracker: mission, data sources, methodology, and attribution. A project of Anti-Corruption Action.",
};

// Reusable section heading — ACA navy, editorial style, no bold, no colons
function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mt-12 mb-4 border-b border-[#D9DEE4] pb-2">
      {children}
    </h2>
  );
}

// Data source card — consistent layout for each API/data source
function SourceCard({
  name,
  url,
  children,
}: {
  name: string;
  url?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border border-[#D9DEE4] rounded bg-white p-5 mb-4 shadow-sm">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[15px] text-[#2563EB] hover:text-[#1A3656] transition-colors"
        >
          {name}
        </a>
      ) : (
        <p className="text-[15px] text-[#10132A]">{name}</p>
      )}
      <div className="mt-2 text-[13px] text-[#64748B] leading-relaxed">
        {children}
      </div>
    </div>
  );
}

// Subheading for a group of sources
function SourceGroup({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-[15px] font-medium text-[#10132A] mt-8 mb-3">
      {children}
    </h3>
  );
}

// State campaign-finance systems with rows in the donations table. Virginia
// comes through VPAP, which republishes the state's filings.
const STATE_SOURCES: { state: string; url: string }[] = [
  { state: "Arizona", url: "https://seethemoney.az.gov/" },
  { state: "California", url: "https://cal-access.sos.ca.gov/" },
  { state: "Georgia", url: "https://ethics.ga.gov/" },
  { state: "Illinois", url: "https://www.elections.il.gov/" },
  { state: "Indiana", url: "https://campaignfinance.in.gov/" },
  { state: "Louisiana", url: "https://ethics.la.gov/" },
  { state: "Michigan", url: "https://mi-boe.entellitrak.com/" },
  { state: "Minnesota", url: "https://cfb.mn.gov/" },
  { state: "North Carolina", url: "https://cf.ncsbe.gov/" },
  { state: "Ohio", url: "https://www.ohiosos.gov/" },
  { state: "Oregon", url: "https://secure.sos.state.or.us/orestar/" },
  { state: "Pennsylvania", url: "https://www.campaignfinanceonline.pa.gov/" },
  { state: "Tennessee", url: "https://apps.tn.gov/tncamp/" },
  { state: "Texas", url: "https://www.ethics.texas.gov/" },
  { state: "Virginia (via VPAP)", url: "https://www.vpap.org/" },
  { state: "West Virginia", url: "https://cfrs.wvsos.gov/" },
  { state: "Wisconsin", url: "https://campaignfinance.wi.gov/" },
];

export default function AboutPage() {
  return (
    <div className="max-w-3xl">
      {/* Header */}
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
        About the Quid Pro Quo (QPQ) Tracker
      </h1>
      <div className="border-l-2 border-[#1A3656] bg-white pl-4 py-3 pr-4 mb-8">
        <p className="text-[14px] text-[#10132A] leading-relaxed">
          The QPQ Tracker is a project of{" "}
          <a
            href="https://www.anticorruptionaction.org/about"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#2563EB] hover:text-[#1A3656]"
          >
            Anti-Corruption Action
          </a>
          , a 501(c)(3) nonprofit. It builds and maintains the tracker.
        </p>
        <a
          href="https://www.anticorruptionaction.org/about"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block mt-2 text-[13px] text-[#2563EB] hover:text-[#1A3656]"
        >
          About Anti-Corruption Action &rarr;
        </a>
      </div>

      {/* Mission */}
      <SectionHeading>Mission</SectionHeading>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">
        The QPQ Tracker is an open-source investigative database. It connects
        political donors, recipients, donations, policy outcomes, and enablers
        in a single searchable, visual interface. Existing platforms track
        donations or map power relationships. But none systematically connect
        money to specific policy outcomes. The QPQ Tracker exists to let
        citizens examine the money and the outcomes together. It links
        campaign contributions, lobbying expenditures, and independent
        spending to the legislative votes, regulatory actions, and
        appointments that follow.
      </p>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">
        The tracker&rsquo;s subject is the system. Much of the money that
        corrodes American politics moves lawfully, in public filings. The
        tracker does not assert that any donation caused any outcome. It
        shows documented connections drawn entirely from public records.
        Readers draw their own conclusions.
      </p>

      {/* Data Sources */}
      <SectionHeading>Data Sources</SectionHeading>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">
        Transactional rows in the tracker link to the filing or record they
        came from. Where a relationship was entered from reporting rather than a
        filing, it carries an explicit editorial-inference tag (see the{" "}
        <a href="/methodology" className="text-[#2563EB] hover:text-[#1A3656]">methodology</a>
        ).
      </p>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-6">
        The public sources below feed the tracker. Each entry says what is
        loaded here. That is often less than the source itself holds. Some
        sources load every week. Others load in batches.
      </p>

      <SourceGroup>Campaign money</SourceGroup>

      {/* FEC */}
      <SourceCard
        name="Federal Election Commission (FEC) API"
        url="https://api.open.fec.gov/developers/"
      >
        <p className="mb-2">
          Campaign finance data for all federal elections. Individual
          contributions, PAC receipts and disbursements, independent
          expenditures, party committee transfers, and electioneering
          communications. The primary source for connecting donors to
          recipients.
        </p>
        <p className="text-[#64748B]">
          Loaded records begin with the 2016 election cycle. Most are from the
          2024 cycle. Attribution required per FEC terms of service.
        </p>
      </SourceCard>

      {/* State campaign finance */}
      <SourceCard name="State campaign-finance systems">
        <p className="mb-2">
          Itemized contributions from {STATE_SOURCES.length} states:{" "}
          {STATE_SOURCES.map((s, i) => (
            <span key={s.state}>
              {i > 0 && (i === STATE_SOURCES.length - 1 ? " and " : ", ")}
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#2563EB] hover:text-[#1A3656]"
              >
                {s.state}
              </a>
            </span>
          ))}
          .
        </p>
        <p className="text-[#64748B]">
          Loaded for the data center study. They cover giving by data center,
          utility and technology companies, and large gifts to governors,
          regulators and key legislators. They are not complete state files.
          Records begin in 2023. Louisiana&rsquo;s begin in 2015.
        </p>
      </SourceCard>

      {/* IRS */}
      <SourceCard
        name="Internal Revenue Service"
        url="https://www.irs.gov/charities-non-profits/form-990-series-downloads"
      >
        <p className="mb-2">
          Form 990 e-files. Schedule I of the form lists the grants a nonprofit
          makes to other organizations. Those grants show how money moves
          between nonprofits. Form 8872 reports cover political organizations
          that file with the IRS instead of the FEC.
        </p>
        <p className="text-[#64748B]">
          Grants come from filings for tax years 2019 through 2024. Form 8872
          reports are loaded for a few organizations in the data center study.
        </p>
      </SourceCard>

      {/* ProPublica Nonprofit Explorer */}
      <SourceCard
        name="ProPublica Nonprofit Explorer"
        url="https://projects.propublica.org/nonprofits/api"
      >
        <p className="mb-2">
          Summaries of IRS Form 990 filings. Revenue, expenses, assets and tax
          status for the nonprofits, think tanks and dark-money groups in the
          tracker. Grants on this site link to the nonprofit&rsquo;s ProPublica
          page.
        </p>
        <p className="text-[#64748B]">
          Data derived from IRS records. Attribution to ProPublica required.
        </p>
      </SourceCard>

      <SourceGroup>Lobbying and foreign agents</SourceGroup>

      {/* LDA */}
      <SourceCard
        name="Lobbying Disclosure Act filings"
        url="https://lda.gov/"
      >
        <p className="mb-2">
          The reports lobbyists file with Congress. Who paid, who lobbied, how
          much was spent and on which issues. The primary source for lobbying
          totals on this site. The same filings name the government jobs that
          lobbyists used to hold.
        </p>
        <p className="text-[#64748B]">
          Records begin in 2023. Spending is loaded for the clients and issues
          the tracker follows. The revolving-door records are drawn from all
          filings.
        </p>
      </SourceCard>

      {/* LobbyView */}
      <SourceCard
        name="LobbyView (MIT Political Science)"
        url="https://www.lobbyview.org/data-download/api/"
      >
        <p className="mb-2">
          Academic dataset that links lobbying reports to the bills they name.
          The tracker uses it to count how many reports mention a bill.
        </p>
        <p className="text-[#64748B]">
          Covers reports from 1999 through 2024. Attribution required.
        </p>
      </SourceCard>

      {/* FARA */}
      <SourceCard
        name="FARA Foreign Agent Registrations"
        url="https://www.justice.gov/nsd-fara"
      >
        <p className="mb-2">
          Registrations filed under the Foreign Agents Registration Act with
          the Department of Justice. Identifies U.S. lobbying firms and
          individuals acting on behalf of foreign governments, political
          parties, and foreign principals. The Justice Department&rsquo;s file
          includes registration and termination dates and the countries
          represented. The QPQ Tracker stores each registration and its date
          but not yet its termination date. Thus FARA counts on this site
          include registrations that have ended.
        </p>
        <p className="text-[#64748B]">
          Bulk CSV download from the FARA e-File system. No API key required.
          Updated periodically by the DOJ FARA Unit.
        </p>
      </SourceCard>

      <SourceGroup>Votes, bills and rules</SourceGroup>

      {/* Congress.gov */}
      <SourceCard
        name="Congress.gov API"
        url="https://api.congress.gov/"
      >
        <p className="mb-2">
          Legislative data from the Library of Congress. Bills and their
          status, Members of Congress, the seats they hold and the committees
          they sit on.
        </p>
        <p className="text-[#64748B]">
          Bills are loaded for the issues the tracker follows, not for every
          bill introduced.
        </p>
      </SourceCard>

      {/* Roll-call votes */}
      <SourceCard
        name="House Clerk and Senate roll-call votes"
        url="https://clerk.house.gov/Votes"
      >
        <p className="mb-2">
          How each Member of Congress voted, taken from the{" "}
          <a
            href="https://www.senate.gov/legislative/votes_new.htm"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#2563EB] hover:text-[#1A3656]"
          >
            Senate
          </a>{" "}
          and House records. Shows which legislators voted for or against a
          bill, and when.
        </p>
        <p className="text-[#64748B]">
          Votes are loaded for the bills the tracker follows. They begin in
          July 2022.
        </p>
      </SourceCard>

      {/* Virginia LIS */}
      <SourceCard
        name="Virginia General Assembly"
        url="https://lis.virginia.gov/"
      >
        <p className="mb-2">
          Bills and floor votes from Virginia&rsquo;s Legislative Information
          System. Virginia is the only state whose floor votes are loaded in
          bulk. Thus most of the votes on this site are Virginia votes.
        </p>
        <p className="text-[#64748B]">
          Records begin with the 2024 session. A few data center votes are
          loaded from other state legislatures.
        </p>
      </SourceCard>

      {/* Federal Register */}
      <SourceCard
        name="Federal Register"
        url="https://www.federalregister.gov/"
      >
        <p className="mb-2">
          The daily journal of the U.S. government. Proposed rules, final
          rules, executive orders and other presidential documents, with the
          agency that issued each one. The source for most policy outcomes on
          this site.
        </p>
        <p className="text-[#64748B]">
          Records begin in 2022. They load in batches. The newest documents may
          not appear yet.
        </p>
      </SourceCard>

      {/* Regulations.gov */}
      <SourceCard
        name="Regulations.gov API"
        url="https://open.gsa.gov/api/regulationsgov/"
      >
        <p className="mb-2">
          Federal dockets. Proposed rules, final rules and the public comments
          filed on them. Shows which organizations commented on a rule.
        </p>
        <p className="text-[#64748B]">
          New rules load weekly. Comments are loaded for a small set of
          rulemakings.
        </p>
      </SourceCard>

      <SourceGroup>Contracts, trades and officials</SourceGroup>

      {/* USAspending.gov */}
      <SourceCard
        name="USAspending.gov API"
        url="https://api.usaspending.gov/"
      >
        <p className="mb-2">
          Federal contracts and grants, with the agency, date and amount of
          each action. Connects companies that receive federal dollars to their
          lobbying and campaign contributions. Readers can see where political
          spending and government contracts line up.
        </p>
        <p className="text-[#64748B]">
          Loaded for the contractors the tracker follows, not for every
          recipient of federal money.
        </p>
      </SourceCard>

      {/* Congressional stock trades */}
      <SourceCard
        name="Congressional stock trades"
        url="https://efdsearch.senate.gov/search/home/"
      >
        <p className="mb-2">
          Trades that Members of Congress disclose under the STOCK Act. Senate
          reports come from the Senate&rsquo;s financial disclosure system.
          Later trades come via{" "}
          <a
            href="https://www.capitoltrades.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#2563EB] hover:text-[#1A3656]"
          >
            Capitol Trades
          </a>
          .
        </p>
        <p className="text-[#64748B]">
          Senate reports run from 2012 through 2020. A much smaller set of House
          and Senate trades begins in 2023. The gap between them is not loaded.
        </p>
      </SourceCard>

      {/* SEC Form 4 */}
      <SourceCard
        name="SEC Form 4 insider trades"
        url="https://www.sec.gov/edgar/search/"
      >
        <p className="mb-2">
          Trades that company officers, directors and large shareholders must
          report to the Securities and Exchange Commission. Each trade links to
          its filing on EDGAR.
        </p>
        <p className="text-[#64748B]">
          Loaded for selected defense contractors and private-prison companies,
          through Financial Modeling Prep. A few relationships also cite other
          company filings on EDGAR.
        </p>
      </SourceCard>

      {/* OPM PLUM */}
      <SourceCard
        name="OPM political appointees (PLUM)"
        url="https://www.opm.gov/about-us/open-government/plum-reporting/"
      >
        <p className="mb-2">
          The government&rsquo;s own list of political appointees, from the
          Office of Personnel Management. Connects officials to the agencies
          they help run.
        </p>
        <p className="text-[#64748B]">
          Covers Senate-confirmed, presidential and noncareer senior executive
          appointments.
        </p>
      </SourceCard>

      <SourceGroup>Company records, screening and news</SourceGroup>

      {/* OpenCorporates */}
      <SourceCard
        name="OpenCorporates API"
        url="https://api.opencorporates.com/documentation/API-Reference"
      >
        <p className="mb-2">
          Corporate registration data from company registries worldwide.
          Jurisdiction of incorporation, company status, incorporation and
          dissolution dates, registered agent information, previous company
          names, and (where available) officer and director listings. Used to
          enrich organization entities with corporate structure details.
        </p>
        <p className="text-[#64748B]">
          Requires an API token. Open_data plan allows 10,000 calls per day
          and 50,000 per month. Officer data may require a higher-tier plan.
          Attribution required per OpenCorporates terms.
        </p>
      </SourceCard>

      {/* OpenSanctions */}
      <SourceCard
        name="OpenSanctions API"
        url="https://www.opensanctions.org/docs/api/"
      >
        <p className="mb-2">
          International sanctions lists, politically exposed persons (PEP)
          databases, and enforcement actions consolidated from hundreds of
          government sources worldwide. Screens entities in the tracker against
          OFAC, EU, UN, and other sanctions regimes. Flags individuals who
          hold or have held prominent public functions.
        </p>
        <p className="text-[#64748B]">
          Requires an API key. Trial and paid plans available. Data is
          CC-BY-SA licensed with attribution required.
        </p>
      </SourceCard>

      {/* GDELT */}
      <SourceCard
        name="GDELT Project"
        url="https://www.gdeltproject.org/"
      >
        <p className="mb-2">
          News headlines about people and organizations in the tracker. They
          appear on entity pages as context.
        </p>
        <p className="text-[#64748B]">
          Articles begin in May 2026. Tone scores are automated and
          approximate. No money figure on this site comes from GDELT.
        </p>
      </SourceCard>

      {/* Methodology */}
      <SectionHeading>Methodology</SectionHeading>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">
        Automated pipelines pull records from the main federal APIs on a weekly
        schedule. State records, Federal Register documents and stock trades
        load in batches. Each pipeline validates incoming data against expected
        schemas, applies entity resolution to match records across sources,
        and stores raw filings alongside normalized entities and
        relationships.
      </p>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">
        Relationships that come from investigative reporting rather than a
        filing are entered by hand and tagged as editorial inferences, with the
        article cited. There is no automated text-extraction pipeline. One is
        planned. Anything it produces will pass through a review queue before
        it enters the production database.
      </p>

      {/* Best Practices */}
      <SectionHeading>Data Integrity Practices</SectionHeading>

      <div className="space-y-4 text-[14px] text-[#10132A] leading-relaxed mb-4">
        <div>
          <p className="font-medium text-[#10132A] mb-1">
            Entity resolution and canonicalization
          </p>
          <p>
            Federal records contain messy donor names, inconsistent
            organization names, and duplicated entries. The tracker uses
            deterministic matching (FEC committee IDs, EINs, registration
            numbers) as the primary key, with fuzzy name matching as a
            secondary signal. Each entity maintains a canonical name alongside
            all known aliases and variant spellings.
          </p>
        </div>

        <div>
          <p className="font-medium text-[#10132A] mb-1">
            Source attribution
          </p>
          <p>
            Transactional rows (donations, lobbying filings, contracts, votes)
            link to the filing or record they were drawn from. Relationships
            without such a link carry an explicit editorial-inference tag and
            cite the reporting they rest on. When data is enriched from
            multiple sources, each enrichment carries its own citation. A small
            share of older seed rows still lack a URL. They are being
            re-sourced or retired, and are flagged where shown.
          </p>
        </div>

        <div>
          <p className="font-medium text-[#10132A] mb-1">
            Rate limiting and backoff
          </p>
          <p>
            Ingestion pipelines implement exponential backoff and retry logic
            for rate-limited APIs. The FEC API allows 1,000 requests per hour.
            Regulations.gov allows 1,000 per hour per key. SEC EDGAR requires
            a declared User-Agent and limits to 10 requests per second.
            Pipelines track daily API usage budgets and pause automatically
            when approaching limits.
          </p>
        </div>

        <div>
          <p className="font-medium text-[#10132A] mb-1">
            API key management
          </p>
          <p>
            All API keys are stored as environment variables, never in source
            code. In production, keys are managed through Vercel environment
            variables with restricted access. Service role keys that grant
            write access to the database are never exposed to the browser.
          </p>
        </div>

        <div>
          <p className="font-medium text-[#10132A] mb-1">
            Attribution and terms of service
          </p>
          <p>
            Each data source has its own attribution requirements. FEC data
            must be attributed to the Federal Election Commission.
            OpenSanctions data is CC-BY-SA licensed. OpenCorporates requires
            attribution to OpenCorporates. ProPublica Nonprofit Explorer data
            must credit ProPublica. The tracker complies with each source&apos;s
            terms of service, including rate limits, fair-use policies, and
            redistribution terms.
          </p>
        </div>
      </div>

      {/* Open Source */}
      <SectionHeading>Open Source</SectionHeading>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">
        The QPQ Tracker is built on public records and open-source
        tools. The codebase, ingestion pipelines, and database schema are
        maintained by Anti-Corruption Action. Researchers and journalists who
        want to review or replicate the pipelines can request access through
        the contact address below.
      </p>

      {/* Contact */}
      <SectionHeading>Contact</SectionHeading>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-8">
        For questions, corrections, or partnership inquiries, contact
        Anti-Corruption Action at{" "}
        <a
          href="mailto:info@anticorruptionaction.org"
          className="text-[#2563EB] hover:text-[#1A3656]"
        >
          info@anticorruptionaction.org
        </a>
        .
      </p>
      <p className="text-[11px] text-[#94A3B8] mb-12">
        Anti-Corruption Action (formerly The Dekleptocracy Project), a
        501(c)(3) nonprofit, EIN 85-3315551.
      </p>
    </div>
  );
}
