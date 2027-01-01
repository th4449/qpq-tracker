// The own-committee rule of migration 384, as the weekly member loader
// applies it to new transfer lines (own-committee.ts).

import { describe, expect, it } from "vitest";
import {
  type CommitteeFacts,
  OwnCommitteeChecker,
  isCommitteeTransfer,
  memberCandidateIds,
  ownCommitteeFields,
  ownCommitteeVerdict,
  personKey,
  standsFor,
} from "./own-committee";

const cmte = (id: string, over: Partial<CommitteeFacts>): CommitteeFacts => ({
  id,
  name: id,
  designation: "U",
  committee_type: "N",
  candidate_ids: [],
  sponsor_candidate_ids: [],
  ...over,
});

// Made-up committees and candidates for the rule itself. The real records
// are in the last block.
const MEMBER_CAMPAIGN = cmte("C90000001", { name: "MEMBER FOR CONGRESS", designation: "P", committee_type: "H", candidate_ids: ["H9XX00001"] });
const PARTY = cmte("C90000002", { name: "A STATE PARTY", designation: "U", committee_type: "Y" });
const MEMBER_JFC = cmte("C90000003", { name: "MEMBER VICTORY FUND", designation: "J", committee_type: "N" });
const OTHER_CAMPAIGN = cmte("C90000004", { name: "SOMEONE ELSE FOR CONGRESS", designation: "P", committee_type: "H", candidate_ids: ["H9XX00002"] });
const LP_NO_SPONSOR = cmte("C90000005", { name: "A LEADERSHIP PAC", designation: "D", committee_type: "Q" });
const LP_MEMBER = cmte("C90000006", { name: "MEMBER LEADERSHIP PAC", designation: "D", committee_type: "Q", sponsor_candidate_ids: ["H9XX00001"] });
const CAMPAIGN_NO_CAND = cmte("C90000007", { name: "UNNAMED CAMPAIGN", designation: "P", committee_type: "H" });

const isMember = (c: string) => c === "H9XX00001";

describe("isCommitteeTransfer", () => {
  it("takes receipt type 18G or line 12 from a registered committee", () => {
    expect(isCommitteeTransfer({ receipt_type: "18G", line_number: "12", contributor_id: "C00744946" })).toBe(true);
    expect(isCommitteeTransfer({ receipt_type: null, line_number: "12", contributor_id: "C00744946" })).toBe(true);
    expect(isCommitteeTransfer({ receipt_type: "18G", line_number: null, contributor_id: "c00744946" })).toBe(true);
  });
  it("leaves out gifts, memo lines and lines with no committee id", () => {
    expect(isCommitteeTransfer({ receipt_type: "15", line_number: "11AI", contributor_id: null })).toBe(false);
    expect(isCommitteeTransfer({ receipt_type: "11C", line_number: "11C", contributor_id: "C00010603" })).toBe(false);
    expect(isCommitteeTransfer({ receipt_type: "18G", line_number: "12", contributor_id: null })).toBe(false);
    expect(isCommitteeTransfer({ receipt_type: "18G", line_number: "12", contributor_id: "C00744946", memo_code: "X" })).toBe(false);
  });
});

describe("standsFor", () => {
  it("follows the FEC record", () => {
    expect(standsFor(PARTY)).toEqual({ cands: [], kind: "party" });
    expect(standsFor(LP_MEMBER)).toEqual({ cands: ["H9XX00001"], kind: "leadership" });
    expect(standsFor(LP_NO_SPONSOR).kind).toBe("leadership_unknown");
    expect(standsFor(MEMBER_CAMPAIGN)).toEqual({ cands: ["H9XX00001"], kind: "candidate" });
    expect(standsFor(CAMPAIGN_NO_CAND).kind).toBe("candidate_unknown");
    expect(standsFor(null).kind).toBe("unknown");
  });
  it("keeps the candidate of a campaign committee redesignated after its race", () => {
    expect(standsFor(cmte("C1", { designation: "U", candidate_ids: ["H9XX00001"] }))).toEqual({ cands: ["H9XX00001"], kind: "former_candidate" });
  });
});

describe("ownCommitteeVerdict", () => {
  it("finds a joint committee of the member and a party committee to be the member's own", () => {
    const v = ownCommitteeVerdict(MEMBER_JFC, [MEMBER_CAMPAIGN, PARTY], isMember);
    expect(v.status).toBe("own");
    expect(v.kind).toBe("jfc");
  });
  it("finds a joint committee with another candidate shared", () => {
    const v = ownCommitteeVerdict(MEMBER_JFC, [MEMBER_CAMPAIGN, OTHER_CAMPAIGN, PARTY], isMember);
    expect(v.status).toBe("shared");
    expect(v.foreign).toEqual(["H9XX00002"]);
  });
  it("leaves a joint committee pending when a leadership PAC names no sponsor", () => {
    const v = ownCommitteeVerdict(MEMBER_JFC, [MEMBER_CAMPAIGN, LP_NO_SPONSOR], isMember);
    expect(v.status).toBe("pending");
    expect(v.unknownParticipants).toBe(1);
  });
  it("leaves a joint committee pending when a participant has no FEC record or names no candidate", () => {
    expect(ownCommitteeVerdict(MEMBER_JFC, [MEMBER_CAMPAIGN, null], isMember).status).toBe("pending");
    expect(ownCommitteeVerdict(MEMBER_JFC, [MEMBER_CAMPAIGN, CAMPAIGN_NO_CAND], isMember).status).toBe("pending");
  });
  it("leaves a joint committee with no participants pending", () => {
    expect(ownCommitteeVerdict(MEMBER_JFC, [], isMember).status).toBe("pending");
  });
  it("counts the member's leadership PAC and campaign committees as own", () => {
    expect(ownCommitteeVerdict(LP_MEMBER, null, isMember).status).toBe("own");
    expect(ownCommitteeVerdict(MEMBER_CAMPAIGN, null, isMember).status).toBe("own");
  });
  it("does not count party committees or other candidates' committees as own", () => {
    expect(ownCommitteeVerdict(PARTY, null, isMember).status).toBe("no_candidate");
    expect(ownCommitteeVerdict(OTHER_CAMPAIGN, null, isMember).status).toBe("shared");
    expect(ownCommitteeVerdict(cmte("C2", {}), null, isMember).status).toBe("no_candidate");
  });
});

describe("personKey", () => {
  it("matches a member's House and Senate records", () => {
    expect(personKey("DOE, JANE", "MI")).toBe("DOE|JANE|MI");
    expect(personKey("DOE, JANE B.", "MI")).toBe("DOE|JANE|MI");
    expect(personKey("SMITH, MR. JOHN JR", "TX")).toBe("SMITH|JOHN|TX");
    expect(personKey(null, "TX")).toBeNull();
  });
});

describe("memberCandidateIds", () => {
  it("reads the id and the fec_candidate keys", () => {
    expect(
      memberCandidateIds({ fec_candidate_id: "S9XX00001", internal_key: "bioguide:X000000", internal_key_aliases: ["fec_candidate:H9XX00001", "other:1"] }).sort(),
    ).toEqual(["H9XX00001", "S9XX00001"]);
    expect(memberCandidateIds({ fec_candidate_id: "S9XX00001", fec_candidate_ids: ["H9XX00001", "S9XX00001"] }).sort()).toEqual(["H9XX00001", "S9XX00001"]);
    expect(memberCandidateIds(null)).toEqual([]);
  });
});

describe("ownCommitteeFields", () => {
  it("tags an own transfer so qpq_donation_countable leaves it out", () => {
    const f = ownCommitteeFields(ownCommitteeVerdict(MEMBER_JFC, [MEMBER_CAMPAIGN, PARTY], isMember), "2026-12-08");
    expect(f.self_transfer).toBe(true);
    expect(f.own_committee_check).toBe("own");
    expect(f.self_transfer_tag).toBe("weekly_member_loader");
    expect(String(f.retag_reason)).toContain("MEMBER VICTORY FUND");
  });
  it("leaves every other answer counted", () => {
    expect(ownCommitteeFields(null, "2026-12-08").self_transfer).toBeUndefined();
    expect(ownCommitteeFields(null, "2026-12-08").own_committee_check).toBe("pending");
    const shared = ownCommitteeVerdict(MEMBER_JFC, [MEMBER_CAMPAIGN, OTHER_CAMPAIGN], isMember);
    expect(ownCommitteeFields(shared, "2026-12-08")).toEqual({ own_committee_check: "shared", own_committee_checked_at: "2026-12-08" });
  });
});

describe("OwnCommitteeChecker", () => {
  // FEC responses, by path. The first five are real records as the FEC API
  // returned them on 2026-12-08 (fields the check reads), with the Harris
  // Victory Fund's participant list cut to three. C00703975, Harris for
  // President, has since been renamed and redesignated, and carries the
  // candidate ids P00009423 (Harris) and P80000722 (Biden). The rest are
  // made up.
  const records: Record<string, unknown> = {
    "/committee/C00744946/": { results: [{ name: "HARRIS VICTORY FUND", designation: "J", committee_type: "N", candidate_ids: [], sponsor_candidate_ids: null }] },
    "/committee/C00744946/history/": { results: [{ jfc_committee: [{ joint_committee_id: "C00703975" }, { joint_committee_id: "C00010603" }] }, { jfc_committee: [{ joint_committee_id: "C00031054" }, { joint_committee_id: "C00703975" }] }] },
    "/committee/C00703975/": { results: [{ name: "FIGHT FOR THE PEOPLE PAC", designation: "U", committee_type: "N", candidate_ids: ["P00009423", "P80000722"], sponsor_candidate_ids: null }] },
    "/committee/C00010603/": { results: [{ name: "DNC SERVICES CORP / DEMOCRATIC NATIONAL COMMITTEE", designation: "U", committee_type: "Y", candidate_ids: [], sponsor_candidate_ids: null }] },
    "/committee/C00031054/": { results: [{ name: "MICHIGAN DEMOCRATIC STATE CENTRAL COMMITTEE", designation: "U", committee_type: "Y", candidate_ids: [], sponsor_candidate_ids: null }] },
    "/committee/C90000011/": { results: [{ name: "DOE FOR CONGRESS", designation: "U", committee_type: "H", candidate_ids: ["H9XX00011"] }] },
    "/committee/C90000012/": { results: [{ name: "DOE FOR SENATE", designation: "P", committee_type: "S", candidate_ids: ["S9XX00011"] }] },
    "/candidate/H9XX00011/": { results: [{ name: "DOE, JANE", office: "H", state: "MI" }] },
    "/candidate/S9XX00011/": { results: [{ name: "DOE, JANE B.", office: "S", state: "MI" }] },
  };
  const fakeGet = () => {
    const calls: string[] = [];
    const get = async (path: string) => {
      calls.push(path);
      if (!(path in records)) throw new Error(`FEC 404 for ${path}`);
      return records[path];
    };
    return { calls, get };
  };

  it("finds the Harris Victory Fund's transfers to Harris for President to be the campaign's own", async () => {
    const { calls, get } = fakeGet();
    const chk = new OwnCommitteeChecker(get);
    const v = await chk.verdict("C00744946", "C00703975", []);
    expect(v?.status).toBe("own");
    expect(v?.kind).toBe("jfc");
    // Read once and remembered.
    const again = await chk.verdict("C00744946", "C00703975", []);
    expect(again?.status).toBe("own");
    expect(calls.filter((p) => p === "/committee/C00703975/").length).toBe(1);
  });

  it("matches the same person's House committee to the Senate campaign", async () => {
    const { get } = fakeGet();
    const v = await new OwnCommitteeChecker(get).verdict("C90000011", "C90000012", []);
    expect(v?.status).toBe("own");
  });

  it("answers null for a committee the FEC does not have, and when the run is out of requests", async () => {
    const { get } = fakeGet();
    expect(await new OwnCommitteeChecker(get).verdict("C00000000", "C00703975", [])).toBeNull();
    const tight = new OwnCommitteeChecker(get, 2);
    expect(await tight.verdict("C00744946", "C00703975", [])).toBeNull();
    expect(tight.requests).toBe(2);
  });
});
