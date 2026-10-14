// scripts/ingest/person-name.test.ts
//
// Pins the person-name rule that migration 149 established, in both ingest
// twins. One contributor, many FEC spellings — "ANDREESSEN, MARC",
// "ANDREESSEN, MARC MR.", "ANDREESSEN, MARC LOWELL MR." — used to become one
// entity row each (Marc Andreessen was ten rows on 2026-09-03). The rule:
// drop honorifics, keep generational suffixes at the end, reorder
// "LAST, FIRST", title-case all-caps input. The expected values below are
// what migration 149's person_display_name()/person_name_key() returned on
// production for the same inputs, so a change here that breaks a fixture
// means the JS/TS twins have drifted from the SQL.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import {
  personDisplayName as tsDisplayName,
  personNameKey as tsNameKey,
  contributorDisplayName as tsContributorDisplayName,
} from "../../src/lib/ingest/db";

const require = createRequire(import.meta.url);
const { personDisplayName, personNameKey, contributorDisplayName } = require("./_lib.js");

// [input, display form, key]
const FIXTURES: Array<[string, string, string]> = [
  ["ANDREESSEN, MARC LOWELL MR.", "Marc Lowell Andreessen", "marc lowell andreessen"],
  ["ANDREESSEN, MARC LOWELL", "Marc Lowell Andreessen", "marc lowell andreessen"],
  ["Marc Lowell Mr. Andreessen", "Marc Lowell Andreessen", "marc lowell andreessen"],
  ["ANDREESSEN, MARC L", "Marc L Andreessen", "marc l andreessen"],
  ["Marc L. Mr. Andreessen", "Marc L. Andreessen", "marc l andreessen"],
  ["ANDREESSEN, MARC MR.", "Marc Andreessen", "marc andreessen"],
  ["ANDREESSEN, LAURA MRS.", "Laura Andreessen", "laura andreessen"],
  ["ARRILLAGA-ANDREESSEN, LAURA", "Laura Arrillaga-Andreessen", "laura arrillaga andreessen"],
  ["FOLEY II, TAFT", "Taft Foley II", "taft foley ii"],
  ["DRESHER, JAMES T. MR. JR.", "James T. Dresher Jr.", "james t dresher jr"],
  ["DRESHER, JAMES T JR.", "James T Dresher Jr.", "james t dresher jr"],
  ["SMITH, JOHN, III", "John Smith III", "john smith iii"],
  ["O'BRIEN, PATRICK", "Patrick O'brien", "patrick o brien"],
  ["Ann L. Mrs. Gillespie", "Ann L. Gillespie", "ann l gillespie"],
  ["Ann McDonald", "Ann McDonald", "ann mcdonald"],
  ["Dr. Jill Biden", "Jill Biden", "jill biden"],
  // "DR" inside a word is not an honorific.
  ["DRAKE, DRUCILLA", "Drucilla Drake", "drucilla drake"],
  // A comma-less name is already First Last and keeps its order.
  ["Joyce Thomas", "Joyce Thomas", "joyce thomas"],
  ["JOYCE, THOMAS", "Thomas Joyce", "thomas joyce"],
];

describe("personDisplayName / personNameKey", () => {
  it.each(FIXTURES)("%s", (input, display, key) => {
    expect(personDisplayName(input)).toBe(display);
    expect(personNameKey(input)).toBe(key);
  });

  it("agrees between the JavaScript and TypeScript twins", () => {
    for (const [input] of FIXTURES) {
      expect(tsDisplayName(input)).toBe(personDisplayName(input));
      expect(tsNameKey(input)).toBe(personNameKey(input));
    }
  });

  it("does not collapse a middle initial or a spelling into a different name", () => {
    // These stay separate rows: a name alone cannot prove they are one
    // person. Migration 149 merged the Andreessen ones by hand, on evidence.
    expect(personNameKey("ANDREESSEN, MARC")).not.toBe(personNameKey("ANDREESSEN, MARC L"));
    expect(personNameKey("ANDREESSEN, MARC L")).not.toBe(personNameKey("ANDREESSEN, MARC LOWELL"));
    expect(personNameKey("ANDREESSEN, MARK")).not.toBe(personNameKey("ANDREESSEN, MARC"));
    // A suffix is part of the name: father and son are two people.
    expect(personNameKey("DRESHER, JAMES T JR.")).not.toBe(personNameKey("DRESHER, JAMES T"));
  });

  it("returns the input untouched when nothing survives normalization", () => {
    expect(personDisplayName("")).toBe("");
    expect(personDisplayName(null)).toBe("");
    expect(personNameKey("")).toBe("");
    expect(personDisplayName("MR.")).toBe("MR.");
  });
});

describe("contributorDisplayName", () => {
  const individual = {
    contributor_name: "ANDREESSEN, MARC LOWELL MR.",
    entity_type: "IND",
    contributor_employer: "ANDREESSEN HOROWITZ",
    contributor_zip: "940257022",
  };
  const committee = {
    contributor_id: "C00835959",
    contributor_name: "FAIRSHAKE",
    entity_type: "PAC",
  };
  // Earmarked through ActBlue: FEC names the individual, types the conduit.
  const conduitNamed = {
    contributor_id: "C00401224",
    contributor_name: "ZAFFIRINI, CARLOS",
    entity_type: "PAC",
    contributor_occupation: "CONDUIT TOTAL LISTED IN AGG. FIELD",
  };
  const conduitAnonymous = {
    contributor_id: "C00401224",
    contributor_name: null,
    entity_type: "PAC",
    contributor_occupation: "CONDUIT TOTAL LISTED IN AGG. FIELD",
  };

  it("title-cases a person and leaves committees alone", () => {
    expect(contributorDisplayName(individual)).toBe("Marc Lowell Andreessen");
    expect(contributorDisplayName(committee)).toBe("FAIRSHAKE");
    expect(contributorDisplayName(conduitNamed)).toBe("Carlos Zaffirini");
    expect(contributorDisplayName(conduitAnonymous)).toBe("FEC committee C00401224");
    expect(contributorDisplayName({})).toBeNull();
  });

  it("agrees between the JavaScript and TypeScript twins", () => {
    for (const c of [individual, committee, conduitNamed, conduitAnonymous, {}]) {
      expect(tsContributorDisplayName(c)).toBe(contributorDisplayName(c));
    }
  });
});
