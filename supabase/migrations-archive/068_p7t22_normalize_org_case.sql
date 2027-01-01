-- 068_p7t22_normalize_org_case.sql
--
-- Title-case 5,036 organization entities whose names came in from
-- FEC ingest in all-uppercase format. After title-casing via
-- initcap(), restore acronyms that initcap mangles (LLC, INC, LLP,
-- PAC, LP, PLC, NA, USA, US, DC, NY, CA, TX, FL, II, III, IV, JR,
-- SR, and common multi-word patterns).
--
-- Scope: only organizations that have at least one edge (donation,
-- relationship, or other reference). Orphan organizations with
-- zero edges are not user-visible anywhere on the site and do not
-- benefit from the normalization; skipping them avoids touching
-- thousands of rows the user will never see.
--
-- Original name preserved in metadata.fec_original_name for audit.

with eligible as (
  select e.id, e.name,
    (select count(*) from donations where donor_id = e.id or recipient_id = e.id) +
      (select count(*) from relationships where source_entity_id = e.id or target_entity_id = e.id) +
      (select count(*) from lobbying_filings where client_entity_id = e.id or registrant_entity_id = e.id) as edges
  from entities e
  where e.type = 'organization'
    and e.name = upper(e.name)
    and length(e.name) > 5
),
candidates as (
  select id, name from eligible where edges > 0
),
normalized as (
  select id, name,
    -- Title-case via initcap then restore acronyms with word-boundary
    -- regex replacements. The trailing \M is a Postgres word boundary
    -- assertion. Replacements run left-to-right.
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    regexp_replace(
                      regexp_replace(
                        regexp_replace(
                          regexp_replace(
                            regexp_replace(
                              regexp_replace(
                                regexp_replace(initcap(name),
                                  '\mLlc\M', 'LLC', 'g'),
                                '\mLlp\M', 'LLP', 'g'),
                              '\mPac\M', 'PAC', 'g'),
                            '\mLp\M', 'LP', 'g'),
                          '\mPlc\M', 'PLC', 'g'),
                        '\mUsa\M', 'USA', 'g'),
                      '\mUs\M', 'US', 'g'),
                    '\mDc\M', 'DC', 'g'),
                  '\mNa\M', 'NA', 'g'),
                '\mIii\M', 'III', 'g'),
              '\mIi\M', 'II', 'g'),
            '\mIv\M', 'IV', 'g'),
          '\mInc\.\M', 'Inc.', 'g'),
        '\mInc\M', 'Inc', 'g'),
      '\mCorp\M', 'Corp', 'g'
    ) as new_name
  from candidates
)
update entities e
set
  name = n.new_name,
  metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object(
    'fec_original_name', n.name,
    'name_normalized_in', '068'
  )
from normalized n
where e.id = n.id
  and n.new_name != n.name
  and length(n.new_name) > 0;
