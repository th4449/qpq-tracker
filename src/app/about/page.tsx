// src/app/about/page.tsx
// About page — explains the project, its mission, data sources, and methodology.

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About",
  description: "About the Quid Pro Quo Tracker, its mission, data sources, and methodology.",
};

export default function AboutPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold mb-4">About the Quid Pro Quo Tracker</h1>
      <p className="text-slate-600 mb-6">
        The Quid Pro Quo Tracker is an open-source investigative database that
        connects political donors, recipients, donations, policy outcomes, and
        enablers into a single searchable, visual interface. It is built and
        maintained by the Dekleptocracy Alliance, a Texas-based 501(c)(4)
        nonprofit operating under the Informed Democracy Project.
      </p>
      <h2 className="text-xl font-medium mb-3 mt-8">Mission</h2>
      <p className="text-slate-600 mb-6">
        Existing platforms track donations or map power relationships, but none
        systematically connect money to specific policy outcomes. The Quid Pro
        Quo Tracker closes that gap by linking campaign contributions, lobbying
        expenditures, and independent spending to the legislative votes,
        regulatory actions, and appointments that follow.
      </p>
      <h2 className="text-xl font-medium mb-3 mt-8">Data Sources</h2>
      <p className="text-slate-600 mb-6">
        All data is sourced from public federal records, including FEC campaign
        finance filings, SEC EDGAR corporate disclosures, Congress.gov
        legislative records, OFAC sanctions lists, and OpenSanctions PEP
        databases. Every data point in the tracker is linked to its source
        citation for verification.
      </p>
      <h2 className="text-xl font-medium mb-3 mt-8">Methodology</h2>
      <p className="text-slate-600 mb-6">
        Automated data pipelines pull records from federal APIs on a weekly
        schedule. An NLP pipeline extracts entities and relationships from
        Dekleptocracy Journal reporting. All machine-extracted data passes
        through a human review queue before entering the production database.
        The tracker does not assert causation between donations and outcomes; it
        presents the documented connections and lets users draw their own
        conclusions.
      </p>
    </div>
  );
}
