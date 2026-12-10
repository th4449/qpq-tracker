// src/lib/utils/money-labels.ts
//
// Centralised money labeling per the credibility invariants in docs/ENGINEERING.md.
// Every dollar figure rendered to the user must either reconcile to the
// official source within 10% or carry a disclosure of what it measures.
//
// The labels here are the canonical phrasings used across entity profile,
// leaderboard, homepage tiles, and sector pages. Keep them in this one
// file so future edits stay consistent.

export type MoneyMetric =
  | "tracked_direct_giving"
  | "tracked_receipts"
  | "fec_cycle_receipts"
  | "fec_cycle_disbursements"
  | "independent_expenditures"
  | "independent_expenditures_supporting"
  | "independent_expenditures_opposing"
  | "lobbying_client_spend"
  | "joint_fundraising_total"
  | "tracked_pac_giving"
  | "tracked_donations_to_candidate"
  | "dark_money_form5_ies"
  | "dark_money_form9_ecs"
  | "dark_money_combined"
  | "schedule_i_grants_given"
  | "schedule_i_grants_received";

// Short labels (10-22 chars) suitable for stat tile captions.
export const METRIC_LABELS: Record<MoneyMetric, string> = {
  tracked_direct_giving: "Tracked direct giving",
  tracked_receipts: "Tracked receipts",
  fec_cycle_receipts: "FEC cycle receipts",
  fec_cycle_disbursements: "FEC cycle disbursements",
  independent_expenditures: "Independent expenditures",
  independent_expenditures_supporting: "IE supporting this entity",
  independent_expenditures_opposing: "IE opposing this entity",
  lobbying_client_spend: "LDA reported lobbying spend",
  joint_fundraising_total: "Joint fundraising total",
  tracked_pac_giving: "Tracked PAC giving",
  tracked_donations_to_candidate: "Tracked donations to candidate",
  dark_money_form5_ies: "Dark money IEs (Form 5)",
  dark_money_form9_ecs: "Electioneering communications (Form 9)",
  dark_money_combined: "Dark money spending (Forms 5 + 9)",
  schedule_i_grants_given: "IRS 990 Schedule I grants given",
  schedule_i_grants_received: "IRS 990 Schedule I grants received",
};

// Longer disclosure text for tooltips and aria-label attributes.
export const METRIC_DESCRIPTIONS: Record<MoneyMetric, string> = {
  tracked_direct_giving:
    "Sum of donations FROM this entity to recipients we track. Excludes contributions to committees we have not ingested. May undercount the FEC cycle total.",
  tracked_receipts:
    "Sum of donations TO this entity from donors we track. May undercount the FEC cycle total if Schedule A inflow ingest has not run for this committee.",
  fec_cycle_receipts:
    "Total receipts reported on the FEC committee profile for the named cycle. Includes all itemized and unitemized contributions.",
  fec_cycle_disbursements:
    "Total disbursements reported on the FEC committee profile for the named cycle.",
  independent_expenditures:
    "Independent expenditures reported on FEC Schedule E by super PACs and other outside-spending committees. Excludes direct candidate contributions.",
  independent_expenditures_supporting:
    "Independent expenditures spent FOR this entity by super PACs. Money funded ads, mailers, and other outside spending supporting this candidate. The dollars did not flow into the candidate's committee — they paid third-party vendors directly.",
  independent_expenditures_opposing:
    "Independent expenditures spent AGAINST this entity by super PACs. This money funded attack ads and other spending opposing this candidate. The dollars never flowed to the candidate; they funded efforts to defeat them.",
  lobbying_client_spend:
    "Total amount this client spent on lobbying, as reported in Senate LDA quarterly filings. A client that files its own report includes what it paid outside firms in that report. So the total counts the client's own report for a quarter when it filed one, and the outside firms' reports otherwise. An LDA amount covers every issue on the filing; it is never spend on any single issue, bill or rule.",
  joint_fundraising_total:
    "Total raised by joint fundraising committee. Money is split among constituent committees per the JFC agreement.",
  tracked_pac_giving:
    "Sum of donations FROM this PAC to candidates we track. Includes both direct contributions and independent expenditures.",
  tracked_donations_to_candidate:
    "Sum of donations to this candidate from PACs and individual contributors we have ingested. May undercount the candidate's full FEC receipts.",
  dark_money_form5_ies:
    "Independent expenditures filed on FEC Form 5 by organizations that do not disclose their donors (typically 501(c)(4) social welfare organizations and 501(c)(6) trade associations). These filings report spending on ads, mailers, and other election communications but do not reveal who funded the spending. QPQ total may exceed benchmarks like the Brennan Center's because QPQ includes all Form 5 filers, while some benchmarks count only a subset of non-disclosing nonprofits.",
  dark_money_form9_ecs:
    "Electioneering communications filed on FEC Form 9 — broadcast, cable, or satellite ads that mention a federal candidate within 30 days of a primary or 60 days of a general election. Filed by entities that are not registered political committees. Does not include digital ads.",
  dark_money_combined:
    "Combined total of Form 5 independent expenditures and Form 9 electioneering communications from organizations that do not disclose their donors. This is the broadest measure of non-disclosed election spending in QPQ. It may exceed other estimates because QPQ includes all filers, not just a curated subset.",
  schedule_i_grants_given:
    "Total grants from this organization to other nonprofits, as reported on IRS Form 990 Schedule I (Grants and Other Assistance to Organizations). Includes cash and non-cash assistance above the reporting threshold. Source is the IRS 990 XML e-file via ProPublica Nonprofit Explorer.",
  schedule_i_grants_received:
    "Total grants received by this organization from other nonprofits via IRS Form 990 Schedule I. These inter-nonprofit transfers are a key pathway for tracing dark money flows — a 501(c)(4) may receive a grant from a 501(c)(3) and then spend that money on election ads.",
};

// Format a USD amount. Uses Intl.NumberFormat directly so we don't have
// duplicate copies of formatCurrency() across components.
export function formatUsd(value: number, opts: { compact?: boolean } = {}): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
    notation: opts.compact ? "compact" : "standard",
  }).format(value);
}

// Build the FEC committee profile URL for a given committee ID.
// Used to render "View official FEC totals" links next to QPQ-tracked
// numbers so the reader can independently verify.
export function fecCommitteeUrl(committeeId: string | null | undefined): string | null {
  if (!committeeId || !/^C[0-9]{8}$/.test(committeeId)) return null;
  return `https://www.fec.gov/data/committee/${committeeId}/`;
}

// Build the FEC candidate profile URL for a given candidate ID.
export function fecCandidateUrl(candidateId: string | null | undefined): string | null {
  if (!candidateId || !/^[HSP][0-9A-Z]{8}$/.test(candidateId)) return null;
  return `https://www.fec.gov/data/candidate/${candidateId}/`;
}

// Combined label text for "<amount> <metric>" inline rendering.
// Example: ("$355,000", "tracked_receipts") -> "$355,000 tracked receipts"
export function inlineLabeled(amount: string, metric: MoneyMetric): string {
  return `${amount} ${METRIC_LABELS[metric].toLowerCase()}`;
}
