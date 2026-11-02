// src/lib/dc-map/identity.test.ts
//
// The identity rules in PLAN.md section 7, on the names that tripped the
// first research pass: two Franklins who are different people, one
// Franklin with two committees, two Turner rows with nothing but a name,
// and Loudoun supervisors whose FEC rows carry an employer.

import { describe, it, expect } from "vitest";
import {
  decideIdentity,
  parsePersonName,
  compareNames,
  normalizeAddress,
  normalizeOrgName,
  type PersonRecord,
  type OrganizationRecord,
} from "./identity";

const person = (ref: string, name: string, extra: Partial<PersonRecord> = {}): PersonRecord => ({
  kind: "person",
  ref,
  name,
  ...extra,
});
const org = (ref: string, name: string, extra: Partial<OrganizationRecord> = {}): OrganizationRecord => ({
  kind: "organization",
  ref,
  name,
  ...extra,
});

describe("parsePersonName", () => {
  it("reads first-last and last-comma-first", () => {
    expect(parsePersonName("Margaret A. Franklin")).toEqual({ first: "margaret", middle: "a", last: "franklin", suffix: null });
    expect(parsePersonName("FRANKLIN, MARGARET A")).toEqual({ first: "margaret", middle: "a", last: "franklin", suffix: null });
    expect(parsePersonName("Michael Turner Jr.")).toEqual({ first: "michael", middle: null, last: "turner", suffix: "jr" });
    expect(parsePersonName("Turner, Michael, Jr")).toEqual({ first: "michael", middle: null, last: "turner", suffix: "jr" });
    expect(parsePersonName("Turner")).toEqual({ first: null, middle: null, last: "turner", suffix: null });
  });
});

describe("compareNames", () => {
  it("never matches on a last name alone", () => {
    expect(compareNames("Turner", "Michael Turner").result).toBe("incomplete");
    expect(compareNames("M. Turner", "Michael Turner").result).toBe("incomplete");
  });

  it("lets nicknames widen the name test", () => {
    expect(compareNames("Mike Turner", "Michael Turner").result).toBe("match");
    expect(compareNames("Bill Smith", "William Smith").result).toBe("match");
  });

  it("treats different middle initials and suffixes as a conflict", () => {
    expect(compareNames("Michael J. Turner", "Michael R. Turner").result).toBe("conflict");
    expect(compareNames("John Smith Jr.", "John Smith Sr.").result).toBe("conflict");
    expect(compareNames("Margaret A. Franklin", "Margaret Angela Franklin").result).toBe("match");
  });
});

describe("decideIdentity: people", () => {
  it("keeps Margaret A. and Lily V. Franklin apart", () => {
    const d = decideIdentity(person("a", "Margaret A. Franklin"), person("b", "Lily V. Franklin", { zip: "22194" }));
    expect(d.decision).toBe("distinct");
  });

  it("merges Franklin's two committee filings on name and address", () => {
    const d = decideIdentity(
      person("elect:CC-18-00416", "Margaret Angela Franklin", { address: "PO Box 4084, Woodbridge, VA 22194" }),
      person("elect:CC-25-00932", "Margaret A. Franklin", { address: "P.O. Box 4084 Woodbridge VA 22194" }),
    );
    expect(d).toMatchObject({
      decision: "merge",
      identifier_1: "name:margaret franklin",
      identifier_2: "address:po box 4084 woodbridge va 22194",
    });
  });

  it("holds Mike and Michael Turner when only the name matches", () => {
    expect(decideIdentity(person("a", "Mike Turner"), person("b", "Michael Turner")).decision).toBe("hold");
    const d = decideIdentity(
      person("fec:las-vegas", "Mike Turner", { zip: "89101", employer: "Self" }),
      person("va_local:loudoun:supervisor:turner", "Michael Turner", { zip: "20175" }),
    );
    expect(d.decision).toBe("hold");
    expect(d.identifier_2).toBeNull();
  });

  it("does not let a shared ZIP rescue a last name alone", () => {
    const d = decideIdentity(person("a", "Turner", { zip: "20175" }), person("b", "Michael Turner", { zip: "20175" }));
    expect(d.decision).toBe("hold");
  });

  it("does not let a nickname stand in for the second identifier", () => {
    expect(decideIdentity(person("a", "Bill Smith"), person("b", "William Smith")).decision).toBe("hold");
    const d = decideIdentity(
      person("a", "Bill Smith", { employer: "Smith Land LLC" }),
      person("b", "William Smith", { employer: "SMITH LAND, L.L.C." }),
    );
    expect(d).toMatchObject({ decision: "merge", identifier_2: "employer:smith land" });
  });

  it("merges a supervisor's FEC row on name and employer", () => {
    const d = decideIdentity(
      person("fec:umstattd", "UMSTATTD, KRISTEN", { employer: "LOUDOUN COUNTY", zip: "20176" }),
      person("va_local:loudoun:supervisor:umstattd", "Kristen Umstattd", { employer: "Loudoun County" }),
    );
    expect(d).toMatchObject({ decision: "merge", identifier_2: "employer:loudoun county" });
  });

  it("merges on a role in a document naming the entity served", () => {
    const d = decideIdentity(
      person("a", "Keith Harney", { roleEntityRefs: ["entity:cloudhq"] }),
      person("b", "Keith Harney", { roleEntityRefs: ["entity:cloudhq", "entity:other"] }),
    );
    expect(d).toMatchObject({ decision: "merge", identifier_2: "role:entity:cloudhq" });
  });

  it("sends conflicting middle initials to review when an identifier matches", () => {
    const same = { address: "1 Main St, Leesburg VA 20175" };
    expect(decideIdentity(person("a", "Michael J. Turner", same), person("b", "Michael R. Turner", same)).decision).toBe("hold");
    expect(decideIdentity(person("a", "Michael J. Turner"), person("b", "Michael R. Turner")).decision).toBe("distinct");
    expect(decideIdentity(person("a", "John Smith Jr.", same), person("b", "John Smith Sr.", same)).decision).toBe("hold");
  });
});

describe("decideIdentity: organizations", () => {
  it("holds two LLCs that match only by name", () => {
    expect(decideIdentity(org("a", "JK Land Holdings LLC"), org("b", "JK Land Holdings, L.L.C.")).decision).toBe("hold");
  });

  it("merges on name plus registered agent or principal office", () => {
    const agent = { registeredAgent: "CT Corporation System" };
    expect(decideIdentity(org("a", "JK Land Holdings LLC", agent), org("b", "JK LAND HOLDINGS L.L.C.", agent)).decision).toBe("merge");
    const office = { principalOffice: "2920 W. Broad Street, Suite 41, Richmond" };
    expect(decideIdentity(org("a", "Cloud HQ LLC", office), org("b", "Cloud HQ, LLC", office)).decision).toBe("merge");
  });

  it("decides on the SCC entity ID when both carry one", () => {
    expect(decideIdentity(org("a", "Old Name LLC", { sccId: "s1234567" }), org("b", "New Name LLC", { sccId: "S1234567" })).decision).toBe("merge");
    expect(decideIdentity(org("a", "Same LLC", { sccId: "S1" }), org("b", "Same LLC", { sccId: "S2" })).decision).toBe("distinct");
  });

  it("never merges a person with an organization", () => {
    expect(decideIdentity(person("a", "Keith Harney"), org("b", "Keith Harney LLC")).decision).toBe("distinct");
  });
});

describe("every decision fits dc_identity_merges", () => {
  const pairs: [PersonRecord | OrganizationRecord, PersonRecord | OrganizationRecord][] = [
    [person("a", "Margaret A. Franklin", { zip: "22194" }), person("b", "Margaret Franklin", { zip: "22194" })],
    [person("a", "Mike Turner"), person("b", "Michael Turner")],
    [org("a", "X LLC", { sccId: "S9" }), org("b", "X LLC", { sccId: "S9" })],
    [org("a", "X LLC", { registeredAgent: "A" }), org("b", "X Inc", { registeredAgent: "A" })],
  ];

  it.each(pairs)("merge needs two different identifiers (%#)", (left, right) => {
    const d = decideIdentity(left, right);
    expect(d.left_ref).not.toBe(d.right_ref);
    if (d.decision === "merge") {
      expect(d.identifier_1).toBeTruthy();
      expect(d.identifier_2).toBeTruthy();
      expect(d.identifier_1).not.toBe(d.identifier_2);
    }
  });
});

describe("normalizers", () => {
  it("normalizes addresses and organization names", () => {
    expect(normalizeAddress("2920 W. Broad Street, Suite 41")).toBe("2920 w broad st ste 41");
    expect(normalizeOrgName("Data Center Coalition, Inc.")).toBe("data center coalition");
  });
});
