-- Migration 384: (1) the duplicate person records made by the weekly crypto
-- loader on 2026-12-07, and (2) transfers between a member's own committees
-- left out of the totals.
--
-- STATUS. Applied 2026-12-07 through the database tools. The table and the
-- check function went in through the migration tool as
-- 381a_own_committee_stage, 381b_own_committee_stage_key,
-- 381c_own_committee_transfer_check and 381d_own_committee_transfer_check_v2.
-- The merges, the key update and the tag were run as statements. This file
-- records what was run. Every data step is written so that running it again
-- changes nothing.
--
-- NUMBER. Written as 381 on 2026-12-07. Renumbered 384 on 2026-12-08,
-- because the West Virginia migrations took 381 to 383 on main the same
-- day. The tags stored on the rows were changed from 381 to 384 at the same
-- time (self_transfer_tag, retag_reason, candidate_key_added, the merge
-- reasons in entity_redirects and in the kept records' merged_from). The
-- migration tool's ledger keeps the names 381a to 381d.
--
-- Part 1. Duplicate people.
--   The crypto loader (src/lib/ingest/fec-crypto-pacs.ts) looks people up by
--   internal_key 'fec_candidate:<id>' and then by internal_key_aliases. Many
--   members were stored under other keys (bioguide, name keys) with the same
--   FEC candidate id in external_ids.fec_candidate_id, so the 05:55 to 06:10
--   UTC run on 2026-12-07 made a second record for 40 candidates.
--   33 of them were the same person as an existing record (same FEC
--   candidate id, checked against the FEC candidate record). Each was merged
--   into the existing record with merge_entity_into, which moves the
--   spending link, archives colliding relationships, records the redirect
--   and keeps the new key as an alias. 7 had no earlier record with that
--   candidate id and stay as new records (Jacqui Irwin, Jack Kingston,
--   Adrian Boafo, Harry Dunn, Oliver Gilbert, Sydney Gruters, Hilda Solis).
--   To stop it happening again, 793 person records with a unique FEC
--   candidate id were given 'fec_candidate:<id>' as an alias, so the loader
--   finds them. An unscheduled loader run at 17:40 UTC the same day made no
--   new candidate records.
--
-- Part 2. Transfers between a member's own committees.
--   A counted transfer (FEC receipt type 18G or line 12) into a member's
--   principal campaign committee or member record is left out of the totals
--   (metadata.self_transfer = true, the rule in qpq_donation_countable) when
--   the giving committee stands only for that member:
--     the member's own campaign committee (any of their FEC candidate ids,
--     including House and Senate ids of the same person and committees
--     redesignated after the campaign), or
--     a joint fundraising committee whose candidate participants are all the
--     member. Participants count through candidate committees and through
--     leadership PACs' sponsors. Party committees and other PACs are not
--     candidates and do not make a JFC shared.
--   Committee facts come from the FEC API (/committee/{id}/ and its history)
--   and the FEC bulk committee and candidate files (cm24, cm26, cn16 to
--   cn26), read 2026-12-07 and stored in qpq_committee_fec_stage. The stage
--   rows (396 giving committees, 259 receiving committees, 26,476 candidate
--   person keys LAST|FIRST|STATE) were loaded from those sources by the
--   service client and are not repeated here.
--   Result. 2,231 rows, $647,481,769.99, on 183 recipients, tagged. The
--   largest is Harris for President, $533,630,999.70 from the Harris Victory
--   Fund and the Harris Action Fund.
--   Left counted.
--     pending, 99 rows, $11,143,483.04. Seven JFCs with a leadership PAC
--       whose sponsor is not on its FEC record (Team Elise, Pfluger Victory
--       Committee, Kari Lake Victory Fund, Sam Brown Victory Fund, House GOP
--       Battleground Fund, Sam Brown Victory Committee, Moulton Leadership
--       Fund).
--     no_candidate_found, 22 rows, $184,100.32.
--     shared, 2,297 rows, $59,567,399.58 (money from committees for other
--       candidates too).
--     no_donor_committee, 965 rows, $2,563,979.58 (no giving committee id;
--       mostly 15J memo lines).

-- ── 381a, 381b. Stage table ──────────────────────────────────────────────
create table if not exists public.qpq_committee_fec_stage (
  fec_committee_id text not null,
  role text not null,                      -- 'donor' | 'recipient' | 'candidate'
  kind text,                               -- campaign | jfc | leadership | party | pac
  candidate_ids text[] not null default '{}',
  participants integer,
  unknown_participants integer,
  name text,                               -- committee name, or LAST|FIRST|STATE for 'candidate'
  read_at timestamptz not null default now(),
  source text,
  primary key (fec_committee_id, role)
);
alter table public.qpq_committee_fec_stage enable row level security;
revoke all on public.qpq_committee_fec_stage from anon, authenticated;

-- ── 381c, 381d. Check function ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.qpq_own_committee_transfer_check()
 RETURNS TABLE(donation_id uuid, amount numeric, member uuid, donor_cmte text, recip_cmte text, kind text, dcands text[], unknown_participants integer, dname text, foreign_cands text[], status text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with links as (
  select r.source_entity_id cmte, r.target_entity_id member from relationships r
  where r.relationship_type='affiliated_with' and r.metadata->>'link_kind'='principal_campaign_committee'),
t as (
  select d.id, d.amount, coalesce(l.member, case when p.external_ids->>'bioguide' is not null then p.id end) member,
    coalesce(d.metadata->>'fec_contributor_id', dn.external_ids->>'fec_committee_id') donor_cmte,
    re.external_ids->>'fec_committee_id' recip_cmte
  from donations d
  left join links l on l.cmte=d.recipient_id
  left join entities p on p.id=d.recipient_id and p.type='person'
  left join entities dn on dn.id=d.donor_id
  left join entities re on re.id=d.recipient_id
  where public.qpq_donation_countable(d.metadata)
    and (d.metadata->>'fec_receipt_type_code'='18G' or d.metadata->>'fec_line_number'='12')),
m as (
  select me.id member, array(
    select distinct x from (
      select me.external_ids->>'fec_candidate_id' x
      union select replace(a, 'fec_candidate:', '') from jsonb_array_elements_text(coalesce(me.external_ids->'internal_key_aliases','[]'::jsonb)) a where a like 'fec_candidate:%'
      union select replace(me.external_ids->>'internal_key', 'fec_candidate:', '') where me.external_ids->>'internal_key' like 'fec_candidate:%'
      union select unnest(s.candidate_ids) from links l join entities ce on ce.id=l.cmte
              join qpq_committee_fec_stage s on s.role='recipient' and s.fec_committee_id=ce.external_ids->>'fec_committee_id' where l.member=me.id
    ) z where x is not null) cands
  from entities me where me.id in (select member from t where member is not null)),
tm as (
  select t.*, s.fec_committee_id s_id, s.kind, s.candidate_ids dc, s.unknown_participants up, s.name dn,
    (m.cands || coalesce(rs.candidate_ids, '{}')) mc
  from t join m on m.member=t.member
  left join qpq_committee_fec_stage s on s.role='donor' and s.fec_committee_id=t.donor_cmte
  left join qpq_committee_fec_stage rs on rs.role='recipient' and rs.fec_committee_id=t.recip_cmte),
tk as (
  select tm.*, array(select k.name from qpq_committee_fec_stage k where k.role='candidate' and k.fec_committee_id = any(tm.mc)) mkeys
  from tm),
tf as (
  select tk.*, array(
    select dc1 from unnest(coalesce(tk.dc, '{}')) dc1
    where not (dc1 = any(tk.mc) or exists (select 1 from qpq_committee_fec_stage k2 where k2.role='candidate' and k2.fec_committee_id=dc1 and k2.name = any(tk.mkeys)))) fc
  from tk),
st as (
  select tf.*, case
    when tf.s_id is null then 'no_donor_committee'
    when cardinality(tf.dc) > 0 and cardinality(tf.fc) = 0 and coalesce(tf.up,0) = 0 then 'own'
    when cardinality(tf.fc) = 0 and coalesce(tf.up,0) > 0 then 'pending'
    when cardinality(tf.dc) = 0 then 'no_candidate_found'
    else 'shared' end status
  from tf)
select distinct on (st.id) st.id, st.amount, st.member, st.donor_cmte, st.recip_cmte, st.kind, st.dc, st.up, st.dn, st.fc, st.status
from st
order by st.id, case st.status when 'own' then 1 when 'pending' then 2 when 'no_candidate_found' then 3 when 'shared' then 4 else 5 end;
$function$;
revoke all on function public.qpq_own_committee_transfer_check() from public, anon, authenticated;

-- ── Part 1a. Merge the 33 duplicate records ──────────────────────────────
-- (candidate id, record kept). The duplicate is the record keyed
-- 'fec_candidate:<id>' created by the 2026-12-07 05:55 to 06:10 UTC run.
do $$
declare
  r record;
  dup uuid;
begin
  for r in select * from (values
    ('H2CA31125','fca579e7-810c-4c2c-ba1a-23bef7d45f33'),
    ('H8IN04199','64556b56-bb9c-47d8-a253-b1c20436009f'),
    ('H2AK01083','83b49d75-ddf0-401a-8d17-76715ade0ee3'),
    ('H4PA13199','8bd90d9a-29d1-43fa-8a51-a82584451786'),
    ('S6OH00163','e941b87a-edc4-40f7-9074-ce4c0d948eea'),
    ('H0AL01055','404eb2f3-041a-40e4-ac78-6591772a28a6'),
    ('H6FL06258','47547c88-10fc-4514-8858-97e45d47a75d'),
    ('H0GA14030','9eb33c82-b7bd-44a7-aa3b-fd2911b5e010'),
    ('H6GA10175','6fd78db1-e106-4c60-8b73-236f3819ede1'),
    ('S6OH00304','085c97c2-1d5b-42f0-b71b-0a444b1a400a'),
    ('H2IL01349','5041f06a-3c2e-43db-b6cf-1296945eb729'),
    ('H8GA06393','8d23d00b-7793-43f0-b8ff-9dec1273253d'),
    ('H4MD06340','57e95801-4505-4b84-90ea-9066bbb2bfa0'),
    ('H6WA04216','6cf5d846-4d9c-49d7-98c6-94c1061f8244'),
    ('H6TX18232','1d412a42-17f6-4249-a0b3-3f771a816eae'),
    ('H0UT01205','c950e1f5-16d0-43a5-ad74-44f0f8123380'),
    ('S6AL00476','98b8a63f-b45b-450d-84cb-50687d0ae832'),
    ('S4NE00207','c7b9ae7f-e1ad-483b-adaf-b3b6192fa632'),
    ('H6CA20152','d02ab418-cd20-4ffd-895e-44978bd502b7'),
    ('H6FL01390','3e8fde3b-338e-4706-bcfd-4ca3a8944581'),
    ('S4SD00049','8e59c1df-9745-4039-85c3-ae311d6c350a'),
    ('H0MI03316','9be3be66-cfac-472b-945b-f36f27ee3210'),
    ('H6TX19206','0ef8ccc2-5737-4bc5-ab15-9fd9d50c61e0'),
    ('H0AL07086','d47200e2-000a-4d4d-a956-1b505b592ae3'),
    ('H6NE03115','672743ca-0287-4dd2-b4a1-a0adafa0ca35'),
    ('H0CA15213','a301ea5a-4717-49ac-8d08-c1ab9ef1298d'),
    ('H6VA11066','657a3e12-c671-4d77-adb1-f7e8acccdced'),
    ('H4CA27111','d71fda21-7ce6-4683-92b8-76a9cea86ed1'),
    ('S6WY00209','82c56d67-e09e-4b73-ab41-f5d7affbfc0c'),
    ('S6OK04247','0274dcbb-ce95-4189-b731-9045eed28069'),
    ('S6IL00474','4879c1f8-4ee7-4151-955e-9ef67dd46052'),
    ('H6GA13070','9cf26f3a-e084-4af3-a027-2d678fd297cf'),
    ('H6CA01269','f23eb815-b830-453f-9790-6faa21274b5f')
  ) v(cand, keeper)
  loop
    select e.id into dup from entities e
     where e.external_ids->>'internal_key' = 'fec_candidate:' || r.cand
       and e.created_at >= '2026-12-07 05:55+00' and e.created_at < '2026-12-07 06:10+00'
       and e.id <> r.keeper::uuid
     limit 1;
    if dup is not null then
      perform public.merge_entity_into(dup, r.keeper::uuid,
        'migration 384: second record made by the weekly crypto loader on 2026-12-07 for FEC candidate '
        || r.cand || '; confirmed against the FEC candidate record; its spending link moved to the existing record');
    end if;
  end loop;
end $$;

-- ── Part 1b. Give records with a unique FEC candidate id the loader's key ─
with ids as (
  select e.external_ids->>'fec_candidate_id' cand
  from entities e
  where e.type = 'person' and e.external_ids->>'fec_candidate_id' ~ '^[HSP][0-9A-Z]{8}$'
  group by 1 having count(*) = 1),
taken as (
  select e.external_ids->>'internal_key' k from entities e where e.external_ids->>'internal_key' like 'fec_candidate:%'
  union
  select a from entities e, jsonb_array_elements_text(coalesce(e.external_ids->'internal_key_aliases','[]'::jsonb)) a
  where a like 'fec_candidate:%')
update entities e set
  external_ids = jsonb_set(e.external_ids, '{internal_key_aliases}',
    coalesce(e.external_ids->'internal_key_aliases','[]'::jsonb) || to_jsonb('fec_candidate:' || (e.external_ids->>'fec_candidate_id'))),
  metadata = coalesce(e.metadata,'{}'::jsonb) || jsonb_build_object('candidate_key_added','2026-12-07 migration 384')
from ids
where e.type = 'person'
  and e.external_ids->>'fec_candidate_id' = ids.cand
  and not exists (select 1 from taken where taken.k = 'fec_candidate:' || ids.cand);

-- ── Part 2. Tag transfers between a member's own committees ──────────────
with own as (select donation_id, kind, dname from qpq_own_committee_transfer_check() where status='own'),
upd as (update donations d set metadata = d.metadata || jsonb_build_object(
    'self_transfer', true,
    'money_type_label', 'transfer between the politician''s own committees (not new money; never add to totals)',
    'retagged_at', '2026-12-07',
    'retag_reason', 'self-transfer from the member''s own ' || case when o.kind='jfc' then 'joint fundraising committee (' || coalesce(o.dname,'') || '), whose only candidate is the member' else 'campaign committee (' || coalesce(o.dname,'') || ')' end || ' (migration 384; FEC committee and participant records)',
    'self_transfer_tag', '384')
  from own o where d.id = o.donation_id and coalesce(d.metadata->>'self_transfer','') <> 'true' returning d.id, d.amount)
select count(*), sum(amount) from upd;

-- Afterwards. Rebuild the totals.
--   set statement_timeout = 0;
--   select public.refresh_all_stats_caches();
--   select public.refresh_data_center_study_cache();
