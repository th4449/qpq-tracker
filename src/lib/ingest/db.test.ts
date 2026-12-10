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
 *   from("entities").select(...).contains(...).limit(1) -> alias lookup
 *   from("entities").update(fields).eq("id", id)        -> update
 *   from("entities").insert(fields).select("id").maybeSingle() -> insert
 */
function makeStub(
  existingRow: Record<string, unknown> | null,
  aliasRow: Record<string, unknown> | null = null,
) {
  const updates: UpdateCall[] = [];
  const inserts: Record<string, unknown>[] = [];

  const sb = {
    from() {
      return {
        select() {
          // Both lookups (by FEC committee id via .or(), by internal_key via
          // .filter()) resolve to the same stubbed row.
          const rows = async () => ({ data: existingRow ? [existingRow] : [], error: null });
          return {
            or() {
              return { order: () => ({ limit: rows }), limit: rows };
            },
            filter() {
              return { limit: rows };
            },
            // internal_key_aliases lookup (migration 149)
            contains() {
              return {
                limit: async () => ({ data: aliasRow ? [aliasRow] : [], error: null }),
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

  it("keeps ids another source attached instead of replacing external_ids", async () => {
    const member = {
      id: "member-uuid",
      name: "John Smith",
      type: "person",
      sectors: [],
      metadata: {},
      external_ids: { bioguide: "S000000", internal_key: INCOMING.internal_key },
    };
    const { sb, updates } = makeStub(member);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await upsertEntity(sb as any, INCOMING);
    expect(updates).toHaveLength(1);
    expect(updates[0].fields.external_ids).toEqual({
      bioguide: "S000000",
      internal_key: INCOMING.internal_key,
    });
  });
});

// ---------------------------------------------------------------------------
// (lower(name), type) uniqueness
//
// entities_name_type_unique made a second spelling of a name an error. The
// insert path learned to resolve to the row that owns the spelling; the update
// path did not, so a longer incoming spelling that matched another row's name
// killed every fec_* and fara_filings cron run from 2026-06-01 to 2026-09-07
// (cron_log: "duplicate key value violates unique constraint
// entities_name_type_unique").
// ---------------------------------------------------------------------------
describe("upsertEntity name/type uniqueness", () => {
  it("keeps the row's own name and type when the incoming spelling collides", async () => {
    const existing = { id: "row-1", name: "ACME", type: "organization", sectors: [], metadata: { a: 1 } };
    const updates: Record<string, unknown>[] = [];
    const sb = {
      from() {
        return {
          select() {
            return {
              filter() {
                return { limit: async () => ({ data: [existing], error: null }) };
              },
              contains() {
                return { limit: async () => ({ data: [], error: null }) };
              },
            };
          },
          update(fields: Record<string, unknown>) {
            return {
              eq: async () => {
                updates.push({ ...fields });
                // The first attempt carries the colliding name; refuse it.
                return {
                  error: updates.length === 1 ? { code: "23505", message: "duplicate key" } : null,
                };
              },
            };
          },
        };
      },
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const id = await upsertEntity(sb as any, {
      name: "ACME INC",
      type: "organization",
      internal_key: "lda_client:ACME",
      metadata: { b: 2 },
    });

    expect(id).toBe("row-1");
    expect(updates).toHaveLength(2);
    expect(updates[0].name).toBe("ACME INC");
    expect(updates[1].name).toBeUndefined();
    expect(updates[1].type).toBeUndefined();
    expect(updates[1].metadata).toEqual({ a: 1, b: 2 });
  });

  it("resolves an insert collision to the row that owns the spelling, as a literal", async () => {
    const ilikeArgs: string[] = [];
    const sb = {
      from() {
        return {
          select() {
            return {
              // FEC-committee-id lookup (either key convention), tried first
              or() {
                const none = async () => ({ data: [], error: null });
                return { order: () => ({ limit: none }), limit: none };
              },
              filter() {
                return { limit: async () => ({ data: [], error: null }) };
              },
              contains() {
                return { limit: async () => ({ data: [], error: null }) };
              },
              eq() {
                return {
                  ilike(_col: string, pattern: string) {
                    ilikeArgs.push(pattern);
                    return { limit: async () => ({ data: [{ id: "owner-1" }], error: null }) };
                  },
                };
              },
            };
          },
          insert() {
            return {
              select: () => ({
                single: async () => ({
                  data: null,
                  error: { code: "23505", message: "duplicate key" },
                }),
              }),
            };
          },
        };
      },
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const id = await upsertEntity(sb as any, {
      name: "100% PAC_A",
      type: "pac",
      internal_key: "fec_committee:C1",
    });

    expect(id).toBe("owner-1");
    expect(ilikeArgs[0]).toBe("100\\% PAC\\_A");
  });
});

// ---------------------------------------------------------------------------
// Merged-duplicate aliases
//
// Migration 149 merged 56K person rows that were spelling variants of one
// name. A merged row's internal_key is kept on the survivor as
// external_ids.internal_key_aliases so the weekly FEC cron resolves to the
// survivor. Before this, every dedup pass was undone by the next ingest: the
// key missed, a fresh row was inserted, and "ANDREESSEN, MARC LOWELL MR."
// came back with zero donations.
// ---------------------------------------------------------------------------
describe("upsertEntity internal_key_aliases", () => {
  it("resolves a merged key to the survivor and keeps the survivor's own key", async () => {
    const survivor = {
      id: "survivor-uuid",
      name: "Marc Andreessen",
      type: "person",
      sectors: [],
      metadata: {},
      external_ids: {
        internal_key: "fec_contributor:ANDREESSEN,_MARC|AH_CAPITAL_MANAGEMENT_LLC|94025",
        internal_key_aliases: ["fec_contributor:ANDREESSEN,_MARC_LOWELL|ANDREESSEN_HOROWITZ|940257022"],
      },
    };
    const { sb, updates, inserts } = makeStub(null, survivor);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const id = await upsertEntity(sb as any, {
      name: "Marc Lowell Andreessen",
      type: "person",
      internal_key: "fec_contributor:ANDREESSEN,_MARC_LOWELL|ANDREESSEN_HOROWITZ|940257022",
      metadata: { state: "CA" },
    });

    expect(id).toBe(survivor.id);
    expect(inserts).toHaveLength(0);
    expect(updates).toHaveLength(1);
    // Own key kept; the caller's key is already the alias.
    expect(updates[0].fields.external_ids).toEqual(survivor.external_ids);
    // A longer variant never renames the survivor through an alias match.
    expect(updates[0].fields.name).toBeUndefined();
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
            or: () => ({
              order: () => ({
                limit: async () => ({ data: existingRow ? [existingRow] : [], error: null }),
              }),
            }),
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

// ---------------------------------------------------------------------------
// 2026-09-23 PAC dedup: an FEC committee is identified by its committee ID.
// upsertEntity must find an existing row by fec_committee_id (either key
// convention) before it ever considers inserting, and must merge
// external_ids instead of replacing them.
// ---------------------------------------------------------------------------
import { fecCommitteeIdFrom, mergeExternalIds } from "./db";

function makeTwoLookupStub(byFecRow: Record<string, unknown> | null, byKeyRow: Record<string, unknown> | null) {
  const updates: UpdateCall[] = [];
  const inserts: Record<string, unknown>[] = [];
  const lookups: string[] = [];
  const chain = (rows: Record<string, unknown>[]) => ({
    order: () => ({ limit: async () => ({ data: rows, error: null }) }),
    limit: async () => ({ data: rows, error: null }),
  });
  const sb = {
    from() {
      return {
        select() {
          return {
            or(expr: string) { lookups.push(`or:${expr}`); return chain(byFecRow ? [byFecRow] : []); },
            filter(col: string) { lookups.push(`filter:${col}`); return chain(byKeyRow ? [byKeyRow] : []); },
            // internal_key_aliases lookup (migration 149), tried last
            contains(col: string) { lookups.push(`contains:${col}`); return chain([]); },
          };
        },
        update(fields: Record<string, unknown>) {
          return { eq: async (_c: string, id: string) => { updates.push({ fields, id }); return { error: null }; } };
        },
        insert(fields: Record<string, unknown>) {
          inserts.push(fields);
          return { select: () => ({ single: async () => ({ data: { id: "new-id" }, error: null }), maybeSingle: async () => ({ data: { id: "new-id" }, error: null }) }) };
        },
      };
    },
  };
  return { sb, updates, inserts, lookups };
}

describe("upsertEntity matches an FEC committee on its ID before anything else", () => {
  it("adopts a curated row that carries the same fec_committee_id under a different internal_key", async () => {
    const curated = {
      id: "curated-id", name: "Goldman Sachs PAC", type: "pac", sectors: ["finance_banking"],
      metadata: {}, external_ids: { internal_key: "pac_goldman", fec_committee_id: "C00350744" },
    };
    const { sb, updates, inserts, lookups } = makeTwoLookupStub(curated, null);
    const id = await upsertEntity(sb as never, {
      name: "THE GOLDMAN SACHS GROUP, INC. POLITICAL ACTION COMMITTEE", type: "pac",
      internal_key: "fec_committee:C00350744", external_ids: { fec_committee_id: "C00350744" },
    });
    expect(id).toBe("curated-id");
    expect(inserts).toEqual([]);
    expect(lookups[0]).toMatch(/^or:external_ids->>fec_committee_id\.eq\.C00350744/);
    const ext = updates[0].fields.external_ids as Record<string, unknown>;
    expect(ext.internal_key).toBe("pac_goldman");
    expect(ext.fec_committee_id).toBe("C00350744");
    expect(ext.internal_key_aliases).toEqual(["fec_committee:C00350744"]);
  });

  it("falls back to internal_key when no row carries the ID, and inserts only when neither matches", async () => {
    const { sb, inserts, lookups } = makeTwoLookupStub(null, null);
    const id = await upsertEntity(sb as never, {
      name: "NEW PAC", type: "pac", internal_key: "fec_committee:C00000001",
    });
    expect(id).toBe("new-id");
    expect(lookups).toEqual([
      "or:external_ids->>fec_committee_id.eq.C00000001,external_ids->>internal_key.eq.fec_committee:C00000001",
      "filter:external_ids->>internal_key",
      "contains:external_ids",
    ]);
    expect(inserts).toHaveLength(1);
  });

  it("derives the committee ID from either key convention", () => {
    expect(fecCommitteeIdFrom({ fec_committee_id: "C00350744" })).toBe("C00350744");
    expect(fecCommitteeIdFrom({ internal_key: "fec_committee:C00350744" })).toBe("C00350744");
    expect(fecCommitteeIdFrom({ internal_key: "pac_goldman" })).toBeNull();
  });

  it("merging external_ids never drops a verified fec_committee_id", () => {
    const merged = mergeExternalIds(
      { internal_key: "pac_goldman", fec_committee_id: "C00350744" },
      { internal_key: "pac_goldman" },
    );
    expect(merged).toEqual({ internal_key: "pac_goldman", fec_committee_id: "C00350744" });
  });
});

// ---------------------------------------------------------------------------
// One filed line, one row.
//
// The weekly loaders once stored the same Fairshake lines under COINBASE INC,
// COINBASE and Coinbase, Inc., because the repeat check looked at one donor
// record only, and it read "two rows match" as "nothing stored".
// ---------------------------------------------------------------------------

/**
 * Stub of the surface donationAlreadyStored uses:
 *   from("donations").select("id").eq(...).eq(...).is(...).limit(1)
 * `answer` is given every filter the lookup applied and returns its rows.
 */
function makeDonationsStub(
  answer: (filters: Record<string, unknown>) => { data: unknown[] | null; error: unknown },
) {
  const lookups: Record<string, unknown>[] = [];
  const sb = {
    from(table: string) {
      expect(table).toBe("donations");
      const filters: Record<string, unknown> = {};
      const chain = {
        select() {
          return chain;
        },
        eq(col: string, val: unknown) {
          filters[col] = val;
          return chain;
        },
        is(col: string, val: unknown) {
          filters[col] = val;
          return chain;
        },
        limit() {
          lookups.push(filters);
          return Promise.resolve(answer(filters));
        },
      };
      return chain;
    },
  };
  return { sb, lookups };
}

const LINE = {
  lineId: "4021420241824800114",
  donorId: "donor-1",
  recipientId: "recipient-1",
  date: "2024-01-31",
  amount: 15000000,
};

describe("donationAlreadyStored", () => {
  it("finds a line stored under another donor record by its FEC line id", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb, lookups } = makeDonationsStub((f) =>
      f["metadata->>fec_sub_id"] === LINE.lineId ? { data: [{ id: "other" }], error: null } : { data: [], error: null },
    );
    expect(await donationAlreadyStored(sb, LINE)).toBe(true);
    // Answered by the line id alone; the donor record is never consulted.
    expect(lookups).toHaveLength(1);
    expect(lookups[0]).not.toHaveProperty("donor_id");
  });

  it("finds a line whose id was read back onto an early row", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb } = makeDonationsStub((f) =>
      f["metadata->>fec_line_id_read"] === LINE.lineId ? { data: [{ id: "early" }], error: null } : { data: [], error: null },
    );
    expect(await donationAlreadyStored(sb, LINE)).toBe(true);
  });

  it("falls back to donor, recipient, day and amount when no row carries the line id", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb, lookups } = makeDonationsStub((f) =>
      f.donor_id === LINE.donorId ? { data: [{ id: "same-tuple" }], error: null } : { data: [], error: null },
    );
    expect(await donationAlreadyStored(sb, LINE)).toBe(true);
    expect(lookups[2]).toEqual({
      donor_id: LINE.donorId,
      recipient_id: LINE.recipientId,
      amount: LINE.amount,
      date: LINE.date,
    });
  });

  it("answers false only when every lookup comes back empty", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb, lookups } = makeDonationsStub(() => ({ data: [], error: null }));
    expect(await donationAlreadyStored(sb, LINE)).toBe(false);
    expect(lookups).toHaveLength(3);
  });

  it("treats a failed lookup as stored, so nothing is added on a failed check", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb } = makeDonationsStub(() => ({ data: null, error: { message: "timeout" } }));
    expect(await donationAlreadyStored(sb, LINE)).toBe(true);
  });

  it("adds a second identical gift whose stored twin carries a different line id", async () => {
    const { donationAlreadyStored } = await import("./db");
    // The tuple lookup finds a row; the follow-up for rows with no line id
    // (it filters metadata->>fec_sub_id with is(null)) finds none.
    const { sb } = makeDonationsStub((f) =>
      f.donor_id === LINE.donorId && !("metadata->>fec_sub_id" in f)
        ? { data: [{ id: "twin-with-own-line-id" }], error: null }
        : { data: [], error: null },
    );
    expect(await donationAlreadyStored(sb, LINE)).toBe(false);
  });

  it("still matches an amended re-filing by its transaction id when the line id changed", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb } = makeDonationsStub((f) => {
      if (f["metadata->>fec_transaction_id"] === "SA11AI.9") return { data: [{ id: "original" }], error: null };
      if (f.donor_id === LINE.donorId && !("metadata->>fec_sub_id" in f)) return { data: [{ id: "original" }], error: null };
      return { data: [], error: null };
    });
    expect(await donationAlreadyStored(sb, { ...LINE, transactionId: "SA11AI.9" })).toBe(true);
  });

  it("skips the line id lookups when the FEC row has no id, and matches a null date with is()", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb, lookups } = makeDonationsStub(() => ({ data: [], error: null }));
    expect(await donationAlreadyStored(sb, { ...LINE, lineId: null, date: null })).toBe(false);
    expect(lookups).toHaveLength(1);
    expect(lookups[0].date).toBeNull();
  });
});

describe("donationAlreadyStored on a second record, and lineIdStored", () => {
  it("finds the gift on the member's own record when asked about the committee's", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb } = makeDonationsStub((f) =>
      f.recipient_id === "member-1" && f.donor_id === LINE.donorId ? { data: [{ id: "on-member" }], error: null } : { data: [], error: null },
    );
    expect(await donationAlreadyStored(sb, { ...LINE, otherRecipientIds: ["member-1"] })).toBe(true);
    expect(await donationAlreadyStored(sb, LINE)).toBe(false);
  });

  it("finds the gift under another donor record by its FEC transaction id, day and amount", async () => {
    const { donationAlreadyStored } = await import("./db");
    const { sb } = makeDonationsStub((f) =>
      f["metadata->>fec_transaction_id"] === "SA11AI.77" && f.recipient_id === "member-1"
        ? { data: [{ id: "other-donor" }], error: null }
        : { data: [], error: null },
    );
    expect(
      await donationAlreadyStored(sb, { ...LINE, otherRecipientIds: ["member-1"], transactionId: "SA11AI.77" }),
    ).toBe(true);
    expect(
      await donationAlreadyStored(sb, { ...LINE, otherRecipientIds: ["member-1"], transactionId: "SA11AI.78" }),
    ).toBe(false);
  });

  it("answers by line id alone before any donor record exists", async () => {
    const { lineIdStored } = await import("./db");
    const hit = makeDonationsStub((f) =>
      f["metadata->>fec_line_id_read"] === "42" ? { data: [{ id: "x" }], error: null } : { data: [], error: null },
    );
    expect(await lineIdStored(hit.sb, "42")).toBe(true);
    expect(await lineIdStored(hit.sb, "43")).toBe(false);
    expect(await lineIdStored(hit.sb, null)).toBe(false);
    const failed = makeDonationsStub(() => ({ data: null, error: { message: "timeout" } }));
    expect(await lineIdStored(failed.sb, "42")).toBe(true);
  });
});

describe("line helpers for the weekly loaders", () => {
  it("reads the FEC line id as text", async () => {
    const { fecLineId } = await import("./db");
    expect(fecLineId({ sub_id: 12345 })).toBe("12345");
    expect(fecLineId({ sub_id: "4062620241962823148" })).toBe("4062620241962823148");
    expect(fecLineId({ sub_id: "" })).toBeNull();
    expect(fecLineId({})).toBeNull();
  });

  it("recognises a memo item", async () => {
    const { isMemoLine } = await import("./db");
    expect(isMemoLine({ memo_code: "X" })).toBe(true);
    expect(isMemoLine({ memo_code: "x " })).toBe(true);
    expect(isMemoLine({ memo_code: null })).toBe(false);
    expect(isMemoLine({})).toBe(false);
  });

  it("stores the line id under the key the cleanup checks read", async () => {
    const { lineDetailsFor } = await import("./db");
    const d = lineDetailsFor({ sub_id: "4050220241921353515", image_number: "202404159627807980", line_number: "11C", entity_type: "PAC" });
    expect(d.fec_line_id_read).toBe("4050220241921353515");
    expect(d.fec_image_number).toBe("202404159627807980");
    expect(d.fec_line_number).toBe("11C");
    expect(lineDetailsFor({})).toEqual({});
  });
});
