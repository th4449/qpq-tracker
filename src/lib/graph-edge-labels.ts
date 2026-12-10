import { egoMoneyLabels } from "./ego-money-labels";

export const EDGE_LABELS: Record<string, string> = {
  ...egoMoneyLabels,
  donated_to: "Donated to",
  gave_money_to: "Gave money to",
  voted_on: "Voted on",
  benefited: "Benefited from",
  enabled: "Enabled",
  opposed: "Opposed",
  // An LDA filing says a client lobbied ON an issue or bill, not which way.
  // The rest of the site says "Lobbied on" (policy-events.ts stanceEdgeLabel).
  lobbied_for: "Lobbied on",
  employed_by: "Employed by",
  worked_for: "Worked for",
  member_of: "Member of",
  appointed: "Appointed",
  oversees: "Oversees",
  funded_by: "Funded by",
  advocated_for: "Advocated for",
  advocated_against: "Advocated against",
  instrument_of: "Instrument of",
  part_of_coalition_with: "Coalition with",
  invested_in: "Invested in",
  owns_stock_in: "Owns stock in",
  contracted_with: "Contracted with",
  is_target_of: "Targeted by",
  issued_rule: "Issued rule",
  proposed_rule: "Proposed rule",
  commented_on: "Commented on",
  shaped_policy: "Shaped policy",
  provided_secured_financing_to: "Provided secured financing to",
  lent_to: "Lent to",
  repaid_debt_through: "Repaid debt through",
  took_regulatory_action: "Took regulatory action",
  subject_of_regulatory_action: "Subject of regulatory action",
  awarded_grant_to: "Awarded grant to",
  met_with: "Met with",
  partnered_with: "Partnered with",
};

// employed_by carries two different facts. Most rows are LDA retainers:
// source = the client, target = the lobbying firm, description "Hired <firm>
// to lobby (<period>)". Those read "Retained", as on the entity profile
// (audit item 17). The other rows (FARA registrations, PLUM appointments)
// are genuine employment and keep "Employed by".
export function isLobbyingRetainer(description: string | null | undefined): boolean {
  return /\bto lobby\b/i.test(description ?? "");
}
