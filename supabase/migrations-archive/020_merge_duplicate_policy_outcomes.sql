-- 020_merge_duplicate_policy_outcomes.sql
--
-- Merge duplicate FIT21 and GENIUS Act policy_outcome rows. Each bill had
-- two entries with overlapping relationships, splitting the traceability
-- of donor-and-vote evidence between them.
--
-- Strategy: pick the canonical row (the one with more relationships),
-- update its title to absorb the missing detail from the duplicate,
-- reattach all relationships and votes from the duplicate, then delete
-- the duplicate.
--
-- FIT21 canonical:  209284b2 (490 rels)  -- short title
-- FIT21 duplicate:  55d07af2 (1 rel)     -- has H.R.4763 in title
--
-- GENIUS Act canonical: fa10df76 (613 rels) -- long descriptive title
-- GENIUS Act duplicate: 3674c85a (4 rels)   -- has S.394 in title

update policy_outcomes
set title = 'Financial Innovation and Technology for the 21st Century Act (FIT21, H.R.4763)'
where id = '209284b2-41b2-473b-a8c8-30be59248797';

update policy_outcomes
set title = 'GENIUS Act, Guiding and Establishing National Innovation for U.S. Stablecoins (S.394)'
where id = 'fa10df76-fad7-4023-ad02-a621790eb48e';

update relationships
set target_outcome_id = '209284b2-41b2-473b-a8c8-30be59248797'
where target_outcome_id = '55d07af2-b0a4-4619-a1fd-7d899241d026';

update relationships
set target_outcome_id = 'fa10df76-fad7-4023-ad02-a621790eb48e'
where target_outcome_id = '3674c85a-df95-4221-9c81-0105c3f1d5ad';

update votes
set outcome_id = '209284b2-41b2-473b-a8c8-30be59248797'
where outcome_id = '55d07af2-b0a4-4619-a1fd-7d899241d026';

update votes
set outcome_id = 'fa10df76-fad7-4023-ad02-a621790eb48e'
where outcome_id = '3674c85a-df95-4221-9c81-0105c3f1d5ad';

delete from policy_outcomes
where id in (
  '55d07af2-b0a4-4619-a1fd-7d899241d026',
  '3674c85a-df95-4221-9c81-0105c3f1d5ad'
);
