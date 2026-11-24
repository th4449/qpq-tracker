// src/lib/outcome-labels.ts
// Display labels for the raw tokens stored on policy_outcomes, votes and
// entity metadata. No imports, so client components can use it too.

export const STATUS_LABELS: Record<string, string> = {
  enacted: "Enacted",
  passed: "Passed one chamber",
  vetoed: "Vetoed",
  failed: "Failed",
  dismissed: "Dismissed",
  pending: "Pending",
  proposed: "Proposed",
  introduced: "Introduced",
  challenged: "Under appeal",
  withdrawn: "Withdrawn",
  finalized: "Finalized",
  repealed: "Repealed",
  settled: "Settled",
  decided: "Decided",
};

export const TYPE_LABELS: Record<string, string> = {
  legislation: "Bill",
  regulation: "Regulator's order",
  enforcement: "Enforcement action",
  executive_order: "Executive order",
  executive_action: "Executive action",
  appointment: "Appointment",
  court_ruling: "Court ruling",
  election: "Election",
};

/** A court ruling or an election stored with the legislative token "enacted" is decided, not enacted. */
export function statusLabel(status: string | null | undefined, type?: string | null): string {
  if (!status) return "";
  if (status === "enacted" && (type === "court_ruling" || type === "election")) return "Decided";
  return STATUS_LABELS[status] ?? status.replace(/_/g, " ");
}

export const POSITION_LABELS: Record<string, string> = {
  yea: "Yea",
  nay: "Nay",
  yes: "Yea",
  no: "Nay",
  aye: "Yea",
  not_voting: "Not voting",
  present: "Present",
  abstain: "Abstained",
};

export function positionLabel(position: string | null | undefined): string {
  if (!position) return "";
  return POSITION_LABELS[position.toLowerCase()] ?? position.replace(/_/g, " ");
}

export function isYea(position: string | null | undefined): boolean {
  return /^(yea|yes|aye)$/i.test(position ?? "");
}

export function isNay(position: string | null | undefined): boolean {
  return /^(nay|no)$/i.test(position ?? "");
}

export const PARTY_LABELS: Record<string, string> = {
  REP: "Republican", R: "Republican", DEM: "Democratic", D: "Democratic", IND: "Independent", I: "Independent",
  LIB: "Libertarian", L: "Libertarian", GRE: "Green", G: "Green", DFL: "Democratic-Farmer-Labor", NPA: "No party affiliation",
  UNK: "Party not recorded", NON: "Nonpartisan", NOP: "No party", OTH: "Other party", CON: "Constitution",
};

export function partyLabel(party: string | null | undefined): string {
  if (!party) return "";
  return PARTY_LABELS[party.toUpperCase()] ?? party;
}


export const INITIAL_DEVICE_CLASSIFICATION = "initial_de_novo_device_classification";

export function ruleActionLabel(metadata: Record<string, unknown>, title?: string): string {
  if (metadata.rule_subtype === INITIAL_DEVICE_CLASSIFICATION) return "Initial device classification";
  const action = metadata.rule_action;
  if (action === "amended") {
    const raw = typeof metadata.fr_action_raw === "string" ? metadata.fr_action_raw : "";
    if (/(?:^|[\s;,:(])(?:technical amendments?|technical corrections?|corrections?)(?:[\s;,.:)]|$)/i.test(raw)
      || /;\s*(?:technical amendments?|technical corrections?|corrections?)[\s.]*$/i.test(title ?? "")) {
      return "Technical amendment";
    }
    if (metadata.rule_effect === "rollback"
      && !/^\s*(?:proposed|notice of proposed|supplemental notice of proposed|advance notice of proposed)(?:[\s.;,]|$)/i.test(raw)) {
      return "Amendment reducing an existing rule";
    }
    return "Amendment (effect not assessed)";
  }
  return typeof action === "string" ? action.replace(/_/g, " ") : "";
}
