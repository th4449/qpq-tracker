-- 319_va_member_names_and_vote_labels.sql
--
-- STATUS: NOT APPLIED. Waiting on the owner's approval. Staging copy. It moves to
-- supabase/migrations/ on main when it is applied, renumbered if the live ledger
-- has moved past 318.
--
-- Two labels that are wrong. Neither changes who did what.
--
-- 1. Two seated members read "(Virginia candidate)". Kannan Srinivasan is a senator
--    and Eric Phillips is a delegate. The suffix cannot simply come off: entities
--    has a unique index on (lower(name), type), and the bare names belong to two
--    unrelated federal donors, in Chelmsford, Massachusetts and Atlanta, Georgia
--    (migration 316). Those collisions are what put these members' votes on the
--    donors' records in the first place. The records keep a suffix, and it becomes
--    true. The VPAP and vote loaders find both records by key, not by name, so a
--    rerun does not bring the old name back. The other 29 "(Virginia candidate)"
--    records hold no votes, and they stay.
--
-- 2. 570,036 voted_on links carry evidence_type 'sector_inference', the column's
--    default, because the loaders never set it. A roll call is a 'vote_record', as
--    the other 1,291 voted_on links already read. No page reads this column for
--    voted_on links. The two database functions that read 'sector_inference' look at
--    think tank and lobbied_for links only, and both were checked. Loaders that
--    write voted_on links now set the label themselves.
--
-- Run through execute_sql: the names first, then the update below in batches of
-- 25,000 rows until it touches none, then the check at the end.
--
-- To reverse: restore the two names, and set the label back on voted_on links whose
-- evidence_type is 'vote_record' and whose source_url is not among the 1,291.

update public.entities set name = 'Kannan Srinivasan (Virginia legislator)'
 where id = 'dac3168b-aa79-4760-bece-f34cddc7d42b' and name = 'Kannan Srinivasan (Virginia candidate)';

update public.entities set name = 'Eric Phillips (Virginia legislator)'
 where id = '4ab48ba1-c33b-446a-8483-76dd9a167f63' and name = 'Eric Phillips (Virginia candidate)';

-- Repeat until it updates no rows. Each pass is short enough for the connector.
with batch as (
  select id from public.relationships
   where relationship_type = 'voted_on' and evidence_type = 'sector_inference'
   limit 25000
)
update public.relationships r set evidence_type = 'vote_record' from batch where r.id = batch.id;

-- Every voted_on link is now a vote record, and the two names are in place, or this fails.
do $$
declare left_over bigint; named bigint;
begin
  select count(*) into left_over from public.relationships
   where relationship_type = 'voted_on' and evidence_type is distinct from 'vote_record';
  select count(*) into named from public.entities
   where name in ('Kannan Srinivasan (Virginia legislator)', 'Eric Phillips (Virginia legislator)');
  if left_over <> 0 or named <> 2 then
    raise exception 'left over: %, names in place: %', left_over, named;
  end if;
end $$;
