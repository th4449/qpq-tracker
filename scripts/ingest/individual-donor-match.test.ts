// Guards the binding rule in fec-individual-donors.js (migration 395). The FEC
// contributor_name search returns every same-named contributor; a receipt now
// binds to a tracked person only when its state is the person's state AND its
// employer or ZIP is the person's. Before, the name and "no state conflict"
// were enough, and "Michael Smith" (Cornerstone Government Affairs, MD) held
// 1,766 lines from 42 states and 181 employers.

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { receiptMatchesPerson, personAnchor, employersMatch, normalizeEmployer, nameTokens } =
  require("./fec-individual-donors.js");

const smith = {
  name: "Michael Smith",
  external_ids: { internal_key: "fec_contributor:SMITH,_MICHAEL|CORNERSTONE_GOVERNMENT_AFFAIRS|208153259" },
  metadata: { state: "MD", employer: "Cornerstone Government Affairs" },
};
const tokens = nameTokens(smith.name);
const anchor = personAnchor(smith);

const receipt = (over: Record<string, unknown>) => ({
  contributor_name: "SMITH, MICHAEL",
  entity_type: "IND",
  contributor_state: "MD",
  contributor_employer: "CORNERSTONE GOVERNMENT AFFAIRS",
  contributor_zip: "208153259",
  ...over,
});

describe("personAnchor", () => {
  it("reads state, employers and ZIP from the metadata and the contributor key", () => {
    expect(anchor.state).toBe("MD");
    expect(anchor.employers).toEqual(["CORNERSTONE GOVERNMENT AFFAIRS"]);
    expect(anchor.zips).toEqual(["20815"]);
  });

  it("falls back to fec_state and drops generic employers", () => {
    const a = personAnchor({ name: "Jane Doe", metadata: { fec_state: "co", employer: "Retired" } });
    expect(a.state).toBe("CO");
    expect(a.employers).toEqual([]);
  });
});

describe("receiptMatchesPerson", () => {
  it("binds the person's own line: state and employer agree", () => {
    expect(receiptMatchesPerson(receipt({ contributor_zip: null }), tokens, anchor)).toBe(true);
  });

  it("binds on state and ZIP when the employer is missing or generic", () => {
    expect(receiptMatchesPerson(receipt({ contributor_employer: "RETIRED", contributor_zip: "20815-1234" }), tokens, anchor)).toBe(true);
  });

  it("refuses a same-named contributor in another state", () => {
    expect(receiptMatchesPerson(receipt({ contributor_state: "CO", contributor_employer: "SELF-EMPLOYED", contributor_zip: "80202" }), tokens, anchor)).toBe(false);
  });

  it("refuses a line in the person's state whose employer and ZIP are both someone else's", () => {
    expect(receiptMatchesPerson(receipt({ contributor_employer: "JOHNS HOPKINS", contributor_zip: "21201" }), tokens, anchor)).toBe(false);
  });

  it("refuses a line with no state, which used to bind", () => {
    expect(receiptMatchesPerson(receipt({ contributor_state: null }), tokens, anchor)).toBe(false);
  });

  it("refuses every individual line when the person has no state on record", () => {
    const noState = personAnchor({ name: "Michael Smith", metadata: { employer: "Cornerstone Government Affairs" } });
    expect(receiptMatchesPerson(receipt({}), tokens, noState)).toBe(false);
  });

  it("still needs every name token", () => {
    expect(receiptMatchesPerson(receipt({ contributor_name: "SMITH, MICHAELA" }), tokens, anchor)).toBe(false);
  });

  it("lets a committee's line through on the name alone, for the committee's row", () => {
    expect(receiptMatchesPerson(receipt({ entity_type: "CCM", contributor_name: "MICHAEL SMITH FOR CONGRESS", contributor_employer: null, contributor_zip: null }), tokens, anchor)).toBe(true);
    expect(receiptMatchesPerson(receipt({ entity_type: "CCM", contributor_name: "MICHAEL SMITH FOR CONGRESS", contributor_state: "CO" }), tokens, anchor)).toBe(false);
  });
});

describe("employersMatch", () => {
  const m = (a: string, b: string) => employersMatch(normalizeEmployer(a), normalizeEmployer(b));
  it("matches suffix and spacing variants and word prefixes", () => {
    expect(m("ArentFox Schiff LLP", "ARENT FOX SCHIFF")).toBe(true);
    expect(m("Alphabet, Inc.", "ALPHABET")).toBe(true);
    expect(m("Cornerstone Government Affairs", "CORNERSTONE")).toBe(true);
  });
  it("does not match on a common first word, a fragment or a generic employer", () => {
    expect(m("American Airlines", "American Express")).toBe(false);
    expect(m("Government", "Cornerstone Government Affairs")).toBe(false);
    expect(m("Retired", "Retired")).toBe(false);
    expect(m("Information Requested", "Information Requested")).toBe(false);
  });
});
