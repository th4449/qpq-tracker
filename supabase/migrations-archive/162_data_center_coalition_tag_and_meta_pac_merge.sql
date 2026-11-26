-- 162_data_center_coalition_tag_and_meta_pac_merge.sql
--
-- Ticket DC-8 (docs/reports/WORK-PLAN.md, "Study — Data center money and
-- policy"). Two cleanups the data center study found (QPQ-Data-Center-Study.md
-- §4.1 and §4.2):
--
--   1. DATA CENTER COALITION (5805802c-…) is tagged `fara`. It is a domestic
--      trade association headquartered in Leesburg, Virginia (president Josh
--      Levi; members Amazon, Google, Microsoft, Meta, Oracle, CoreWeave,
--      Digital Realty, STACK), registered under the LDA since January 2025.
--      It has no FARA registration; the tag came from the LDA sector sweep.
--      Retag to `tech_ai` and record what it is.
--
--   2. Meta's federal PAC exists three times: "Meta Platforms PAC"
--      (304caed0-…, the curated row with FEC cycle totals for C00502906),
--      "META PLATFORMS, INC. PAC" (be18116a-…, 113 donations, retyped from
--      the org-shaped person worksheet by migration 142) and "FACEBOOK INC
--      PAC" (0f512fb0-…, 3 donations). FEC committee C00502906 has carried
--      both names: FACEBOOK INC. PAC until the 2022 rename to META PLATFORMS
--      INC. PAC (https://www.fec.gov/data/committee/C00502906/). Same
--      committee throughout. Merge the two variants into the curated row with
--      merge_entity_into() (migration 152), which backs up removed relationship
--      duplicates, repoints every FK, and leaves an entity_redirects row.
--
-- Idempotent: each step checks before acting.

do $$
declare
  result jsonb;
begin
  -- ── 1. Data Center Coalition ───────────────────────────────────────────
  update entities
  set sectors = (select array(select distinct unnest(array_remove(sectors, 'fara') || array['tech_ai']))),
      metadata = metadata || jsonb_build_object(
        'org_kind', 'trade_association',
        'description_source', 'https://lda.senate.gov/filings/public/filing/search/',
        'sector_fix', 'migration 162: fara tag removed, trade association for the data center industry (LDA client since 2025-01-16); no FARA registration',
        'data_center_study', true)
  where id = '5805802c-6ade-4964-b40a-1bce7c8b86b5'
    and 'fara' = any(sectors);

  -- ── 2. Meta PAC twins ──────────────────────────────────────────────────
  if exists (select 1 from entities where id = '304caed0-3d1a-41b1-a0d1-902fcd2b6cad') then
    update entities
    set metadata = metadata || jsonb_build_object('fec_committee_id', 'C00502906')
    where id = '304caed0-3d1a-41b1-a0d1-902fcd2b6cad'
      and coalesce(metadata->>'fec_committee_id', '') = '';

    if exists (select 1 from entities where id = 'be18116a-9592-4721-9492-ee61ffc8f000') then
      select public.merge_entity_into(
        'be18116a-9592-4721-9492-ee61ffc8f000',
        '304caed0-3d1a-41b1-a0d1-902fcd2b6cad',
        'migration 162: META PLATFORMS, INC. PAC is FEC committee C00502906, the same committee as the curated Meta Platforms PAC row') into result;
      raise notice 'merged META PLATFORMS, INC. PAC: %', result;
    end if;

    if exists (select 1 from entities where id = '0f512fb0-2911-4697-a739-fe4257a28b32') then
      select public.merge_entity_into(
        '0f512fb0-2911-4697-a739-fe4257a28b32',
        '304caed0-3d1a-41b1-a0d1-902fcd2b6cad',
        'migration 162: FACEBOOK INC PAC is the pre-2022 name of FEC committee C00502906 (Meta Platforms PAC)') into result;
      raise notice 'merged FACEBOOK INC PAC: %', result;
    end if;
  end if;
end $$;
