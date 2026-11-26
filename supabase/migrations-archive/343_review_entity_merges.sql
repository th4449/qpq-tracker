-- 343: entity merge from the review of 2026-11-23, through merge_entity_into
-- (rows repointed, the duplicate kept in merged_from and in entity_redirects).
--
-- L7. "Jb Pritzker (Chicago, IL)" is the Illinois contributor record of the
-- candidate himself. Its five rows are his own money to JB for Governor
-- ($115.5M, each marked self_funded). It was a separate entity from the
-- candidate "JB Pritzker", which is how it reached twelfth place among donors.
select merge_entity_into(
  '874c58ea-5f81-4544-80ff-6c646c8bc494',
  '228c2dfb-8a4c-4c60-8706-0c5a81e4e83a',
  'review 2026-11-23, L7: Illinois contributor record of the candidate himself; its five rows are his own money to JB for Governor');

-- The contributor-keyed DCCC record (48883f36) stays as migration 339 left it:
-- quarantined, marked merged_into the committee, holding the one quarantined
-- row whose FEC transaction id already exists under the committee. A hard
-- merge would need that duplicate row deleted (donations_txn_id_uniq).
