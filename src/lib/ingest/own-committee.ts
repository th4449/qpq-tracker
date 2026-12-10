// src/lib/ingest/own-committee.ts
// Whether a transfer into a member's campaign committee is money moving
// between the member's own committees. Such a transfer is stored, but tagged
// self_transfer so that qpq_donation_countable leaves it out of every total.
// It is the rule migration 384 applied to the stored rows on 2026-12-07,
// written here so the weekly member loader tags new transfers as it stores
// them.
//
// The rule. A transfer (receipt type 18G, or line 12 of the report) from a
// registered committee is the member's own when the committee stands only
// for the member:
//   * the member's own campaign committee, including one for another office
//     or one redesignated after its race (it keeps its candidate ids), or
//   * a joint fundraising committee whose candidate participants all stand
//     for the member. A participant stands for the candidates on its FEC
//     record; a leadership PAC stands for its sponsor; party committees and
//     other PACs stand for no candidate, so they do not make it shared.
// A candidate id that is not one of the member's counts as the member's when
// the FEC candidate record has the same last name, first name and state (a
// House member's id and the same person's Senate id).
// When a joint fundraising committee includes a leadership PAC whose FEC
// record names no sponsor, or a participant the FEC does not describe, the
// answer is "pending" and the transfer is left counted.

/* eslint-disable @typescript-eslint/no-explicit-any */

export type CommitteeFacts = {
  id: string;
  name: string | null;
  designation: string | null;
  committee_type: string | null;
  candidate_ids: string[];
  sponsor_candidate_ids: string[];
};

export type StandsFor = {
  cands: string[];
  kind:
    | "party"
    | "leadership"
    | "leadership_unknown"
    | "candidate"
    | "candidate_unknown"
    | "former_candidate"
    | "other"
    | "unknown";
};

export type OwnStatus = "own" | "pending" | "shared" | "no_candidate";

export type OwnVerdict = {
  status: OwnStatus;
  kind: "campaign" | "jfc" | "leadership" | "other";
  donorName: string | null;
  cands: string[];
  foreign: string[];
  unknownParticipants: number;
};

/** True for a filed line that is a transfer in from another registered committee. */
export function isCommitteeTransfer(line: any): boolean {
  const contributor = String(line?.contributor_id || "").trim().toUpperCase();
  if (!/^C\d{8}$/.test(contributor)) return false;
  if (String(line?.memo_code || "").trim().toUpperCase() === "X") return false;
  const type = String(line?.receipt_type || "").trim().toUpperCase();
  const lineNo = String(line?.line_number || "").trim().toUpperCase();
  return type === "18G" || lineNo === "12";
}

/** The candidates a committee stands for, from its FEC record. */
export function standsFor(f: CommitteeFacts | null | undefined): StandsFor {
  if (!f) return { cands: [], kind: "unknown" };
  if (f.committee_type && "XYZ".includes(f.committee_type)) return { cands: [], kind: "party" };
  if (f.designation === "D") {
    const sp = f.sponsor_candidate_ids || [];
    return { cands: sp, kind: sp.length ? "leadership" : "leadership_unknown" };
  }
  const ci = f.candidate_ids || [];
  const campaign = f.designation === "P" || f.designation === "A";
  if (ci.length) return { cands: ci, kind: campaign ? "candidate" : "former_candidate" };
  // A campaign committee whose FEC record names no candidate.
  if (campaign) return { cands: [], kind: "candidate_unknown" };
  return { cands: [], kind: "other" };
}

/** Participants that stop a verdict of "own": the FEC does not say whom they stand for. */
function isUnknown(s: StandsFor): boolean {
  return s.kind === "unknown" || s.kind === "leadership_unknown" || s.kind === "candidate_unknown";
}

/**
 * The verdict for one giving committee. `participants` holds the FEC record
 * of each joint fundraising participant (null when the FEC has none);
 * `isMembers` says whether a candidate id stands for the member.
 */
export function ownCommitteeVerdict(
  donor: CommitteeFacts,
  participants: (CommitteeFacts | null)[] | null,
  isMembers: (candidateId: string) => boolean,
): OwnVerdict {
  let cands: string[] = [];
  let unknownParticipants = 0;
  let kind: OwnVerdict["kind"];
  // A joint fundraising committee with no participant on its FEC record.
  let noParticipants = false;
  if (donor.designation === "J") {
    kind = "jfc";
    const list = participants || [];
    noParticipants = list.length === 0;
    for (const p of list) {
      const s = standsFor(p);
      if (isUnknown(s)) unknownParticipants++;
      cands.push(...s.cands);
    }
  } else {
    const s = standsFor(donor);
    if (s.kind === "party") {
      return { status: "no_candidate", kind: "other", donorName: donor.name, cands: [], foreign: [], unknownParticipants: 0 };
    }
    kind = s.kind === "leadership" || s.kind === "leadership_unknown"
      ? "leadership"
      : s.kind === "candidate" || s.kind === "former_candidate" || s.kind === "candidate_unknown"
        ? "campaign"
        : "other";
    cands = s.cands;
    if (isUnknown(s)) unknownParticipants = 1;
  }
  cands = Array.from(new Set(cands));
  const foreign = cands.filter((c) => !isMembers(c));
  let status: OwnStatus;
  if (cands.length > 0 && foreign.length === 0 && unknownParticipants === 0) status = "own";
  else if (foreign.length === 0 && (unknownParticipants > 0 || noParticipants)) status = "pending";
  else if (cands.length === 0) status = "no_candidate";
  else status = "shared";
  return { status, kind, donorName: donor.name, cands, foreign, unknownParticipants };
}

const TITLES = new Set(["MR", "MRS", "MS", "DR", "REP", "SEN", "HON", "JR", "SR", "II", "III", "IV", "GOV", "MISS"]);

/** LAST|FIRST|STATE for an FEC candidate name ("LAST, FIRST MIDDLE") and state, as migration 384 matched them. */
export function personKey(name: string | null | undefined, state: string | null | undefined): string | null {
  if (!name) return null;
  const [last, rest = ""] = String(name).split(",");
  const first = rest.replace(/\./g, " ").trim().split(/\s+/).find((w) => w && !TITLES.has(w.toUpperCase())) || "";
  if (!last.trim() || !first) return null;
  return `${last.trim().toUpperCase()}|${first.toUpperCase()}|${String(state || "").toUpperCase()}`;
}

/** The text stored on a transfer the rule finds to be the member's own. */
export function selfTransferMetadata(v: OwnVerdict, today: string): Record<string, unknown> {
  const what = v.kind === "jfc"
    ? `joint fundraising committee (${v.donorName ?? ""}), whose only candidate is the member`
    : v.kind === "leadership"
      ? `leadership PAC (${v.donorName ?? ""})`
      : `campaign committee (${v.donorName ?? ""})`;
  return {
    self_transfer: true,
    money_type_label: "transfer between the politician's own committees (not new money; never add to totals)",
    retagged_at: today,
    retag_reason: `self-transfer from the member's own ${what} (weekly member loader, the rule of migration 384; FEC committee and participant records)`,
    self_transfer_tag: "weekly_member_loader",
  };
}

type Getter = (path: string) => Promise<any>;

/** Thrown when a run has spent the FEC requests set aside for this check. */
class OutOfRequests extends Error {}

/**
 * Reads and remembers FEC committee and candidate records for one loader
 * run. `get` is the loader's FEC request function bound to its key.
 * `maxRequests` bounds the requests the check may make in one run, so the
 * loader stays inside its time limit; a transfer met after that is left
 * counted and marked for a later check.
 */
export class OwnCommitteeChecker {
  private committees = new Map<string, CommitteeFacts | null>();
  private participants = new Map<string, string[]>();
  private candidateKeys = new Map<string, string | null>();
  requests = 0;

  constructor(private get: Getter, private maxRequests = 60) {}

  private async read(path: string): Promise<any> {
    if (this.requests >= this.maxRequests) throw new OutOfRequests();
    this.requests++;
    return this.get(path);
  }

  async committee(id: string): Promise<CommitteeFacts | null> {
    if (this.committees.has(id)) return this.committees.get(id) ?? null;
    let facts: CommitteeFacts | null = null;
    try {
      const j = await this.read(`/committee/${id}/`);
      const c = j?.results?.[0];
      if (c) {
        facts = {
          id,
          name: c.name ?? null,
          designation: c.designation ?? null,
          committee_type: c.committee_type ?? null,
          candidate_ids: c.candidate_ids || [],
          sponsor_candidate_ids: c.sponsor_candidate_ids || [],
        };
      }
    } catch (e) {
      if (e instanceof OutOfRequests) throw e;
      facts = null;
    }
    this.committees.set(id, facts);
    return facts;
  }

  async jfcParticipants(id: string): Promise<string[] | null> {
    if (this.participants.has(id)) return this.participants.get(id) ?? null;
    try {
      const j = await this.read(`/committee/${id}/history/`);
      const seen = new Set<string>();
      for (const h of j?.results || []) for (const p of h.jfc_committee || []) if (p.joint_committee_id) seen.add(String(p.joint_committee_id));
      const ids = Array.from(seen);
      this.participants.set(id, ids);
      return ids;
    } catch (e) {
      if (e instanceof OutOfRequests) throw e;
      return null;
    }
  }

  async candidateKey(candidateId: string): Promise<string | null> {
    if (this.candidateKeys.has(candidateId)) return this.candidateKeys.get(candidateId) ?? null;
    let key: string | null = null;
    try {
      const j = await this.read(`/candidate/${candidateId}/`);
      const c = j?.results?.[0];
      // A presidential candidate's office state is "US"; the person's own
      // state is the mailing address, as in the FEC candidate file.
      if (c) key = personKey(c.name, c.office === "P" ? c.address_state : c.state);
    } catch (e) {
      if (e instanceof OutOfRequests) throw e;
      key = null;
    }
    this.candidateKeys.set(candidateId, key);
    return key;
  }

  /**
   * The verdict for a transfer from `donorCommitteeId` into
   * `receivingCommitteeId`. The member's candidates are `memberCandidateIds`
   * (from the member's record) and the candidates on the receiving
   * committee's FEC record.
   * Returns null when the giving committee could not be judged: the FEC
   * has no record of it, or the run has spent its requests.
   */
  async verdict(
    donorCommitteeId: string,
    receivingCommitteeId: string,
    memberCandidateIds: string[],
  ): Promise<OwnVerdict | null> {
    try {
      const receiving = await this.committee(receivingCommitteeId);
      const ids = Array.from(new Set([...memberCandidateIds, ...(receiving?.candidate_ids || [])]));
      return await this.judge(donorCommitteeId, ids);
    } catch (e) {
      if (e instanceof OutOfRequests) return null;
      throw e;
    }
  }

  private async judge(donorCommitteeId: string, memberCandidateIds: string[]): Promise<OwnVerdict | null> {
    const donor = await this.committee(donorCommitteeId);
    if (!donor) return null;
    let parts: (CommitteeFacts | null)[] | null = null;
    if (donor.designation === "J") {
      const ids = await this.jfcParticipants(donorCommitteeId);
      if (ids === null) return null;
      parts = [];
      for (const pid of ids) parts.push(await this.committee(pid));
    }
    const mine = new Set(memberCandidateIds);
    const first = ownCommitteeVerdict(donor, parts, (c) => mine.has(c));
    if (first.foreign.length === 0 || first.status === "no_candidate") return first;
    // Ids that are not the member's: the same person under another office?
    const memberKeys = new Set<string>();
    for (const c of memberCandidateIds) {
      const k = await this.candidateKey(c);
      if (k) memberKeys.add(k);
    }
    const samePerson = new Set<string>();
    for (const c of first.foreign) {
      const k = await this.candidateKey(c);
      if (k && memberKeys.has(k)) samePerson.add(c);
    }
    if (samePerson.size === 0) return first;
    return ownCommitteeVerdict(donor, parts, (c) => mine.has(c) || samePerson.has(c));
  }
}

/** The fields stored on a transfer line for the check's answer. */
export function ownCommitteeFields(v: OwnVerdict | null, today: string): Record<string, unknown> {
  if (!v) {
    return {
      own_committee_check: "pending",
      own_committee_checked_at: today,
      own_committee_check_reason: "the FEC record of the giving committee was not read in this run; left counted until it is",
    };
  }
  if (v.status === "own") {
    return { ...selfTransferMetadata(v, today), own_committee_check: "own", own_committee_checked_at: today };
  }
  if (v.status === "pending") {
    return {
      own_committee_check: "pending",
      own_committee_checked_at: today,
      own_committee_check_reason:
        v.unknownParticipants > 0
          ? `${v.unknownParticipants} committee${v.unknownParticipants === 1 ? "" : "s"} whose FEC record does not say which candidate it stands for; left counted`
          : "joint fundraising committee with no participant on its FEC record; left counted",
    };
  }
  return { own_committee_check: v.status, own_committee_checked_at: today };
}

/** The member's FEC candidate ids from the record's external_ids (the id, the list, the keys and aliases). */
export function memberCandidateIds(externalIds: any): string[] {
  const out = new Set<string>();
  const ext = externalIds || {};
  if (typeof ext.fec_candidate_id === "string" && ext.fec_candidate_id) out.add(ext.fec_candidate_id);
  if (Array.isArray(ext.fec_candidate_ids)) {
    for (const c of ext.fec_candidate_ids) if (typeof c === "string" && c) out.add(c);
  }
  const keys = [ext.internal_key, ...(Array.isArray(ext.internal_key_aliases) ? ext.internal_key_aliases : [])];
  for (const k of keys) {
    if (typeof k === "string" && k.startsWith("fec_candidate:")) out.add(k.slice("fec_candidate:".length));
  }
  return Array.from(out);
}
