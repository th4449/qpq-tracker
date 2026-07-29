// src/lib/ingest/db.test.ts
//
// Guards the quarantine check in upsertEntity.
//
// Migrations 127-129 pulled roughly $300M of conduit money off entities named
// after private individuals — ActBlue's pass-through booked to ZAFFIRINI, CARLOS
// and ABDUL-WAHAB, ANDREW, AIPAC's inflows booked to MITZNER, IRA, and so on.
// Those corrections are held in place by metadata->>'quarantined', and
// upsertEntity replaces `metadata` wholesale on every match, so without the
// guard the weekly ingest silently undoes all of it and the rows return to the
// public donor leaderboard.
//
// The failure is invisible — no error, no log line, just a leaderboard that is
// wrong again — so it needs a test rather than a comment.

import { describe, it, expect } from "vitest";
import {
  upsertEntity,
  contributorKey,
  contributorName,
  classifyContributor,
  isConduitAggregateLine,
  conduitCommitteeId,
  conduitFallsBackToCommittee,
} from "./db";

type UpdateCall = { fields: Record<string, unknown>; id: string };

/**
 * Minimal stub of the supabase client surface upsertEntity uses:
 *   from("entities").select(...).filter(...).limit(1)   -> lookup
 *   from("entities").update(fields).eq("id", id)        -> update
 *   from("entities").insert(fields).select("id").maybeSingle() -> insert
 */
function makeStub(existingRow: Record<string, unknown> | null) {
  const updates: UpdateCall[] = [];
  const inserts: Record<string, unknown>[] = [];

  const sb = {
    from() {
      return {
        select() {
          return {
            filter() {
              return {
                limit: async () => ({ data: existingRow ? [existingRow] : [], error: null }),
              };
            },
          };
        },
        update(fields: Record<string, unknown>) {
          return {
            eq: async (_col: string, id: string) => {
              updates.push({ fields, id });
              return { error: null };
            },
          };
        },
        insert(fields: Record<string, unknown>) {
          inserts.push(fields);
          return {
            select: () => ({
              maybeSingle: async () => ({ data: { id: "new-id" }, error: null }),
              single: async () => ({ data: { id: "new-id" }, error: null }),
            }),
          };
        },
      };
    },
  };

  return { sb, updates, inserts };
}

// The shape the FEC ingest would produce for a conduit row, i.e. exactly what
// would land on a quarantined entity on the next run.
const INCOMING = {
  name: "ZAFFIRINI, CARLOS",
  type: "pac",
  description: "Employer at time of contribution, CHARLES RIVER VENTURES",
  internal_key: "fec_committee:C00401224",
  metadata: {
    city: "BOSTON",
    state: "MA",
    zip: "021083501",
    employer: "CHARLES RIVER VENTURES",
    occupation: "VENTURE CAPITAL",
  },
};

describe("upsertEntity quarantine guard", () => {
  it("does not touch a quarantined row, and returns its id", async () => {
    const quarantined = {
      id: "9906be3b-f80d-4d72-88a4-190d8ef712ff",
      name: "ActBlue conduit — unresolved contributors (9906be3b)",
      type: "organization",
      sectors: [],
      metadata: {
        quarantined: "true",
        quarantine: { original_name: "ZAFFIRINI, CARLOS", migration: "127" },
      },
    };
    const { sb, updates, inserts } = makeStub(quarantined);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const id = await upsertEntity(sb as any, INCOMING);

    expect(id).toBe(quarantined.id);
    // The important assertion: no write of any kind reached the row.
    expect(updates).toHaveLength(0);
    expect(inserts).toHaveLength(0);
  });

  it("still updates an ordinary row", async () => {
    const ordinary = {
      id: "some-uuid",
      name: "SMITH, J",
      type: "person",
      sectors: [],
      metadata: { city: "AUSTIN" },
    };
    const { sb, updates } = makeStub(ordinary);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const id = await upsertEntity(sb as any, { ...INCOMING, name: "SMITH, JOHN Q" });

    expect(id).toBe(ordinary.id);
    expect(updates).toHaveLength(1);
    expect(updates[0].id).toBe(ordinary.id);
  });

  it("treats a missing or absent flag as not quarantined", async () => {
    for (const metadata of [undefined, null, {}, { quarantined: "false" }]) {
      const row = { id: "x", name: "A", type: "person", sectors: [], metadata };
      const { sb, updates } = makeStub(row);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await upsertEntity(sb as any, INCOMING);
      expect(updates).toHaveLength(1);
    }
  });
});

// ---------------------------------------------------------------------------
// Conduit attribution
//
// The shape below is taken from real rows, not invented. Measured on the two
// quarantined ActBlue entities: 67,791 donation rows carry
// metadata->>'fec_entity_type' = 'PAC' — not 'IND' — and 64,767 of them carry
// contributor_occupation 'CONDUIT TOTAL LISTED IN AGG. FIELD'. Across the whole
// table the marker appears on 119,012 rows spanning 103 donor entities and
// $189.3M.
//
// That measurement killed an earlier plan to gate on `entity_type !== 'IND'`:
// it would have matched none of these rows.
// ---------------------------------------------------------------------------

/** A real earmarked-through-ActBlue receipt: conduit id, individual's name. */
const ACTBLUE_CONDUIT_ROW = {
  contributor_id: "C00401224", // ActBlue
  contributor_name: "ZAFFIRINI, CARLOS", // the individual who earmarked it
  entity_type: "PAC", // the CONDUIT's type
  contributor_occupation: "CONDUIT TOTAL LISTED IN AGG. FIELD",
  contributor_employer: "CHARLES RIVER VENTURES",
  contributor_zip: "021083501",
};

describe("conduit detection", () => {
  it("recognises the FEC conduit marker", () => {
    expect(isConduitAggregateLine(ACTBLUE_CONDUIT_ROW)).toBe(true);
    expect(isConduitAggregateLine({ contributor_occupation: "VENTURE CAPITAL" })).toBe(false);
    expect(isConduitAggregateLine({})).toBe(false);
  });

  it("attributes the gift to the individual, not the conduit", () => {
    // The FEC names the original individual on this line and the amount is
    // THEIR gift — the conduit's own total sits in the aggregate field, which
    // is what the occupation marker announces. So the contribution is theirs.
    expect(contributorKey(ACTBLUE_CONDUIT_ROW)).toBe(
      "fec_contributor:ZAFFIRINI,_CARLOS|CHARLES_RIVER_VENTURES|021083501",
    );
    expect(contributorName(ACTBLUE_CONDUIT_ROW)).toBe("ZAFFIRINI, CARLOS");
    // ...and the conduit is recorded on the transaction instead.
    expect(conduitCommitteeId(ACTBLUE_CONDUIT_ROW)).toBe("C00401224");
    expect(conduitFallsBackToCommittee(ACTBLUE_CONDUIT_ROW)).toBe(false);
  });

  it("never lets a conduit id become an individual's identity", () => {
    // The regression that produced $143M on one private person: keying by
    // contributor_id while naming by contributor_name.
    expect(contributorKey(ACTBLUE_CONDUIT_ROW)).not.toContain("C00401224");
  });

  it("classifies a conduit line by its name, not the conduit's entity_type", () => {
    // entity_type is the CONDUIT's ('PAC'); the contributor here is a person.
    expect(classifyContributor(ACTBLUE_CONDUIT_ROW)).toBe("person");
  });

  it("falls back to the committee only when nobody is named", () => {
    const anonymous = {
      contributor_id: "C00401224",
      entity_type: "PAC",
      contributor_occupation: "CONDUIT TOTAL LISTED IN AGG. FIELD",
    };
    expect(conduitFallsBackToCommittee(anonymous)).toBe(true);
    expect(contributorKey(anonymous)).toBe("fec_committee:C00401224");
    expect(contributorName(anonymous)).toBe("FEC committee C00401224");
    // Without this the composite key would be "fec_contributor:||" and every
    // unnamed conduit row in the database would pile onto one junk entity.
  });

  it("gating on entity_type alone would not have caught it", () => {
    // Documents why the obvious fix was rejected: these rows are 'PAC'.
    expect(ACTBLUE_CONDUIT_ROW.entity_type).not.toBe("IND");
  });
});

describe("contributorKey", () => {
  it("uses the committee id for a genuine committee contributor", () => {
    expect(
      contributorKey({ contributor_id: "C00012345", entity_type: "PAC", contributor_name: "SOME PAC" }),
    ).toBe("fec_committee:C00012345");
  });

  it("never uses contributor_id as identity for an individual", () => {
    // An IND row carrying a contributor_id is carrying someone else's id.
    const k = contributorKey({
      contributor_id: "C00401224",
      entity_type: "IND",
      contributor_name: "SMITH, JANE",
      contributor_employer: "ACME",
      contributor_zip: "10001",
    });
    expect(k).toBe("fec_contributor:SMITH,_JANE|ACME|10001");
    expect(k).not.toContain("C00401224");
  });

  it("does not use contributor_id for an ORG either", () => {
    expect(
      contributorKey({ contributor_id: "C00401224", entity_type: "ORG", contributor_name: "ACME CORP" }),
    ).toBe("fec_contributor:ACME_CORP||");
  });

  it("falls back to the name composite when entity_type is absent", () => {
    // Safe direction: mint a per-name entity rather than collapse onto a committee.
    expect(contributorKey({ contributor_id: "C00401224", contributor_name: "MYSTERY" })).toBe(
      "fec_contributor:MYSTERY||",
    );
  });

  it("builds a name from first/last without emitting 'undefined'", () => {
    // The crypto-pacs copies used `first + " " + last`, which produced
    // "UNDEFINED UNDEFINED" keys when both were missing. Four copies of this
    // function had drifted apart; there are now two, and they match.
    expect(contributorKey({ contributor_first_name: "JANE", contributor_last_name: "SMITH" })).toBe(
      "fec_contributor:JANE_SMITH||",
    );
    expect(contributorKey({})).toBe("fec_contributor:||");
    expect(contributorKey({})).not.toContain("UNDEFINED");
  });
});

describe("classifyContributor", () => {
  it("maps FEC entity types", () => {
    expect(classifyContributor({ entity_type: "IND" })).toBe("person");
    for (const t of ["PAC", "PTY", "CCM", "COM"]) {
      expect(classifyContributor({ entity_type: t })).toBe("pac");
    }
    expect(classifyContributor({ entity_type: "ORG" })).toBe("organization");
  });
});

describe("upsertEntity metadata and name handling", () => {
  function stub(existingRow: Record<string, unknown> | null) {
    const updates: { fields: Record<string, unknown> }[] = [];
    const sb = {
      from() {
        return {
          select: () => ({
            filter: () => ({
              limit: async () => ({ data: existingRow ? [existingRow] : [], error: null }),
            }),
          }),
          update(fields: Record<string, unknown>) {
            return { eq: async () => { updates.push({ fields }); return { error: null }; } };
          },
          insert() {
            return {
              select: () => ({
                maybeSingle: async () => ({ data: { id: "new-id" }, error: null }),
                single: async () => ({ data: { id: "new-id" }, error: null }),
              }),
            };
          },
        };
      },
    };
    return { sb, updates };
  }

  it("merges metadata instead of replacing it", async () => {
    const existing = {
      id: "x", name: "Existing", type: "pac", sectors: [],
      metadata: { keep_me: "yes", employer: "OLD" },
    };
    const { sb, updates } = stub(existing);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await upsertEntity(sb as any, {
      name: "Existing", type: "pac", internal_key: "k", metadata: { employer: "NEW" },
    });
    const meta = updates[0].fields.metadata as Record<string, unknown>;
    // Wholesale replacement is what destroyed the quarantine flag and every
    // preserved original in the first place.
    expect(meta.keep_me).toBe("yes");
    expect(meta.employer).toBe("NEW");
  });

  it("preserveName keeps the existing name even when the incoming one is longer", async () => {
    const existing = { id: "x", name: "Actblue", type: "organization", sectors: [], metadata: {} };
    const { sb, updates } = stub(existing);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await upsertEntity(sb as any, {
      name: "FEC committee C00401224", // longer, so the length rule would take it
      preserveName: true,
      type: "pac",
      internal_key: "fec_committee:C00401224",
    });
    expect(updates[0].fields).not.toHaveProperty("name");
  });
});
