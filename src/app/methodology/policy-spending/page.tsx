// src/app/methodology/policy-spending/page.tsx
// Public methodology page for the finance -> policy mapping feature. Explains,
// in plain factual language, what a policy event is, how positions and spending
// are derived, how spending is scoped to an event window, what the numbers do
// and do not mean, and the limits of the method. Linked from the /policy pages.

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Methodology: Policy Events and Spending",
  description:
    "How the QPQ Tracker maps financial-sector political spending to specific rulemakings, votes, and enforcement actions: the data used, how spending is scoped to an event window, and the limits of the method.",
};

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mt-12 mb-4 border-b border-[#D9DEE4] pb-2">
      {children}
    </h2>
  );
}

function Para({ children }: { children: React.ReactNode }) {
  return <p className="text-[14px] text-[#10132A] leading-relaxed mb-4">{children}</p>;
}

export default function PolicySpendingMethodologyPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-[22px] font-semibold text-[#10132A] mb-2">
        How We Map Spending to Policy Events
      </h1>
      <p className="text-[13px] text-[#64748B] mb-8">
        Methodology for the figures shown on{" "}
        <Link href="/policy" className="text-[#2563EB] hover:text-[#1A3656]">
          policy event
        </Link>{" "}
        pages
      </p>

      <SectionHeading>What a Policy Event Is</SectionHeading>
      <Para>
        A policy event is a single, docket-anchored action by a US financial
        regulator or by Congress, such as a capital-requirements vote, an
        enforcement decision, or a rulemaking. Each event records an official title, the
        issuing regulator, the relevant dates, a docket or bill identifier, and a
        link to the primary record on the Federal Register, regulations.gov, or
        the regulator&apos;s own site. Where the event corresponds to a rule
        already catalogued in our database, it links to that record so the
        positions and issuing-agency relationships already attached to the rule
        appear on the event.
      </Para>

      <SectionHeading>Positions</SectionHeading>
      <Para>
        Positions show which entities engaged with an event and how. They come
        from two sources. The first is our existing relationships graph: public
        statements, testimony, and advocacy already recorded against a rule, each
        carrying its own citation. The second is lobbying disclosure: where a
        financial-sector entity filed a Senate Lobbying Disclosure Act report that
        names the event&apos;s specific subject, we record that as a position of
        engagement, evidenced by a link to the filing. A lobbying disclosure shows
        that an entity worked to influence a rule; it does not by itself state
        support or opposition, so those positions are marked as engagement rather
        than a direction. Lobbying-derived positions are tagged as an editorial
        topical inference, never presented as a filed statement of position.
      </Para>

      <SectionHeading>How Spending Is Scoped to an Event</SectionHeading>
      <Para>
        The spending figure on an event is the tracked political giving from
        entities in the sectors the event bears on (for example large banks for a
        capital rule, or digital-asset firms for a crypto measure), summed over
        the year leading up to the event date. It is not a total for the
        industry. Sector
        membership uses the same tags applied across the rest of the site. The
        lobbying figure is the reported spend on the relevant Lobbying Disclosure
        Act issue codes (such as banking and financial institutions) over the
        surrounding filing window. Both figures are drawn only from records held
        in this database.
      </Para>

      <SectionHeading>What the Numbers Do and Do Not Mean</SectionHeading>
      <Para>
        Every dollar figure is a tracked, window-scoped, sector-scoped measure, not
        a claim about the total money behind a rule and not a claim that any
        specific dollar was spent to influence that specific outcome. Lobbying
        reports cover multiple issues at once, so a client&apos;s reported spend is
        not attributable to a single event. Where tracked giving can be split into
        independent expenditures supporting or opposing a position, that split is
        shown; the remainder is direct contributions, which carry no stated
        direction. Figures reconcile against FEC and Senate disclosure records as
        the tracked totals they are, and are labelled as such rather than as
        cycle-wide industry totals.
      </Para>

      <SectionHeading>Limits</SectionHeading>
      <Para>
        The one-year window is a transparent heuristic, not a causal finding.
        Sector attribution is coarse, since a firm that gives across many issues is
        counted whenever it carries the relevant sector tag. Position coverage
        depends on what has been disclosed and matched so far, so an absence of
        positions on an event means none have been recorded, not that none exist.
        The feature is a factual join between two public datasets, political
        spending and specific regulatory events, presented so a reader can follow
        every figure to its primary source and judge it independently.
      </Para>
    </div>
  );
}
