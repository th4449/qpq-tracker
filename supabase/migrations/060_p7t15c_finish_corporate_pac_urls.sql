-- 060_p7t15c_finish_corporate_pac_urls.sql
--
-- Migration 059 stamped 66 new instrument_of edges from corporate
-- PACs to their parent organizations, of which 11 still carry
-- null source_url because the PAC's fec_committee_id lives in the
-- internal_key field rather than the structured
-- external_ids.fec_committee_id field. This migration promotes 4
-- of those (the ones whose internal_key follows the
-- fec_candidate_cmte:C00xxxxxx form), then backfills the
-- corresponding instrument_of source_url.
--
-- The other 7 cannot be auto-fixed and are listed for manual
-- followup:
--   J Street PAC                                 (internal_key pac_jstreet, no FEC id known)
--   Leidos PAC                                   (pac_leidos)
--   Nvidia PAC                                   (pac_nvidia)
--   PhRMA PAC                                    (pac_phrma)
--   American Farm Bureau Federation PAC          (no internal_key)
--   TARGETED VICTORY                             (mis-classified — Targeted Victory is a marketing firm not a PAC)
--   YOUNGKIN FOR GOVERNOR                        (state-level committee, not federal FEC)
--
-- The 4 fixable PACs all have a real FEC committee id encoded in
-- internal_key. Promotion logic mirrors migration 057.

with extracted as (
  select
    e.id,
    case
      when e.external_ids->>'internal_key' ~ '^fec_candidate_cmte:C[0-9]{8}$'
        then split_part(e.external_ids->>'internal_key', ':', 2)
      else null
    end as fec_id
  from entities e
  where e.id in (
    '464d1f4b-ad1c-43fe-a4b0-234111644bc2', -- AMERICAN GAS ASSOCIATION PAC
    'f94bf8a1-2fa0-4283-9ca7-34f60b040db4', -- BRAVE PAC
    '074429be-0eac-4c3c-867a-079c8a7c1444', -- CONSUMER TECHNOLOGY ASSOCIATION PAC
    '86f41908-2192-411c-a1c9-b6d62736712c'  -- NUCOR PAC
  )
)
update entities e
set external_ids = e.external_ids || jsonb_build_object('fec_committee_id', ex.fec_id)
from extracted ex
where e.id = ex.id and ex.fec_id is not null
  and (e.external_ids->>'fec_committee_id' is null
       or e.external_ids->>'fec_committee_id' = '');

-- Now backfill the source_url on the 4 instrument_of edges. We pull
-- the freshly-set fec_committee_id from the entity row so we keep
-- one source of truth.
update relationships r
set source_url = 'https://www.fec.gov/data/committee/' || (e.external_ids->>'fec_committee_id') || '/'
from entities e
where r.source_entity_id = e.id
  and r.relationship_type = 'instrument_of'
  and r.source_url is null
  and r.metadata->>'source' = 'p7t15b_corporate_pac_link'
  and e.external_ids->>'fec_committee_id' is not null
  and e.id in (
    '464d1f4b-ad1c-43fe-a4b0-234111644bc2',
    'f94bf8a1-2fa0-4283-9ca7-34f60b040db4',
    '074429be-0eac-4c3c-867a-079c8a7c1444',
    '86f41908-2192-411c-a1c9-b6d62736712c'
  );
