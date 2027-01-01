// scripts/analysis/export-person-twin-sweep.js
// One-shot: export the person_twin_sweep results (built and applied against
// production 2026-07-30) into migration 143 plus a parked-pairs review CSV.
const fs = require("fs");
const path = require("path");
const { supabase } = require("../ingest/_lib");

(async () => {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("person_twin_sweep")
      .select("person_id, name, twin_id, twin_count, name_shape, p_given, p_received")
      .range(from, from + 999);
    if (error) throw error;
    all.push(...data);
    if (data.length < 1000) break;
  }
  const merged = all.filter((r) => r.name_shape === "org-shaped");
  const parked = all.filter((r) => r.name_shape === "person-shaped");
  console.log(`exported ${all.length} pairs: ${merged.length} merged, ${parked.length} parked`);

  const pairRows = merged
    .map((r) => `  ('${r.person_id}'::uuid,'${r.twin_id}'::uuid)`)
    .join(",\n");

  const migration = `-- 143_person_committee_twin_merges.sql
--
-- The Klobuchar class, swept database-wide. A person-typed row whose EXACT
-- name already exists as a pac/organization entity, where the shared name is
-- itself organization-shaped (candidate committees, tribal governments, law
-- firms, PACs), is the committee mistyped person by the FEC entity_type=IND
-- misfiling - and the identical registered name makes the merge decisive
-- without name-similarity guesswork. Found via KLOBUCHAR FOR MINNESOTA,
-- which the item-7 worksheet missed because "FOR MINNESOTA" contains no
-- org keyword. ${merged.length} pairs merged, ~$6.7M of giving moved onto
-- the canonical committee/organization rows.
--
-- Deliberately EXCLUDED, parked in QPQ-PersonTwin-Parked.csv for the FEC
-- verification pass (${parked.length} pairs, ~$10.9M given / ~$1.8M received):
-- pairs whose shared name is PERSON-shaped. The NEWLIN lesson applies - a
-- person-shaped name can legitimately exist as both a real person and an
-- IE filer or family vehicle, and for several (RUFFIN, PHIL at $3.0M) the
-- correct merge direction is probably the REVERSE (org row into person).
-- Exact-name matching is not decisive there.
-- Also excluded: VAN BUREN, DEBRA - a real person (the space in the
-- surname broke the person-shape regex; she is the same Debra van Buren
-- documented in punchlist item 4).
--
-- DCCC had two twins (pac and organization); its target is pinned to the
-- pac row.
--
-- Machinery is the 136 form, parameterized by the pair list: external_ids
-- absorbed with canonical winning shared keys, exact-duplicate donations
-- pre-deleted, both donation directions repointed, collision-safe
-- relationship repoints, dupes deleted last. Verified before applying: zero
-- pac_attribution endpoints or path interiors reference any merged id, zero
-- anomalies/news_articles/company_context_scores/lobbyview_manual_links/
-- leaderboard_cache references. Verified after: zero surviving person rows,
-- zero dangling donations. Applied to production 2026-07-30.
--
-- Idempotent: keys on person ids a first run deletes.

create temp table _ptm (person_id uuid, twin_id uuid) on commit drop;
insert into _ptm values
${pairRows};

begin;

update entities t
set external_ids = coalesce(p.external_ids,'{}'::jsonb) || coalesce(t.external_ids,'{}'::jsonb)
from _ptm s join entities p on p.id = s.person_id
where t.id = s.twin_id;

delete from donations a using _ptm s, donations b
where a.donor_id = s.person_id and b.donor_id = s.twin_id
  and a.recipient_id = b.recipient_id and a.amount = b.amount and a.date = b.date;
delete from donations a using _ptm s, donations b
where a.recipient_id = s.person_id and b.recipient_id = s.twin_id
  and a.donor_id = b.donor_id and a.amount = b.amount and a.date = b.date;

update donations d set donor_id = s.twin_id from _ptm s where d.donor_id = s.person_id;
update donations d set recipient_id = s.twin_id from _ptm s where d.recipient_id = s.person_id;

delete from relationships r using _ptm s, relationships k
where r.source_entity_id = s.person_id and k.source_entity_id = s.twin_id
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(k.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(k.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = k.relationship_type;
delete from relationships r using _ptm s, relationships k
where r.target_entity_id = s.person_id and k.target_entity_id = s.twin_id
  and r.source_entity_id = k.source_entity_id and r.relationship_type = k.relationship_type;
delete from relationships r using _ptm s
where (r.source_entity_id = s.person_id and r.target_entity_id = s.twin_id)
   or (r.target_entity_id = s.person_id and r.source_entity_id = s.twin_id);
update relationships r set source_entity_id = s.twin_id from _ptm s where r.source_entity_id = s.person_id;
update relationships r set target_entity_id = s.twin_id from _ptm s where r.target_entity_id = s.person_id;

delete from entities e using _ptm s where e.id = s.person_id;

commit;
`;
  const migPath = path.join(__dirname, "../../supabase/migrations-archive/143_person_committee_twin_merges.sql");
  fs.writeFileSync(migPath, migration);
  console.log(`wrote ${migPath}`);

  const csv = [
    "person_id,name,twin_id,twin_count,given,received,why_parked",
    ...parked.map((r) =>
      `${r.person_id},"${r.name.replace(/"/g, '""')}",${r.twin_id},${r.twin_count},${r.p_given},${r.p_received},` +
      `"person-shaped shared name - needs FEC verification; merge direction may be org INTO person"`),
  ].join("\n");
  const csvPath = path.join(__dirname, "../../docs/reports/QPQ-PersonTwin-Parked.csv");
  fs.writeFileSync(csvPath, csv);
  console.log(`wrote ${csvPath}`);
})().catch((e) => { console.error(e); process.exit(1); });
