// src/lib/utils/money-labels.ts
//
// Centralised money labeling per the credibility invariants in CLAUDE.md.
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
  | "tracked_donations_to_candidate";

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
    "Total amount this client paid registered lobbyists, as reported in Senate LDA quarterly filings.",
  joint_fundraising_total:
    "Total raised by joint fundraising committee. Money is split among constituent committees per the JFC agreement.",
  tracked_pac_giving:
    "Sum of donations FROM this PAC to candidates we track. Includes both direct contributions and independent expenditures.",
  tracked_donations_to_candidate:
    "Sum of donations to this candidate from PACs and individual contributors we have ingested. May undercount the candidate's full FEC receipts.",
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
