// src/lib/dc-map/money-chains.test.ts
//
// Pins how a gift joins a decision: same county, the official cast a
// recorded position, and the gift falls 730 days before to 365 days after
// the vote. Fixtures follow the Digital Gateway records (Ord. 23-57, ELECT
// reports 321216 and 407358) and a Loudoun copy teste.

import { describe, expect, it } from "vitest";
import { countyOf, buildChains, decisionsFrom, groupChains, isoDate, officialKey, politiciansFrom, rollCall, rollSides, surname, timing, voteForGift } from "./money-chains";
import { seatOf } from "./seats";
import type { ReviewApplication, ReviewCopyTeste, ReviewMoneyLine, ReviewStateDecision, ReviewVoteRecord } from "./data";

const app = (key: string, county: ReviewApplication["county"], number: string): ReviewApplication => ({
  key, county, kind: county === "Loudoun" ? "loudoun_legislative_application" : "pwc_digital_gateway", number, type: null, name: null,
  project_name: null, description: null, approval_date: null, date_note: null, status: null, ordinance_number: null, zoning_district: null,
  proffers: null, site_keys: [], matched_by: [], area_wide_hint: false, conditions: [], record_url: null, record_link: null,
  source_url: "https://example.test", retrieved_at: "2026-11-03", evidence_label: "lead",
});

const ord: ReviewVoteRecord = {
  record_key: "pwc:ord-23-57", county: "Prince William", title: "Compass Datacenters PWC Campus 1 rezoning", application_numbers: ["REZ2022-00036"],
  covers_applications: ["REZ2022-00036"], scope: "site", date: "2023-12-13", date_note: null, document: "Ord. 23-57", document_id: "GDL 2358607", page: 2,
  url: null, moved_by: "Angry", seconded_by: "Bailey",
  tally: { yes: ["Angry", "Bailey", "Franklin", "Wheeler"], no: ["Lawson", "Vega", "Weir"], abstain: ["Boddye"], absent: [], recused: [] },
  outcome: { text: "Void ab initio", url: null }, names: { Wheeler: "Ann Wheeler" }, source_note: "", status: "pending", evidence_label: "lead",
};

const line = (official: string, name: string, date: string, amount: number, over: Partial<ReviewMoneyLine> = {}): ReviewMoneyLine => ({
  record_key: `x:${official}:${date}`, county: "Prince William", payer: "IBEW Local 26", payer_group: "IBEW", contributor_class: "union",
  official_key: `Prince William:${official}`, official_name: name, committee: null, committee_code: null, report_id: "1", amended_by: null,
  schedule: "A", line_id: null, date, amount, form: "cash", description: null, source: "", status: "pending", evidence_label: "lead", ...over,
});

const apps = [app("pwc:rez36", "Prince William", "REZ2022-00036"), app("loudoun:zmap", "Loudoun", "ZMAP-2021-0012")];
const counties = new Map(apps.map((a) => [a.key, a.county]));

describe("names and dates", () => {
  it("reads surnames, keys and dates", () => {
    expect(surname("Chair Randall")).toBe("Randall");
    expect(surname("Mr. Buona")).toBe("Buona");
    expect(surname("William R. Goldsmith, Jr.")).toBe("Goldsmith");
    expect(officialKey("Prince William", "Ann Wheeler")).toBe("Prince William:wheeler");
    expect(isoDate("September 14, 2022")).toBe("2022-09-14");
    expect(isoDate("Mach 13, 2012")).toBeNull();
    expect(timing(-261)).toBe("261 days before the vote");
    expect(timing(169)).toBe("169 days after");
    expect(timing(-118, "veto")).toBe("118 days before the veto");
    expect(timing(-61, "vote", "Feb. 22, 2025")).toBe("61 days before the vote of Feb. 22, 2025");
    expect(timing(12, "vote", "Feb. 22, 2025")).toBe("12 days after the vote of Feb. 22, 2025");
  });
});

describe("decisionsFrom", () => {
  it("reads a signed ordinance and a copy teste into one shape", () => {
    const teste: ReviewCopyTeste = {
      record_key: "copyteste:a", application_key: "loudoun:zmap", application_number: "ZMAP-2021-0012", document: "09-14-2022 BOSPH Copy Teste.pdf",
      record_url: "https://example.test/plan", ocr: false, meeting_date: "September 14, 2022", decisive: 0, checks: [], read_by: "", status: "pending", evidence_label: "lead",
      motions: [{ mover: "Supervisor Kershner", text: "Supervisor Kershner moved that the Board approve ZMAP-2021-0012", seconded_by: "Supervisor Buffington", amended: false,
        vote_line: "Voting on the Motion: ... - Yes; None - No.", tally: { yes: ["Kershner", "Buffington"], no: [], abstain: [], absent: [], recused: [], other: [] } }],
    };
    const ds = decisionsFrom([teste, { ...teste, record_key: "copyteste:dup" }], [ord], apps, counties);
    expect(ds).toHaveLength(2);
    expect(ds[0]).toMatchObject({ county: "Loudoun", date: "2022-09-14", application_keys: ["loudoun:zmap"], source: "copy_teste" });
    expect(ds[1]).toMatchObject({ county: "Prince William", date: "2023-12-13", application_keys: ["pwc:rez36"], document: "Ord. 23-57, GDL 2358607, p. 2" });
    expect(ds[1].positions.get("Prince William:boddye")).toEqual({ name: "Boddye", position: "abstain" });
    expect(rollCall(ds[1])).toBe("Yes: Angry, Bailey, Franklin, Wheeler; No: Lawson, Vega, Weir; Abstained: Boddye");
  });
});

describe("buildChains", () => {
  const decisions = decisionsFrom([], [ord], apps, counties);

  it("joins gifts in the window to the officials who voted, with days from the vote", () => {
    const chains = buildChains([
      line("wheeler", "Ann Wheeler", "2023-03-27", 55000, { form: "in_kind" }),
      line("angry", "Victor Angry", "2024-05-30", 2600, { payer: "IBEW PAC (national)" }),
      line("boddye", "Kenny Boddye", "2022-12-07", 10000),
    ], decisions, new Map());
    expect(chains).toHaveLength(1);
    expect(chains[0].officials.map((o) => [o.name, o.position, o.lines.map((l) => l.days)])).toEqual([
      ["Victor Angry", "yes", [169]],
      ["Ann Wheeler", "yes", [-261]],
      ["Kenny Boddye", "abstain", [-371]],
    ]);
    expect(chains[0].party).toBe(false);
  });

  it("leaves out gifts outside the window, to officials who did not vote, or in another county", () => {
    const chains = buildChains([
      line("wheeler", "Ann Wheeler", "2021-12-01", 1000),
      line("wheeler", "Ann Wheeler", "2024-12-14", 1000),
      line("candland", "Pete Candland", "2023-01-01", 1000),
      line("wheeler", "Ann Wheeler", "2023-03-27", 1000, { county: "Loudoun" }),
    ], decisions, new Map());
    expect(chains).toEqual([]);
  });

  it("groups votes taken the same day with the same roll call", () => {
    const two = decisionsFrom([], [ord, { ...ord, record_key: "pwc:ord-23-58", title: "South", application_numbers: ["REZ2022-00033"], covers_applications: ["REZ2022-00033"] }], apps, counties);
    const groups = groupChains(buildChains([line("wheeler", "Ann Wheeler", "2023-03-27", 55000)], two, new Map()));
    expect(groups.map((g) => g.length)).toEqual([2]);
  });

  const bill: ReviewStateDecision = {
    record_key: "va:HB1601:2025", county: "Virginia", bill: "HB1601", title: "HB 1601 (2025): Siting of data centers", status: "Vetoed",
    reach: "Would have applied to data centers across Virginia; did not become law.", date: "2025-05-02", url: "https://lis.virginia.gov/bill-details/20251/HB1601",
    rolls: [
      { roll: "2518207", chamber: "House", date: "2025-01-23", question: "Read third time and passed House (57-Y 40-N)", url: "" },
      { roll: "2519170", chamber: "House", date: "2025-02-22", question: "Conference report agreed to by House (55-Y 44-N)", url: "" },
    ],
    actions: [
      { official_key: "Virginia:del-a", name: "Del. A", position: "no", date: "2025-01-23", body: "House", roll: "2518207", member: "H0001" },
      { official_key: "Virginia:del-a", name: "Del. A", position: "yes", date: "2025-02-22", body: "House", roll: "2519170", member: "H0001" },
      { official_key: "Virginia:del-b", name: "Del. B", position: "yes", date: "2025-01-23", body: "House", roll: "2518207", member: "H0002" },
      { official_key: "Virginia:governor:youngkin", name: "Glenn Youngkin", position: "vetoed", date: "2025-05-02", body: "Governor", roll: null, question: "Vetoed by Governor" },
    ],
    source_note: "", status_review: "pending", evidence_label: "lead",
  };
  const va = (key: string, name: string, date: string, amount: number, payer = "Amazon"): ReviewMoneyLine =>
    line(key, name, date, amount, { county: "Virginia", official_key: `Virginia:${key}`, payer, payer_group: payer, contributor_class: "organization" });

  it("reads a state bill: every vote by each member, and the governor's action as a position", () => {
    const ds = decisionsFrom([], [], [], new Map(), [bill]);
    expect(ds[0]).toMatchObject({ scope: "state", status: "Vetoed", application_keys: [] });
    const chains = buildChains([va("governor:youngkin", "Glenn Youngkin", "2025-01-04", 25000), va("del-a", "Del. A", "2025-01-01", 1000)], ds, new Map());
    expect(chains[0].officials.map((o) => [o.name, o.position, o.body, o.votes.length, o.lines[0].days])).toEqual([
      ["Glenn Youngkin", "vetoed", "Governor", 1, -118],
      ["Del. A", "yes", "House", 2, -22],
    ]);
    expect(groupChains([...chains, { ...chains[0], decision: { ...chains[0].decision, key: "va:SB1449:2025" } }])).toHaveLength(2);
  });

  it("times a gift from the official's next vote, and counts a gift in any vote's window", () => {
    const votes = [{ position: "no" as const, date: "2025-01-23" }, { position: "yes" as const, date: "2025-02-22" }];
    expect(voteForGift(votes, "2025-02-01")).toMatchObject({ days: -21, vote: votes[1] });
    expect(voteForGift(votes, "2025-01-01")).toMatchObject({ days: -22, vote: votes[0] });
    expect(voteForGift(votes, "2025-03-01")).toMatchObject({ days: 7, vote: votes[1] });
    // Before the first vote's window, so in neither.
    expect(voteForGift(votes, "2023-01-03")).toBeNull();
    expect(voteForGift(votes, "2023-03-05")).toMatchObject({ vote: votes[0] });
    // Past the first vote's window, inside the second's.
    expect(voteForGift(votes, "2026-02-10")).toMatchObject({ days: 353, vote: votes[1] });
  });

  it("splits each roll by side, naming who on each side received the payer's money", () => {
    const ds = decisionsFrom([], [], [], new Map(), [bill]);
    const [chain] = buildChains([va("del-a", "Del. A", "2025-01-01", 1000)], ds, new Map());
    const sides = rollSides(chain, "2518207");
    expect(sides.map((s) => [s.position, s.total, s.paid.map((o) => o.name)])).toEqual([["yes", 1, []], ["no", 1, ["Del. A"]]]);
    expect(rollSides(chain, "2519170").map((s) => [s.position, s.total, s.paid.map((o) => o.name)])).toEqual([["yes", 1, ["Del. A"]]]);
  });

  it("places a member who moved chambers in each seat, by the number on each roll", () => {
    const moved: ReviewStateDecision = { ...bill, actions: [
      { official_key: "Virginia:k", name: "Kannan Srinivasan", position: "yes", date: "2024-02-13", body: "House", roll: "HV0660", member: "H0381" },
      { official_key: "Virginia:k", name: "Kannan Srinivasan", position: "no", date: "2025-02-04", body: "Senate", roll: "SV317", member: "S0133" },
    ] };
    const chains = buildChains([va("k", "Kannan Srinivasan", "2024-09-18", 1000)], decisionsFrom([], [], [], new Map(), [moved]), new Map());
    expect(politiciansFrom(chains, seatOf)[0].seats.map((s) => s.district).sort()).toEqual(["HD 26", "SD 32"]);
  });

  it("marks a payer that holds a documented role on the application", () => {
    const chains = buildChains([line("wheeler", "Ann Wheeler", "2023-03-27", 1000, { payer: "Compass Datacenters LLC", payer_group: "Compass Datacenters" })],
      decisions, new Map([["pwc:rez36", ["Compass Datacenters, LLC"]]]));
    expect(chains[0].party).toBe(true);
  });
});

describe("countyOf", () => {
  it("knows a county supervisor from a legislator, so neither gets the other's label", () => {
    expect(countyOf("Loudoun:kershner")).toBe("Loudoun");
    expect(countyOf("Prince William:weir")).toBe("Prince William");
    expect(countyOf("Virginia:x")).toBeNull();
  });
});
