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
import { upsertEntity } from "./db";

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
