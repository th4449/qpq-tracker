// scripts/ingest/dc-map/disclosure-parties.test.ts
//
// The disclosure reader. Fixtures are excerpts of affidavits downloaded from
// LandMARC on 2026-11-03: ZMAP-2021-0012 (text layer) and ZMAP-2019-0003
// and ZMAP-2008-0017 (OCR), as read.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { realParties, entityName, organizations, boardAnswers, parseDisclosure, applyReadings, looksLikePerson } = require("./disclosure-parties.js");
const { READINGS } = require("./disclosure-page-readings.js");

const HEAD = `1. REAL PARTIES IN INTEREST
The following constitutes a listing of the names and addresses of all APPLICANTS, TITLE OWNERS.
PIN
NAME
(First, M.I., Last)
ADDRESS
(Street, City, State, Zip Code)
RELATIONSHIP
(Listed in bold above)
`;
const TAIL = `
* In the case of a condominium, the title owner, contract purchaser, or lessee of 10% or more of the units.`;

const COMPASS_CREEK = `${HEAD}234-38-2596-
001
Leesburg Commercial LC
-Adam C. Cook
-Lamont A. Murray
12500 Fair Lakes Cir. Ste. 400,
Fairfax, VA 22033-3813
Title Owner/Applicant${TAIL}
${HEAD}Cooley LLP
- Mark C. Looney
- Molly M. Novotny
One Freedom Square
Reston Town Center
11951 Freedom Drive, Suite 1400
Reston, VA 20190-5656
Attorney / Agent
Bohler Engineering VA
LLC
-Michael K. O'Shaughnessy
12825 Worldgate Drive, Suite 700,
Herndon, VA 20170
Civil Engineer / Agent${TAIL}`;

// OCR: role words split ("Engineer/A gent", "Attomcys"), names wrapping
// past the relationship cell, parcel numbers with OCR junk.
const LUCK_STONE = `${HEAD}152-25-535îŚę
Luck Stone Corporation
515 Stone Mill Dr.
Applicant/Owner
Manakin Sabot, VA 23103
194-49-822šš
Hayden Technologies, LLC
c/o Corporation Service Co
Applicant/Owner
(pt)
2711 Centerville Rd, Suite 400
Wilmington, DE 19808-1646
Bowman Consulting Group,
3863 Centerview Dr., Suite 300
Engineer/A gent
Ltd.
Chantilly, VA 20151
Walsh, Colucci, Lubeley &
1 East Market St., Suite 300
Attomcys/Planners/Agent
Walsh, P.C.
Leesburg, VA 20176
Troutman Sanders LLP
600 Pcachtree St., NE, Suite 3000
Attorneys/Agent
Atlanta, GA 30308${TAIL}`;

describe("realParties", () => {
  it("reads each row's name, relationship and listed people", () => {
    expect(realParties(COMPASS_CREEK)).toEqual([
      { name: "Leesburg Commercial LC", roles: ["Title Owner", "Applicant"], people: ["Adam C. Cook", "Lamont A. Murray"] },
      { name: "Cooley LLP", roles: ["Attorney", "Agent"], people: ["Mark C. Looney", "Molly M. Novotny"] },
      { name: "Bohler Engineering VA LLC", roles: ["Civil Engineer", "Agent"], people: ["Michael K. O'Shaughnessy"] },
    ]);
  });

  it("reads an OCR'd form: split role words, wrapped names, junk parcel numbers", () => {
    expect(realParties(LUCK_STONE).map((p: { name: string; roles: string[] }) => [p.name, p.roles.join("/")])).toEqual([
      ["Luck Stone Corporation", "Applicant/Owner"],
      ["Hayden Technologies, LLC", "Applicant/Owner"],
      ["Bowman Consulting Group, Ltd.", "Engineer/Agent"],
      ["Walsh, Colucci, Lubeley & Walsh, P.C.", "Attorney/Planner/Agent"],
      ["Troutman Sanders LLP", "Attorney/Agent"],
    ]);
  });

  it("gives no single name to a row that holds two", () => {
    const rows = realParties(`${HEAD}Prologis, Inc.
Pier 1, Bay 1
Gorove/Slade Associates, Inc.
1140 Connecticut Ave.
Agent/Traffic Engineer${TAIL}`);
    expect(rows[0]).toMatchObject({ ambiguous: true, names: ["Prologis, Inc.", "Gorove/Slade Associates, Inc."] });
  });
});

describe("entityName", () => {
  it.each([
    ["Leesburg Commercial LC 12500 FAIR LAKES CIR STE 400, FAIRFAX VA 22033-3813", "Leesburg Commercial LC"],
    ["Electric Building L.L.C.. 1304-F Severn Way. Sterling, VA 20166", "Electric Building L.L.C"],
    ["JCL Consulting, LLC,4460 Brookfield Corporate Drive, Suite K, Chantilly, VA", "JCL Consulting, LLC"],
    ["Equinix RP II, LLC 1 Lagoon Drive Redwood City, CA 94065", "Equinix RP II, LLC"],
    ["Hayden Technologies, LLC, c/o Corporation Service Co", "Hayden Technologies, LLC"],
    ["21673 Beaumeade Circle, LLC", "21673 Beaumeade Circle, LLC"],
  ])("%s", (raw, name) => {
    expect(entityName(raw)).toBe(name);
  });
});

describe("organizations", () => {
  it("gives a company its C-1 relationship, leaves the ownership chain without one, and leaves people out", () => {
    const parties = realParties(COMPASS_CREEK);
    const orgs = organizations(parties, [
      { name: "Leesburg Commercial LC", kind: "corporation" },
      { name: "LEP Perpetual Trust", kind: "corporation" },
      { name: "Bohler Engineering VA, LLC", kind: "corporation" },
      { name: "Leroy M. Merritt", kind: "partnership" },
    ]);
    expect(orgs).toEqual([
      { name: "Leesburg Commercial LC", kind: "corporation", roles: ["Title Owner", "Applicant"] },
      { name: "LEP Perpetual Trust", kind: "corporation", roles: [] },
      { name: "Bohler Engineering VA, LLC", kind: "corporation", roles: ["Civil Engineer", "Agent"] },
    ]);
  });

  it("tells a person from a company", () => {
    expect(looksLikePerson("Leroy M. Merritt")).toBe(true);
    expect(looksLikePerson("William R. Goldsmith, Jr.")).toBe(true);
    expect(looksLikePerson("Christian Fellowship Church")).toBe(false);
    expect(looksLikePerson("Capitol Properties, Inc")).toBe(false);
  });
});

describe("boardAnswers", () => {
  it("keeps each answer under 'EXCEPT AS FOLLOWS' verbatim, with the question it answers", () => {
    const page = `b. That no member of the Loudoun County Board of Supervisors, Planning Commission,
Board of Zoning Appeals or any member of his or her immediate household owns or has
any financial interest in the subject land either individually.
EXCEPT AS FOLLOWS: (If none, so state).
None
Check if applicable:
c. That within the twelve-month period prior to the public hearing for this application, no
member of the Loudoun County Board of Supervisors has or
has had any business or financial relationship (other than any ordinary customer or
depositor relationship with a retail establishment, public utility, or bank), including receipt
of any gift or donation having a value of $100 or more, singularly or in the aggregate, with
or from any of those persons or entities listed above.
EXCEPT AS FOLLOWS: (If none, so state).
WHGA has done personal surveying work on property owned by Supervisor Sally R. Kurtz
($2,752.00)
Check if applicable:
. Additional information attached.`;
    expect(boardAnswers(["intro", page])).toEqual([
      { question: "interest_in_land", answer: "None", page: 2 },
      { question: "business_or_gift", answer: "WHGA has done personal surveying work on property owned by Supervisor Sally R. Kurtz\n($2,752.00)", page: 2 },
    ]);
  });
});

describe("boardAnswers, line wrapping", () => {
  // SPEX-2021-0046, 2022: the question's words wrap across lines, and nothing is
  // written under the heading.
  it("tells the two questions apart when their words wrap, and keeps a blank as no answer", () => {
    const page = `b. That no member of the Loudoun County Board of Supervisors, or any member of his or her immediate household owns or has any financial
interest in the
subject land either individually.
EXCEPT AS FOLLOWS: (If none, so state).
Check if applicable:
Additional information attached. See Attachment to Paragraph C-4(b).
c. That within the twelve-month period, has or has had any business or
financial relationship (other than any ordinary customer or depositor relationship).
EXCEPT AS FOLLOWS: (If none, so state).
Check if applicable:`;
    expect(boardAnswers([page])).toEqual([
      { question: "interest_in_land", answer: null, page: 1 },
      { question: "business_or_gift", answer: null, page: 1 },
    ]);
  });
});

describe("applyReadings", () => {
  const row = (board_answers: unknown[]) => ({ record_key: "disclosure:A", sha256: "abc", board_answers });
  const blank = { record_key: "disclosure:A", sha256: "abc", page: 2, question: "interest_in_land", reading: "blank" };

  it("marks a blank as blank and never as None", () => {
    const out = applyReadings(row([{ question: "interest_in_land", answer: null, page: 2 }]), [blank]);
    expect(out.board_answers).toEqual([{ question: "interest_in_land", answer: null, page: 2, blank: true, read_from_page: "2026-11-06" }]);
  });

  it("adds an answer OCR lost its heading for, in the form's order", () => {
    const out = applyReadings(row([{ question: "business_or_gift", answer: "NONE.", page: 2 }]), [{ ...blank, reading: "written", answer: "NONE." }]);
    expect(out.board_answers.map((a: { question: string }) => a.question)).toEqual(["interest_in_land", "business_or_gift"]);
    expect(out.board_answers[0]).toMatchObject({ answer: "NONE.", read_from_page: "2026-11-06" });
  });

  it("stops rather than overwrite text the first pass found", () => {
    expect(() => applyReadings(row([{ question: "interest_in_land", answer: "Supervisor X", page: 2 }]), [blank])).toThrow(/out of date/);
  });

  it("stops on another copy of the file", () => {
    expect(() => applyReadings({ ...row([{ question: "interest_in_land", answer: null, page: 2 }]), sha256: "other" }, [blank])).toThrow(/another copy/);
  });

  it("leaves other files alone", () => {
    const other = { record_key: "disclosure:B", sha256: "x", board_answers: [{ question: "interest_in_land", answer: null, page: 2 }] };
    expect(applyReadings(other, [blank])).toBe(other);
  });

  it("holds the eleven flagged answers and the three found after them", () => {
    expect(READINGS.filter((r: { reading: string }) => r.reading === "blank")).toHaveLength(13);
    expect(READINGS.filter((r: { reading: string }) => r.reading === "written")).toHaveLength(1);
  });
});

describe("parseDisclosure", () => {
  it("keeps a Board Member Meeting Form verbatim, as its own kind", () => {
    const r = parseDisclosure("DISCLOSURE MCGIM 06-04-11.docx", [`BOARD MEMBER MEETING FORM
(In accordance with the Land Development Policies)
Andrea McGimsey
\tBoard Member’s Name
Stonewall Secure Business Park
\tLand Development Project Name`]);
    expect(r).toMatchObject({ form: "board_member_meeting", board_member: "Andrea McGimsey", project: "Stonewall Secure Business Park" });
    expect(r.verbatim).toMatch(/^BOARD MEMBER MEETING FORM/);
  });

  it("records a reaffirmation with its signer only", () => {
    const r = parseDisclosure("BOSPH DISCLOSURE REAFFIRMATION 08-31-2022.pdf", ["REAFFRMATION OF AFFIDAVIT\nI, Molly M. Novotny\n, do hereby state that I am an"]);
    expect(r).toEqual({ form: "reaffirmation", signer: "Molly M. Novotny" });
  });

  // SPEX-2019-0028: the form's text layer is unreadable, so the file name is all there is.
  it("knows a bare reaffirmation by a file name that stops at REAFFIRM", () => {
    expect(parseDisclosure("DISCLOSURE REAFFIRM 08-14-2020.pdf", ["! # #$ $ % $ & '&("]).form).toBe("reaffirmation");
    expect(parseDisclosure("DisclosureReaffirm 01-13-12.pdf", ["REAFFIRMATION OF AFFIDAVIT\nno answers here"]).form).toBe("reaffirmation");
  });

  // ZCPA-2020-0014: a reaffirmation form with the full affidavit behind it.
  it("reads a file with the sworn answers in it as an affidavit, whatever its cover says", () => {
    const r = parseDisclosure("DISCLOSURES REAFFIRMATION 08-24-2021.pdf", ["REAFFIRMATION OF AFFIDAVIT", `or has any financial interest in the subject land.
EXCEPT AS FOLLOWS: (If none, so state).
Check if applicable:`]);
    expect(r.form).toBe("affidavit");
    expect(r.board_answers).toEqual([{ question: "interest_in_land", answer: null, page: 2 }]);
  });
});
