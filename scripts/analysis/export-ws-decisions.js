// scripts/analysis/export-ws-decisions.js
// One-shot: export the ws_decisions classification (built and applied against
// production 2026-07-30) into migration 142 and fold the decisions back into
// docs/reports/QPQ-OrgShaped-Person-Review.csv. See the migration header for
// the decision policy.
const fs = require("fs");
const path = require("path");
const { supabase } = require("../ingest/_lib");

(async () => {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("ws_decisions")
      .select("id, name, decision")
      .range(from, from + 999);
    if (error) throw error;
    all.push(...data);
    if (data.length < 1000) break;
  }
  console.log(`exported ${all.length} decisions`);

  const bucket = (d) => all.filter((r) => r.decision === d).map((r) => `'${r.id}'`);
  const pacIds = bucket("retype-pac");
  const orgIds = bucket("retype-org");
  const personIds = bucket("person-keep");

  const list = (ids) => ids.join(",\n  ");
  const migration = `-- 142_worksheet_remainder_retypes.sql
--
-- Punchlist item 7's remainder: the ${all.length} rows of
-- docs/reports/QPQ-OrgShaped-Person-Review.csv not resolved by migrations
-- 124/133/136/137/138. Classified 2026-07-30 and applied to production the
-- same day; this file is the durable record.
--
-- THE DECISIVE FACT: none of the remaining rows had an exact lower(name)
-- twin among pac/organization entities - migration 124 had already consumed
-- every exact-twin case. So there are NO merges here, only retypes, which
-- cannot move money onto the wrong legal entity (the NEA trap needs a merge
-- to happen). Rows are committee- or organization-NAMED entities mistyped
-- person by the FEC entity_type=IND misfiling documented in migration 138.
--
-- Decision policy, in order:
--   1. Entity gone (resolved by a later migration) - skip. 4 rows.
--   2. Exact pac/organization twin exists - would be a merge; ZERO rows hit
--      this (see above).
--   3. Name is person-shaped (LAST, FIRST or First Last) AND contains no hard
--      organization token - it is a REAL PERSON whose surname tripped the
--      org-keyword sweep (the Lodge and League families). Kept as person,
--      stamped org_shape_reviewed. 24 rows, $0.11M.
--   4. Name carries committee tokens (PAC, COMMITTEE, VICTORY, FUND, COPE,
--      POLITICAL EDUCATION, ...) - retype to pac. 580 rows, $18.88M.
--   5. Otherwise (INC/LLC/UNION/rotated company names) - retype to
--      organization. 120 rows, $3.26M.
--
-- Net effect: $22.14M stops being counted as individual giving wherever the
-- site splits by entity type. Verified before applying: zero collisions
-- against entities_name_type_unique (no existing pac/org shares any of these
-- names, and no two rows in the same bucket share a name).
--
-- Idempotent: every update is guarded on the current type.

update entities set type = 'pac',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
    'retyped_from','person','retyped_by','migration 142',
    'retype_reason','committee-named row from the org-shaped person worksheet, no exact twin')
where type = 'person' and id in (
  ${list(pacIds)}
);

update entities set type = 'organization',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
    'retyped_from','person','retyped_by','migration 142',
    'retype_reason','organization-named row from the org-shaped person worksheet, no exact twin')
where type = 'person' and id in (
  ${list(orgIds)}
);

update entities set
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
    'org_shape_reviewed','confirmed real person, surname matched org keyword (migration 142)')
where type = 'person' and id in (
  ${list(personIds)}
);

select refresh_homepage_stats_cache();
`;
  const migPath = path.join(__dirname, "../../supabase/migrations-archive/142_worksheet_remainder_retypes.sql");
  fs.writeFileSync(migPath, migration);
  console.log(`wrote ${migPath}`);

  // The CSV update happens in Python (proper quoted-field handling); hand it
  // the decisions as JSON.
  const jsonPath = path.join(__dirname, "ws-decisions.json");
  fs.writeFileSync(jsonPath, JSON.stringify(all, null, 1));
  console.log(`wrote ${jsonPath}`);
})().catch((e) => { console.error(e); process.exit(1); });
