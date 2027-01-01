-- 281_audit_followups_names_and_types.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
-- Section 4 reads public.audit_bioguide_names, the congress-legislators
-- crosswalk (bioguide id -> official_full) loaded through the REST API and
-- dropped at the end.
--
-- Follow-ups from the site review that ran after migrations 277-279.

begin;

-- ---------------------------------------------------------------------------
-- 1. Committee and company names stored in surname order. The FEC
--    individual-contributor loader treats every contributor as "LAST, FIRST",
--    so a committee filed as "WOLVERINE PAC" became "PAC, WOLVERINE" and a
--    foundation "FOUNDATION, BUTTERFLY". Where the first part is only a
--    generic token (PAC, LLC, INC, FOUNDATION ...), or the name is the same
--    half twice ("DWS PAC, DWS PAC"), the halves swap back. A swapped name
--    that already exists merges into that row.
-- ---------------------------------------------------------------------------
create or replace function public.audit_merge_or_skip(p_dup uuid, p_canon uuid, p_reason text) returns text
language plpgsql set search_path to 'public', 'pg_temp' as $$
begin
  perform merge_entity_into(p_dup, p_canon, p_reason);
  return 'merged';
exception when unique_violation then
  return 'skipped: ' || sqlerrm;
end $$;

create temp table audit_flips on commit drop as
with c as (
  select e.id, e.name, e.type, split_part(e.name, ', ', 1) p1, split_part(e.name, ', ', 2) p2
    from entities e
   where e.type in ('pac', 'organization') and e.name ~ '^[^,]+, [^,]+$'
     and e.id not in ('76fca1ae-34f9-4d2b-b49c-2050d9bf3380', '15a35165-d856-4390-97a5-02fca021458f', '2b4fea5c-f010-4e55-aae1-663d8df4c805', '5a27fb5a-a512-44a6-89f8-057e7a859a57'))
select id, name, type,
       case when upper(p1) = upper(p2) then p1
            when id = '8672be8f-1208-4bd6-97d3-8580468b9e91' then 'DOMINION RESOURCES INC PAC'
            else btrim(regexp_replace(p2 || ' ' || p1, '\s+-\s*$', '')) end new_name
  from c
 where (p1 ~ '^(PAC|POLITICAL ACTION COMMITTEE|COMMITTEE|CAMPAIGN FUND|FUND|FOUNDATION|FAMILY FOUNDATION|LLC|L\.L\.C\.|INC|INC\.|CORP|CORP\.|CORPORATION|COMPANY|ENTERPRISES|VICTORY PAC|NOW PAC|FEDERAL PAC|PAC - FEDERAL|HOLDINGS|GROUP|PARTNERS|TRUST|LEADERSHIP PAC|DEMOCRATIC CENTRAL COMMITTEE|REPUBLICAN CENTRAL COMMITTEE|INCORPORATED PAC)\.?$'
        or (p2 ~ '^(THE|AMERICAN ACADEMY OF|AMERICAN|NATIONAL|SIEMENS|OLD NORTH STATE|CATAPULT|HUNTINGTON BANCSHARES|CARROLL COUNTY|TRAVIS MOORE|MALCOLM FOR PA|RAPPAPORT|BUTTERFLY)$' and p1 ~ '\m(PAC|COMMITTEE|FUND|FOUNDATION|LLC|INC|CORP|COMPANY)\.?$')
        or upper(p1) = upper(p2))
   and p2 !~ '\m(INC|LLC|LP|LLP|LTD|PLLC|PC|CORP|CO|JR|SR|II|III|IV|MD|DDS|ESQ|PHD|CPA)\.?$';

-- merge where the swapped name already exists for the same type
select f.name, audit_merge_or_skip(f.id, x.id, 'migration 281: surname-order name "' || f.name || '" is the existing row ' || x.name)
  from audit_flips f join entities x on x.type = f.type and lower(x.name) = lower(f.new_name) and x.id <> f.id;

-- rename the rest
update entities e
   set name = f.new_name,
       metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('previous_name', e.name, 'name_note', 'Filed name was stored in surname order by the FEC contributor loader; swapped back 2026-10-22.'),
       updated_at = now()
  from audit_flips f
 where e.id = f.id
   and not exists (select 1 from entities x where x.type = e.type and x.id <> e.id and lower(x.name) = lower(f.new_name));

-- the three Dominion PAC rows are one committee (C00108209; Dominion
-- Resources became Dominion Energy in 2017)
select audit_merge_or_skip('026023de-582c-469d-98d3-c31b1c4993c3', '5c5bb1f1-bb8f-4ea2-a783-34cd20835020', 'migration 281: Dominion Resources PAC is the Dominion Energy PAC (C00108209)');
select audit_merge_or_skip('8672be8f-1208-4bd6-97d3-8580468b9e91', '5c5bb1f1-bb8f-4ea2-a783-34cd20835020', 'migration 281: Dominion Resources PAC is the Dominion Energy PAC (C00108209)')
 where exists (select 1 from entities where id = '8672be8f-1208-4bd6-97d3-8580468b9e91');

-- ---------------------------------------------------------------------------
-- 2. Six FEC contributor rows for sitting members of Congress were typed
--    organization ("NICKEL, GEORGE WILMARTH III", occupation MEMBER OF
--    CONGRESS). They merge into the members' rows.
-- ---------------------------------------------------------------------------
select audit_merge_or_skip(d::uuid, c::uuid, 'migration 281: FEC contributor row for the member typed organization') from (values
  ('20b56bef-a381-4f37-a86f-0a62770f2813', 'a1329d9f-33f6-4641-b035-d147d2f91bd9'),  -- Suhas Subramanyam
  ('bb239776-f8b5-492a-96ad-e8255a2b7238', '438fa37a-f737-4e36-9a86-8a0b4a32a5ec'),  -- Wiley Nickel
  ('0ec32126-978e-4ab6-aec0-911425d21e37', '145be0dc-7b1f-4aa6-bde2-e6000327e6bf'),  -- Kelly Morrison
  ('1ebc9907-224a-4547-9dcf-7e93dd052751', '96b417ca-69ea-42d1-b61e-cdd66f65eeea'),  -- Shomari Figures
  ('f494a8f0-bee7-4f79-9b9c-8afc9ef898f3', '488de936-103c-4530-a352-b3686c8f0b42'),  -- André Carson
  ('621c4f82-4ccb-41e9-bae8-2c7a9adbe5c2', 'e5163e7f-3ac3-41d5-ba3e-a25c7c1cb1b4')   -- Kristen McDonald Rivet
) v(d, c);

-- ---------------------------------------------------------------------------
-- 3. EMILY's List inherited a donor's description in the migration 279 merge.
-- ---------------------------------------------------------------------------
update entities
   set description = 'Political action committee that recruits and funds Democratic women candidates who support abortion rights (FEC committee C00193433).', updated_at = now()
 where id = 'b41af501-e65c-4c77-be16-3a42046e71fb' and description ~ '^Employer at time of contribution';

-- ---------------------------------------------------------------------------
-- 4. Members of Congress still stored under a roll-call style name:
--    "Bean (FL)", "Baldwin, Tammy", "Blunt Rochester", "Van Orden". Migration
--    277 renamed the one-word surnames; this pass covers every person row
--    with a bioguide id whose name is still a roll-call shape (rows that
--    already carry a first name, such as "Ben Cardin", are left alone). The
--    same twin rule as migration 279 applies when the official name already
--    exists as another row, with one more guard: a state-filing candidate row
--    counts as the member only when its state is the member's state (the
--    North Carolina candidate Mike Lee is not the Utah senator).
-- ---------------------------------------------------------------------------
create temp table audit_twins2 on commit drop as
select s.id member_id, s.name current_name, s.bio, s.full_name, t.id twin_id, t.metadata tmd,
       coalesce(t.metadata->>'fec_employer', t.metadata->>'employer') employer,
       coalesce((coalesce(t.external_ids->>'bioguide', s.bio) = s.bio) and (
          t.external_ids ?| array['fec_candidate_id','plum_individual_id','va_lis_member','cal_access_filer_ids','la_ethics_filer_can_id','opensecrets']
          or (t.metadata->>'state' is not null and t.metadata->>'party' is not null)
          or (select count(*) from donations where recipient_id = t.id) > 0
          or coalesce(t.metadata->>'fec_employer', t.metadata->>'employer', '') ~* '(HOUSE OF REP|US HOUSE|U\.S\. HOUSE|CONGRESS|US GOVERNMENT|U\. ?S\. GOVERNMENT|U\.?S\.? SENATE|^US$|CANDIDATE|STATE OF |WASHINGTON STATE|COUNTY|CITY OF)'
          or coalesce(t.metadata->>'fec_occupation', '') ~* '(CANDIDATE|CONGRESS|REPRESENTATIVE|SENATOR)'
          or coalesce(t.metadata->>'fec_original_name', '') ~ 'HON\.'
          or t.metadata->>'created_via' = 'outflow_recipient_stub')
         -- a state-filing candidate row is the member only in the member's state
         and (coalesce(t.external_ids->>'internal_key', '') !~ '^(nc_sbe|tn_tref|la_ethics|ca_calaccess|va_lis|tx_tec|tec:|ga_gtcfc|az_sos|oh_sos|pa_dos|in_ied|wi_cfis|il_isbe|mi_mitn|or_orestar|mn_cfb)'
              or t.metadata->>'state' = s.state), false) same_person
  from (select e.id, e.name, e.external_ids->>'bioguide' bio, b.full_name, b.state
          from entities e join audit_bioguide_names b on b.bio = e.external_ids->>'bioguide'
         where e.type = 'person' and e.name <> b.full_name
           and e.external_ids->>'bioguide' <> 'M001226'  -- Robert Menendez Jr. keeps the suffix (migration 279)
           -- roll-call shapes only: "Bean (FL)", "Baldwin, Tammy", "Blunt Rochester", one word
           and (e.name ~ '\([A-Z]{2}\)$' or e.name ~ ', ' or e.name !~ '\s' or lower(b.full_name) like '% ' || lower(e.name))) s
  left join entities t on t.type = 'person' and t.id <> s.id and lower(t.name) = lower(s.full_name);

select audit_merge_or_skip(twin_id, member_id, 'migration 281: second row for ' || full_name || ' (bioguide ' || bio || '); same person by id, office, receipts or filed employer')
  from audit_twins2 where twin_id is not null and same_person;

update entities t
   set name = w.full_name || ' (' || w.suffix || ')',
       metadata = coalesce(t.metadata, '{}'::jsonb) || jsonb_build_object('previous_name', t.name, 'name_note', 'Shares a name with a member of Congress (bioguide ' || w.bio || '); the filed employer or city is appended so the two rows read apart. Renamed 2026-10-22.')
  from (select *, case when employer is not null and employer !~* '^(RETIRED|NOT EMPLOYED|N/A|NONE|SELF|SELF EMPLOYED|SELF-EMPLOYED|INFORMATION REQUESTED|NOT APPLICABLE|NOT-EMPLOYED|UNEMPLOYED|HOMEMAKER)$' then initcap(employer)
                       when tmd->>'fec_city' is not null then initcap(tmd->>'fec_city') || coalesce(', ' || (tmd->>'fec_state'), '')
                       else 'FEC contributor' end suffix
          from audit_twins2 where twin_id is not null and not same_person) w
 where t.id = w.twin_id
   and not exists (select 1 from entities x where x.type = 'person' and x.id <> t.id and lower(x.name) = lower(w.full_name || ' (' || w.suffix || ')'));

update entities e
   set name = w.full_name,
       metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('short_name', e.name),
       updated_at = now()
  from (select distinct member_id, full_name from audit_twins2) w
 where e.id = w.member_id and e.name <> w.full_name
   and not exists (select 1 from entities x where x.type = 'person' and x.id <> e.id and lower(x.name) = lower(w.full_name));

drop table if exists public.audit_bioguide_names;
drop function if exists public.audit_merge_or_skip(uuid, uuid, text);

commit;
