-- 344: a correction to migration 342, and the same industry-tag fix for the
-- committees the full FEC check coded on 2026-11-24.
--
-- 1. Migration 342 cleared every tag on a committee the FEC codes as a
--    candidate, party, leadership or joint fundraising committee. The rule was
--    meant for industry tags. It also took 'trump_inc' off Donald J. Trump For
--    President 2024 (C00828541). That tag is not an industry: it is how
--    get_trump_inc_data() picks the committees shown on /trump-inc. From the
--    cache refresh of 2026-11-23 20:12 UTC the page listed ten Trump
--    committees and left the 2024 campaign committee out. The tag is put
--    back. One entity.
--
-- 2. The FEC check now covers every pac and organization entity with an FEC
--    id (9,303) and fills in the FEC committee type and designation where
--    they were missing. That surfaced 240 more committees that carry industry
--    tags and are candidate committees (type H, S, P), party committees
--    (X, Y, Z) or principal, authorized, leadership or joint fundraising
--    committees (designation P, A, D, J): 158 leadership PACs, 33 joint
--    fundraising committees, 24 candidate committees, 25 party committees.
--    The nine industry tags are removed from them. Any other tag stays
--    ('trump_inc' on Trump 47 Committee, 'fara' on Mainstream PAC; committees
--    that carry only such tags are not touched). The earlier tags are kept in
--    metadata, as in 342.
--
-- Run refresh_all_stats_caches() afterwards.

update entities set
  sectors = array['trump_inc']::text[],
  metadata = metadata || jsonb_build_object('sectors_restored_in', '344')
where metadata->>'sectors_removed_in' = '342'
  and metadata->'sectors_previous' ? 'trump_inc'
  and not ('trump_inc' = any(coalesce(sectors, '{}'::text[])));

with industry as (
  select array['pharmaceuticals', 'tech_ai', 'energy_fossil_fuels', 'utilities', 'finance_banking',
               'insurance', 'defense', 'corn', 'sugar']::text[] as tags
)
update entities e set
  sectors = coalesce((select array_agg(t order by ord)
                      from unnest(e.sectors) with ordinality as u(t, ord)
                      where t <> all(industry.tags)), '{}'::text[]),
  metadata = e.metadata || jsonb_build_object('sectors_previous', to_jsonb(e.sectors), 'sectors_removed_in', '344')
from industry
where e.type in ('pac', 'organization')
  and e.sectors && industry.tags
  and (coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P', 'X', 'Y', 'Z')
       or coalesce(e.metadata->>'fec_committee_designation', '') in ('P', 'A', 'D', 'J')
       or e.metadata->>'fec_candidate_id' is not null);
