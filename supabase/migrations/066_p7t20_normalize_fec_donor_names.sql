-- 066_p7t20_normalize_fec_donor_names.sql
--
-- Normalize 81,878 person entities whose names came in from FEC
-- Schedule A ingestion in LASTNAME, FIRST [MIDDLE] format. The
-- legislator-only normalization in migrations 025-027 covered the
-- ~900 sitting members of Congress. Today's FEC ingest landed
-- 80K+ donor rows in the same FEC-uppercase format that still
-- need converting to the Title-Case First Last format used
-- throughout the rest of the site.
--
-- Distribution of the 81,878 names (sampled May 2026):
--   57,909  simple "LAST, FIRST" (e.g. "SMITH, JOHN")
--   10,820  "LAST, FIRST M" (initial)
--    7,670  "LAST, FIRST MIDDLE"
--    1,860  three+ words after comma
--    1,747  has trailing suffix (JR, SR, II, III, IV)
--       69  contains hyphen (CHAVEZ-DEREMER)
--       57  contains two commas (extra comma in suffix or middle)
--
-- Strategy: a single regex with captured groups for lastname,
-- given-names, and optional suffix, then reassemble with initcap().
-- Preserves the original FEC-format name in metadata.fec_original_name
-- so the source can be cited and audited later.

with eligible as (
  select id, name,
    regexp_replace(name, '\s+(JR|SR|II|III|IV)\.?$', '', 'i') as name_no_suffix,
    case
      when name ~* '\s(JR|SR|II|III|IV)\.?$'
        then substring(name from '\s+(JR|SR|II|III|IV)\.?$')
      else null
    end as suffix
  from entities
  where type = 'person' and name ~ '^[A-Z][A-Z]+\,'
),
parsed as (
  select id, name, suffix,
    -- everything before the first comma is the lastname
    initcap(split_part(name_no_suffix, ',', 1)) as last_part,
    -- everything after the first comma is the given names
    initcap(trim(substring(name_no_suffix from position(',' in name_no_suffix) + 1))) as given_part
  from eligible
),
rebuilt as (
  select id, name,
    -- assemble First Last [Suffix]. Empty given_part means the row
    -- had a trailing comma with no first name — keep the lastname
    -- on its own rather than producing " Smith".
    trim(
      case
        when length(trim(given_part)) > 0 and suffix is not null
          then given_part || ' ' || last_part || ' ' || trim(suffix)
        when length(trim(given_part)) > 0
          then given_part || ' ' || last_part
        when suffix is not null
          then last_part || ' ' || trim(suffix)
        else last_part
      end
    ) as new_name
  from parsed
)
update entities e
set
  name = r.new_name,
  metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object(
    'fec_original_name', r.name,
    'name_normalized_in', '066'
  )
from rebuilt r
where e.id = r.id and r.new_name != r.name and length(r.new_name) > 0;
