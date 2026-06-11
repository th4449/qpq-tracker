#!/usr/bin/env node

// scripts/cleanup/merge-conduit-duplicates.js
//
// Merges duplicate dark-money-conduit entities in production and fixes
// related metadata. Uses an EXPLICIT hard-coded merge list — no fuzzy
// auto-merging (credibility invariant: never guess which entities are
// the same organization).
//
// Merges (duplicate id → canonical id):
//   'Donors Trust'            3b663120 → 'DonorsTrust'        c944691e
//   'Donors Capital Fund Inc' 36c6ab06 → 'Donors Capital Fund' ad89a5f6
//     (the dupe carries the verified EIN 541934032 — copied to the
//      canonical before the merge)
//
// For each merge we repoint every table that references entities by FK
// (verified against production information_schema on 2026-06-10), merge
// the jsonb metadata/external_ids (canonical wins on conflicts, dupe
// fills gaps), then delete the duplicate row. Unique-constraint
// conflicts during repointing are resolved by deleting the conflicting
// duplicate row rather than failing.
//
// Also applies one-off metadata fixes (EINs verified against ProPublica
// Nonprofit Explorer on 2026-06-10):
//   Sixteen Thirty Fund  7015b9ad — set ein 264486735
//   Schwab Charitable    ddb1f088 — set ein 311640316, conduit_candidate,
//                                   conduit_category daf, drop trump_inc sector
//   DonorsTrust          c944691e — type think_tank → organization,
//                                   drop trump_inc sector
//
// Usage:
//   node scripts/cleanup/merge-conduit-duplicates.js --dry-run   # preview
//   node scripts/cleanup/merge-conduit-duplicates.js             # apply
//
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local.

const { supabase } = require("../ingest/_lib");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");

// ── Hard-coded merge list ───────────────────────────────────────────

const MERGES = [
  {
    label: "'Donors Trust' → 'DonorsTrust'",
    dupeId: "3b663120-f924-4455-a805-e1469f626b7b",
    canonId: "c944691e-a499-4ff3-82d4-5f761bfecdda",
  },
  {
    label: "'Donors Capital Fund Inc' → 'Donors Capital Fund'",
    dupeId: "36c6ab06-5a32-4681-bbac-008ff6fe9be9",
    canonId: "ad89a5f6-9f3d-4f46-87b5-d97bcd0c03e9",
    // Copy the dupe's verified EIN to the canonical FIRST so the
    // canonical row keeps the identifier after the dupe is deleted.
    copyEinToCanonical: "541934032",
  },
  {
    // Exact-EIN duplicate (both rows carry EIN 311640316): "Donor
    // Advised Charitable Giving" is Schwab Charitable Fund's renamed
    // legal entity (DAFgiving360) — created by the conduit seed on
    // 2026-06-08 under the ProPublica legal name while the canonical
    // "Schwab Charitable" row already existed.
    label: "'Donor Advised Charitable Giving' → 'Schwab Charitable'",
    dupeId: "3ab27558-123f-45ff-9791-8a8f1e68bcda",
    canonId: "ddb1f088-062a-479e-99f0-31ebebd4e86f",
  },
];

// Every table/column pair in production that references entities(id).
// Verified against information_schema 2026-06-10.
const REPOINT_TARGETS = [
  { table: "donations", column: "donor_id" },
  { table: "donations", column: "recipient_id" },
  { table: "relationships", column: "source_entity_id" },
  { table: "relationships", column: "target_entity_id" },
  { table: "entity_source_links", column: "entity_id" },
  { table: "votes", column: "member_entity_id" },
  { table: "election_results", column: "candidate_entity_id" },
  { table: "lobbying_filings", column: "registrant_entity_id" },
  { table: "lobbying_filings", column: "client_entity_id" },
  { table: "government_contracts", column: "recipient_id" },
  { table: "financial_transactions", column: "member_entity_id" },
  { table: "news_events", column: "entity_id" },
  { table: "stock_holdings", column: "member_entity_id" },
  { table: "stock_holdings", column: "company_entity_id" },
];

// ── Helpers ─────────────────────────────────────────────────────────

async function getEntity(id) {
  const { data, error } = await supabase
    .from("entities")
    .select("id, name, type, sectors, metadata, external_ids")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function countRefs(table, column, id) {
  const { count, error } = await supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq(column, id);
  if (error) {
    // Table or column missing — treat as zero but report
    return { count: null, error: error.message };
  }
  return { count: count || 0, error: null };
}

// Repoint rows in table.column from dupeId to canonId. On a
// unique-constraint conflict, fall back to row-by-row updates and
// DELETE the conflicting duplicate row instead of failing.
async function repoint(table, column, dupeId, canonId) {
  const { count } = await countRefs(table, column, dupeId);
  if (!count) return { moved: 0, deleted: 0 };

  if (DRY_RUN) {
    console.log(`    [dry-run] would repoint ${count} rows in ${table}.${column}`);
    return { moved: count, deleted: 0 };
  }

  // Try the bulk update first
  const { error: bulkErr } = await supabase
    .from(table)
    .update({ [column]: canonId })
    .eq(column, dupeId);

  if (!bulkErr) {
    console.log(`    Repointed ${count} rows in ${table}.${column}`);
    return { moved: count, deleted: 0 };
  }

  if (bulkErr.code !== "23505") throw new Error(`${table}.${column}: ${bulkErr.message}`);

  // Unique conflict — go row by row, deleting rows that would duplicate
  // an existing canonical row.
  console.log(`    Bulk repoint hit unique conflict in ${table}.${column} — resolving row by row...`);
  let moved = 0;
  let deleted = 0;
  // Page through ids to avoid loading huge sets at once
  for (;;) {
    const { data: rows, error: selErr } = await supabase
      .from(table)
      .select("id")
      .eq(column, dupeId)
      .limit(500);
    if (selErr) throw selErr;
    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      const { error: updErr } = await supabase
        .from(table)
        .update({ [column]: canonId })
        .eq("id", row.id);
      if (!updErr) {
        moved++;
      } else if (updErr.code === "23505") {
        // This row duplicates one the canonical already has — drop it
        const { error: delErr } = await supabase.from(table).delete().eq("id", row.id);
        if (delErr) throw delErr;
        deleted++;
      } else {
        throw new Error(`${table} row ${row.id}: ${updErr.message}`);
      }
    }
  }
  console.log(`    Repointed ${moved} rows, deleted ${deleted} conflicting duplicates in ${table}.${column}`);
  return { moved, deleted };
}

// After repointing, exact-duplicate relationship rows can remain (the
// dupe and canonical both recorded the same edge). Remove exact dupes:
// same source, target, type, description, and date — keep one.
async function dedupeRelationships(canonId) {
  const { data: rels, error } = await supabase
    .from("relationships")
    .select("id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, description, date")
    .or(`source_entity_id.eq.${canonId},target_entity_id.eq.${canonId}`);
  if (error) throw error;

  const seen = new Map();
  const toDelete = [];
  for (const r of rels || []) {
    const key = [r.source_entity_id, r.target_entity_id, r.target_outcome_id, r.relationship_type, r.description, r.date].join("|");
    if (seen.has(key)) toDelete.push(r.id);
    else seen.set(key, r.id);
  }

  if (toDelete.length === 0) return 0;
  if (DRY_RUN) {
    console.log(`    [dry-run] would delete ${toDelete.length} exact-duplicate relationship rows`);
    return toDelete.length;
  }
  const { error: delErr } = await supabase.from("relationships").delete().in("id", toDelete);
  if (delErr) throw delErr;
  console.log(`    Deleted ${toDelete.length} exact-duplicate relationship rows`);
  return toDelete.length;
}

// ── Merge logic ─────────────────────────────────────────────────────

async function runMerge(merge) {
  console.log(`\n━━ Merge: ${merge.label}`);
  const dupe = await getEntity(merge.dupeId);
  const canon = await getEntity(merge.canonId);

  if (!canon) {
    console.log(`  SKIP — canonical ${merge.canonId} not found`);
    return;
  }
  if (!dupe) {
    console.log(`  SKIP — duplicate ${merge.dupeId} not found (already merged?)`);
    return;
  }
  console.log(`  Duplicate: "${dupe.name}" (${dupe.type})  ${dupe.id}`);
  console.log(`  Canonical: "${canon.name}" (${canon.type})  ${canon.id}`);

  // Before state
  console.log("  Reference counts on duplicate (before):");
  for (const t of REPOINT_TARGETS) {
    const { count, error } = await countRefs(t.table, t.column, dupe.id);
    if (error) console.log(`    ${t.table}.${t.column}: ERROR ${error}`);
    else if (count > 0) console.log(`    ${t.table}.${t.column}: ${count}`);
  }

  // Step 0: copy verified EIN to canonical first if requested
  if (merge.copyEinToCanonical) {
    const ein = merge.copyEinToCanonical;
    console.log(`  Copying EIN ${ein} to canonical external_ids.ein and metadata.ein`);
    if (!DRY_RUN) {
      const { error } = await supabase.from("entities").update({
        external_ids: { ...(canon.external_ids || {}), ein },
        metadata: { ...(canon.metadata || {}), ein },
      }).eq("id", canon.id);
      if (error) throw error;
    }
  }

  // Step 1: repoint all FK references
  for (const t of REPOINT_TARGETS) {
    await repoint(t.table, t.column, dupe.id, canon.id);
  }

  // Step 2: dedupe relationship rows that became exact duplicates
  await dedupeRelationships(canon.id);

  // Step 3: merge jsonb — canonical wins on conflicts, dupe fills gaps.
  // (spread dupe first so canonical keys overwrite)
  const canonAfter = DRY_RUN ? canon : await getEntity(canon.id);
  const mergedMeta = { ...(dupe.metadata || {}), ...(canonAfter.metadata || {}) };
  const mergedExt = { ...(dupe.external_ids || {}), ...(canonAfter.external_ids || {}) };
  if (DRY_RUN) {
    console.log("  [dry-run] would merge metadata/external_ids into canonical (canonical wins)");
  } else {
    const { error } = await supabase.from("entities").update({
      metadata: mergedMeta,
      external_ids: mergedExt,
    }).eq("id", canon.id);
    if (error) throw error;
    console.log("  Merged metadata/external_ids into canonical");
  }

  // Step 4: delete the duplicate entity
  if (DRY_RUN) {
    console.log(`  [dry-run] would delete duplicate entity ${dupe.id}`);
  } else {
    const { error } = await supabase.from("entities").delete().eq("id", dupe.id);
    if (error) throw new Error(`Deleting duplicate ${dupe.id}: ${error.message}`);
    console.log(`  Deleted duplicate entity ${dupe.id}`);
  }
}

// ── One-off metadata fixes ──────────────────────────────────────────

async function applyFixes() {
  console.log("\n━━ One-off fixes");

  // Sixteen Thirty Fund — EIN verified via ProPublica 2026-06-10
  await fixEntity("7015b9ad-e856-47c2-b3c7-90d98a42449b", "Sixteen Thirty Fund", (e) => ({
    external_ids: { ...(e.external_ids || {}), ein: "264486735" },
    metadata: { ...(e.metadata || {}), ein: "264486735" },
  }));

  // Schwab Charitable — EIN verified via ProPublica 2026-06-10
  // (ProPublica name "Donor Advised Charitable Giving" is the renamed
  // Schwab Charitable Fund legal entity / DAFgiving360). Also tag as a
  // DAF conduit candidate and drop the bogus trump_inc sector tag.
  await fixEntity("ddb1f088-062a-479e-99f0-31ebebd4e86f", "Schwab Charitable", (e) => ({
    external_ids: { ...(e.external_ids || {}), ein: "311640316" },
    metadata: {
      ...(e.metadata || {}),
      ein: "311640316",
      conduit_candidate: "true",
      conduit_category: "daf",
    },
    sectors: (e.sectors || []).filter((s) => s !== "trump_inc"),
  }));

  // Mis-tagged entities created by seed runs: wrong suspected EINs and
  // wrong fuzzy name-search matches caused UNRELATED orgs to carry
  // conduit tags and DESCRIPTIONS belonging to other organizations.
  // All verified individually against ProPublica, June 2026.
  const stripConduitTags = (e) => {
    const meta = { ...(e.metadata || {}) };
    for (const k of ["dark_money_conduit", "conduit_category", "conduit_tier", "conduit_candidate", "ein_source", "entity_source"]) {
      delete meta[k];
    }
    return { metadata: meta, description: null };
  };
  // Wrong-EIN creations (entity name + EIN are real, description/tags wrong)
  await fixEntity("93c55888-4d6b-4d28-bd02-5a43e6074aa1", "Informed Consent Action Network (mis-tagged as Stand Together Trust)", stripConduitTags);
  await fixEntity("2515795b-5cb9-4038-ac23-2fa474ec0e71", "Matilda R Wilson Fund (mis-tagged as DeVos Foundation)", stripConduitTags);
  // Wrong name-search tag on pre-existing entities (tags only — their
  // own descriptions were never overwritten, so keep descriptions)
  const stripTagsKeepDescription = (e) => {
    const upd = stripConduitTags(e);
    delete upd.description;
    return upd;
  };
  await fixEntity("ecd0f321-d324-4185-a093-ea9d5fba8ec0", "Bradley Foundation, Ramona CA (not Lynde & Harry Bradley Fdn)", stripTagsKeepDescription);
  await fixEntity("256cb2f2-4567-4d17-bd9d-d2273baf7e26", "Mercer Family Foundation, Waltham MA (not the Robert Mercer fdn)", stripTagsKeepDescription);

  // Entities CREATED by seed runs under a wrong identity: real orgs,
  // but our rows carry another organization's description and tags.
  // Delete them if nothing references them; otherwise strip tags.
  const wrongCreations = [
    ["17ece322-551d-47dd-b49e-8f42e9a59743", "Stand Together (Bonney Lake WA — not Koch network)"],
    ["09aaea8b-d32b-475c-b186-8800f486336b", "Daniel & Pamella Devos Foundation (not Richard & Helen DeVos Fdn)"],
    ["26938e06-711c-4a65-9a9d-ad0216bf2449", "David V Uihlein Foundation (not Ed Uihlein Family Fdn)"],
    ["f8fadd60-7d99-42f8-8484-cbb67dad7f2b", "Milt Olin Foundation (not John M Olin Fdn)"],
    ["482771f2-3df4-44de-9bb1-59ac5fd9628d", "Freedom School Partners Inc (not Freedom Partners Chamber)"],
  ];
  for (const [id, label] of wrongCreations) {
    await deleteIfUnreferenced(id, label, stripConduitTags);
  }

  // DonorsTrust — it is a donor-advised fund sponsor, not a think tank.
  // 'organization' is in the entities type CHECK constraint (verified).
  // Also drop the bogus trump_inc sector tag.
  await fixEntity("c944691e-a499-4ff3-82d4-5f761bfecdda", "DonorsTrust", (e) => ({
    type: "organization",
    sectors: (e.sectors || []).filter((s) => s !== "trump_inc"),
  }));
}

// Delete an entity only if NOTHING references it; otherwise fall back
// to stripping its wrong tags/description.
async function deleteIfUnreferenced(id, label, stripFn) {
  const e = await getEntity(id);
  if (!e) {
    console.log(`  SKIP — ${label}: entity ${id} not found (already cleaned?)`);
    return;
  }
  let totalRefs = 0;
  for (const t of REPOINT_TARGETS) {
    const { count } = await countRefs(t.table, t.column, id);
    totalRefs += count || 0;
  }
  if (totalRefs === 0) {
    console.log(`  Delete "${e.name}" (${id.slice(0, 8)}...) — ${label} — 0 references`);
    if (!DRY_RUN) {
      const { error } = await supabase.from("entities").delete().eq("id", id);
      if (error) throw new Error(`Deleting ${id}: ${error.message}`);
      console.log("    Deleted");
    }
  } else {
    console.log(`  "${e.name}" (${id.slice(0, 8)}...) has ${totalRefs} references — stripping wrong tags/description instead of deleting`);
    await fixEntity(id, label, stripFn);
  }
}

async function fixEntity(id, expectName, buildUpdate) {
  const e = await getEntity(id);
  if (!e) {
    console.log(`  SKIP fix — entity ${id} (${expectName}) not found`);
    return;
  }
  const update = buildUpdate(e);
  console.log(`  Fix "${e.name}" (${id.slice(0, 8)}...): ${Object.keys(update).join(", ")}`);
  if (DRY_RUN) {
    console.log(`    [dry-run] ${JSON.stringify(update).slice(0, 200)}`);
    return;
  }
  const { error } = await supabase.from("entities").update(update).eq("id", id);
  if (error) throw new Error(`Fix ${expectName}: ${error.message}`);
  console.log("    Applied");
}

// ── Entry point ─────────────────────────────────────────────────────

async function main() {
  console.log("Merge conduit duplicates" + (DRY_RUN ? " — DRY RUN (no writes)" : ""));
  console.log(`Started: ${new Date().toISOString()}`);

  for (const merge of MERGES) {
    await runMerge(merge);
  }

  await applyFixes();

  // After state
  console.log("\n━━ After state");
  for (const merge of MERGES) {
    const dupe = await getEntity(merge.dupeId);
    const canon = await getEntity(merge.canonId);
    console.log(`  ${merge.label}`);
    console.log(`    duplicate row: ${dupe ? "STILL EXISTS" : "deleted"}`);
    if (canon) {
      console.log(`    canonical: "${canon.name}" type=${canon.type} ein=${(canon.external_ids || {}).ein || "none"} sectors=${JSON.stringify(canon.sectors)}`);
    }
  }
  for (const id of ["7015b9ad-e856-47c2-b3c7-90d98a42449b", "ddb1f088-062a-479e-99f0-31ebebd4e86f"]) {
    const e = await getEntity(id);
    if (e) console.log(`  "${e.name}": ein=${(e.external_ids || {}).ein || "none"} conduit_category=${(e.metadata || {}).conduit_category || "-"} sectors=${JSON.stringify(e.sectors)}`);
  }

  console.log(`\nDone: ${new Date().toISOString()}${DRY_RUN ? " (dry run — nothing written)" : ""}`);
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
