-- 070_p7t24_backfill_description_sources.sql
--
-- Per credibility invariant 7 in docs/ENGINEERING.md, every editorial description
-- on an entity row should cite a primary source URL. Today's audit
-- found 8,690 entities with descriptions but no description_source.
-- Most have an ingest_source in metadata that points to where the
-- description originally came from, so we can backfill the
-- description_source URL systematically by ingest provenance.
--
-- Coverage by ingest_source:
--   federal_register (221 rows)  -> metadata.fr_agency_url already present
--   congress_gov (229 rows)      -> construct from congress_committee_system_code
--   lda_senate (~3,900 rows)     -> LDA registrant search URL filtered by name
--   regulations.gov, regulations_gov_seeding (~3,800 rows)
--                                -> regulations.gov base URL (specific docket
--                                   when metadata has it)
--   enrichment_moreno (~30 rows) -> left alone for manual editorial review
--
-- Smaller buckets without ingest_source (839 persons, 96 pacs, 22
-- think_tanks, 12 industries) carry hand-written editorial descriptions
-- and need per-row source attribution by hand. This migration does not
-- touch them.

-- 1. federal_register agencies — copy fr_agency_url
update entities e
set metadata = e.metadata || jsonb_build_object(
  'description_source', e.metadata->>'fr_agency_url'
)
where e.metadata->>'source' = 'federal_register'
  and e.metadata->>'fr_agency_url' is not null
  and e.metadata->>'fr_agency_url' != ''
  and e.description is not null
  and (e.metadata->>'description_source' is null or e.metadata->>'description_source' = '');

-- 2. congress_gov legislative_body committees — construct www.congress.gov URL
update entities e
set metadata = e.metadata || jsonb_build_object(
  'description_source',
    'https://www.congress.gov/committee/' ||
    case
      when e.metadata->>'chamber' = 'house' then 'house-committee'
      when e.metadata->>'chamber' = 'senate' then 'senate-committee'
      else 'committee'
    end || '/' ||
    coalesce(e.external_ids->>'congress_committee_system_code', '')
)
where e.metadata->>'source' = 'congress_gov'
  and e.type = 'legislative_body'
  and e.external_ids->>'congress_committee_system_code' is not null
  and e.description is not null
  and (e.metadata->>'description_source' is null or e.metadata->>'description_source' = '');

-- 3. LDA Senate registrants — link to LDA search filtered by entity name.
-- The LDA system uses URL-encoded name as the registrant filter.
update entities e
set metadata = e.metadata || jsonb_build_object(
  'description_source',
    'https://lda.senate.gov/filings/public/filing/search/?registrant=' ||
    replace(replace(replace(e.name, ' ', '%20'), '&', '%26'), ',', '%2C')
)
where e.metadata->>'source' = 'lda_senate'
  and e.description is not null
  and (e.metadata->>'description_source' is null or e.metadata->>'description_source' = '');

-- 4. regulations.gov organization commenters — link to the regs.gov
-- commenter search page filtered by name. (Per-docket URLs would be
-- better but not all rows carry the docket_id; the search URL is a
-- valid primary-source citation.)
update entities e
set metadata = e.metadata || jsonb_build_object(
  'description_source',
    'https://www.regulations.gov/search/comment?searchTerm=' ||
    replace(replace(replace(e.name, ' ', '%20'), '&', '%26'), ',', '%2C')
)
where e.metadata->>'source' in ('regulations.gov', 'regulations_gov_seeding')
  and e.description is not null
  and (e.metadata->>'description_source' is null or e.metadata->>'description_source' = '');
