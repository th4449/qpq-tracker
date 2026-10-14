// scripts/ingest/recipient-match.test.ts
//
// Guards the rule that decides whether a PAC's disbursement or independent
// expenditure may be attached to an entity on the strength of a name match
// alone. Before this rule, fec-pac-outflows.js matched any entity whose
// name equalled the FEC candidate_name, and fec-pac-disbursements.js
// matched any person whose name merely CONTAINED the candidate's surname
// (or, for Schedule B, the first word of the payee). That is how a
// defense PAC's $2,000 gift to some "Marc" came to sit on Marc Andreessen,
// and how $4.7M of House Majority PAC spending against Rep. Mike Garcia
// landed on a retired builder named Michael Garcia (migration 150).

import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { canResolveRecipientByName } = require("./_lib.js");

describe("canResolveRecipientByName", () => {
  it("accepts committees and organizations", () => {
    expect(canResolveRecipientByName({ type: "pac", external_ids: {}, metadata: {} })).toBe(true);
    expect(canResolveRecipientByName({ type: "organization", external_ids: {}, metadata: {} })).toBe(true);
  });

  it("accepts a person who carries a candidate or member identifier", () => {
    expect(canResolveRecipientByName({
      type: "person", external_ids: { fec_candidate_id: "H2CA25121" }, metadata: { employer: "SELF" },
    })).toBe(true);
    expect(canResolveRecipientByName({
      type: "person", external_ids: { bioguide: "G000061" }, metadata: {},
    })).toBe(true);
  });

  it("accepts a bare candidate row that carries no contributor fields", () => {
    expect(canResolveRecipientByName({
      type: "person", external_ids: {}, metadata: { source: "fec_pac_outflows", created_via: "outflow_recipient_stub" },
    })).toBe(true);
  });

  it("refuses a private contributor row, whichever ingest wrote it", () => {
    // fec-pac-inflows shape
    expect(canResolveRecipientByName({
      type: "person", external_ids: {},
      metadata: { source: "fec_pac_inflows", fec_employer: "ANDREESSEN HOROWITZ", fec_occupation: "PARTNER" },
    })).toBe(false);
    // fec-all-candidates / fec-crypto-pacs shape
    expect(canResolveRecipientByName({
      type: "person",
      external_ids: { internal_key: "fec_contributor:ANDREESSEN,_MARC|AH_CAPITAL_MANAGEMENT_LLC|94025" },
      metadata: { zip: "94025", employer: "AH CAPITAL MANAGEMENT LLC" },
    })).toBe(false);
    // a retired donor with nothing but an occupation
    expect(canResolveRecipientByName({
      type: "person", external_ids: {}, metadata: { occupation: "RETIRED" },
    })).toBe(false);
  });

  it("refuses nothing at all", () => {
    expect(canResolveRecipientByName(null)).toBe(false);
    expect(canResolveRecipientByName(undefined)).toBe(false);
  });
});
