-- 059_p7t15b_corporate_pac_links.sql
--
-- Companion to migration 058. Stamps instrument_of relationship
-- edges from corporate political action committees to their
-- parent organizations. Per FEC law a corporate PAC is a legally
-- distinct entity from the company that sponsors it — Amazon
-- Inc. cannot donate to candidates, but Amazon PAC can. The two
-- rows stay separate, but every corporate PAC profile should
-- carry a neutral, factual link to its parent company. This
-- migration creates that link.
--
-- 2026-09-23: the original template asserted, as fact, that each PAC
-- exists to buy favourable policy for its parent. Migration 154
-- reworded the 64 rows this wrote and added a CHECK constraint; the
-- template below was changed to the neutral sentence so a rebuild from
-- scratch cannot reintroduce it.
--
-- Pair detection follows the same normalization the cross-type
-- audit used: strip common corporate and PAC suffixes, lowercase,
-- collapse punctuation, then join the type='pac' set against the
-- type='organization' set on the normalized name. After migration
-- 058 removed person-typed stubs and the FAIRSHAKE organization
-- stub, the cross-type audit pulls 85 surviving PAC+org pairs.
--
-- For each pair the migration inserts a row in `relationships`:
--   source_entity_id = PAC
--   target_entity_id = parent organization
--   relationship_type = instrument_of
--   description = "Political action committee affiliated with <Parent>."
--   source_url = https://www.fec.gov/data/committee/<fec_id>/
--                (null when the PAC row has no fec_committee_id)
--   metadata.source = 'p7t15b_corporate_pac_link'
--   metadata.linked_via = 'shared_normalized_name'
--
-- The insert is guarded with WHERE NOT EXISTS so the migration is
-- idempotent. Re-runs do nothing.

with normalized as (
  select e.id, e.name, e.type,
    e.external_ids->>'fec_committee_id' as fec_committee_id,
    trim(regexp_replace(
      regexp_replace(lower(e.name),
        '\.?\s*(inc|incorporated|llc|l\.l\.c\.|ltd|limited|corp|corporation|company|co|holdings|group|partners|capital|lp|llp|plc|pac|political action committee|federal pac)\.?\s*$', '', 'g'),
      '[.,&\(\)/]+', ' ', 'g')) as nname
  from entities e
  where e.type in ('pac', 'organization')
),
pairs as (
  select
    p.id as pac_id, p.name as pac_name, p.fec_committee_id,
    o.id as org_id, o.name as org_name
  from normalized p
  join normalized o on o.nname = p.nname
  where p.type = 'pac' and o.type = 'organization'
    and p.nname != '' and length(p.nname) >= 3
)
insert into relationships (
  source_entity_id,
  target_entity_id,
  relationship_type,
  description,
  source_url,
  metadata
)
select
  pairs.pac_id,
  pairs.org_id,
  'instrument_of',
  'Political action committee affiliated with ' || pairs.org_name || '.',
  case
    when pairs.fec_committee_id is not null
      then 'https://www.fec.gov/data/committee/' || pairs.fec_committee_id || '/'
    else null
  end,
  jsonb_build_object(
    'source', 'p7t15b_corporate_pac_link',
    'linked_via', 'shared_normalized_name',
    'pac_name', pairs.pac_name,
    'org_name', pairs.org_name
  )
from pairs
where not exists (
  select 1 from relationships r
  where r.source_entity_id = pairs.pac_id
    and r.target_entity_id = pairs.org_id
    and r.relationship_type = 'instrument_of'
);
