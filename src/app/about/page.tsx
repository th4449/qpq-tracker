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
  url: string;
  children: React.ReactNode;
}) {
  return (
    <div className="border border-[#D9DEE4] rounded bg-white p-5 mb-4 shadow-xs">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[15px] text-[#2563EB] hover:text-[#1A3656] transition-colors"
      >
        {name}
      </a>
      <div className="mt-2 text-[13px] text-[#64748B] leading-relaxed">
        {children}
      </div>
    </div>
  );
}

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
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-6">
        Every transactional row in the tracker links to the filing or record
        it came from. Where a relationship was entered from reporting rather
        than a filing, it carries an explicit editorial-inference tag (see
        the{" "}
        <a href="/methodology" className="text-[#2563EB] hover:text-[#1A3656]">methodology</a>
        ). The public data sources below feed the tracker through automated
        ingestion pipelines. Every source listed is one the pipelines
        actually load from.
      </p>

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
          Requires an API key (free). Rate-limited to 1,000 requests per hour.
          Attribution required per FEC terms of service.
        </p>
      </SourceCard>

      {/* Congress.gov */}
      <SourceCard
        name="Congress.gov API"
        url="https://api.congress.gov/"
      >
        <p className="mb-2">
          Legislative data from the Library of Congress. Bill text, status,
          cosponsors, committee actions, amendments, and roll-call votes.
          Provides the policy-outcome side of the money-to-outcome chain:
          which legislators voted for or against specific bills, and when.
        </p>
        <p className="text-[#64748B]">
          Requires an API key (free). Rate limits apply. The roll-call votes
          loaded here begin with the 117th Congress (2021–2022).
        </p>
      </SourceCard>

      {/* Regulations.gov */}
      <SourceCard
        name="Regulations.gov API"
        url="https://open.gsa.gov/api/regulationsgov/"
      >
        <p className="mb-2">
          Federal rulemaking data. Proposed rules, final rules, public
          comments, and supporting documents across all federal agencies. Ties
          lobbying activity to specific rulemakings by matching docket numbers
          to lobbying disclosure filings. That shows which organizations
          commented on or sought to influence particular regulatory actions.
        </p>
        <p className="text-[#64748B]">
          Requires an API key (free from api.data.gov). Rate-limited to 1,000
          requests per hour per key.
        </p>
      </SourceCard>

      {/* SEC EDGAR */}
      <SourceCard
        name="SEC EDGAR"
        url="https://www.sec.gov/edgar/sec-api-documentation"
      >
        <p className="mb-2">
          Corporate disclosure filings from the Securities and Exchange
          Commission. 10-K and 10-Q filings reveal corporate structure and
          financial relationships. 8-K material event reports disclose
          significant corporate actions. Proxy statements (DEF 14A) disclose
          political spending by publicly traded companies, executive
          compensation, and board-level conflicts of interest.
        </p>
        <p className="text-[#64748B]">
          Free, no API key required. Rate-limited by fair-use headers
          (User-Agent identification required, max 10 requests per second).
          JSON endpoints available for structured data access.
        </p>
      </SourceCard>

      {/* USAspending.gov */}
      <SourceCard
        name="USAspending.gov API"
        url="https://api.usaspending.gov/"
      >
        <p className="mb-2">
          Every federal contract, grant, loan, and other financial assistance
          award issued by the U.S. government. Connects companies and
          organizations that receive federal dollars to their lobbying and
          campaign contribution activity. Thus readers can see where political
          spending and government contracts line up.
        </p>
        <p className="text-[#64748B]">
          Free, no API key required. Bulk download available. Data sourced
          from the Federal Procurement Data System (FPDS) and the Federal
          Assistance Award Data System (FAADS).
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

      {/* ProPublica Nonprofit Explorer */}
      <SourceCard
        name="ProPublica Nonprofit Explorer"
        url="https://projects.propublica.org/nonprofits/api"
      >
        <p className="mb-2">
          IRS Form 990 filings for tax-exempt organizations. Revenue,
          expenses, executive compensation, grants made and received, and
          organizational details for nonprofits, foundations, and political
          organizations. Connects dark-money groups and think tanks to their
          funding sources and expenditures.
        </p>
        <p className="text-[#64748B]">
          Free, no API key required. Data derived from IRS e-file records.
          Attribution to ProPublica required.
        </p>
      </SourceCard>

      {/* LobbyView */}
      <SourceCard
        name="LobbyView (MIT Political Science)"
        url="https://www.lobbyview.org/data-download/api/"
      >
        <p className="mb-2">
          Comprehensive lobbying data linking federal lobbying disclosure
          filings to specific bills, agencies, and issues. Connects lobbyists,
          lobbying firms, and their clients to the legislation and regulations
          they sought to influence. Enables systematic tracking of which
          organizations lobbied on which bills and how much they spent.
        </p>
        <p className="text-[#64748B]">
          Academic dataset maintained by MIT. API access available for
          researchers and public-interest projects. Attribution required.
        </p>
      </SourceCard>

      {/* Methodology */}
      <SectionHeading>Methodology</SectionHeading>
      <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">
        Automated data pipelines pull records from federal APIs on a weekly
        schedule. Each pipeline validates incoming data against expected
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
