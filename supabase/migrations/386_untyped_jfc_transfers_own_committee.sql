-- Migration 386: transfers from a member's own joint fundraising committee
-- that were stored without an FEC receipt type, and the memo lines under them.
--
-- STATUS. Applied 2026-12-08 through the database tools. The stage table went
-- in through the migration tool as untyped_transfer_stage_386. The committee
-- records, the classification, the tag, the lifts and the memo changes were
-- run as statements. This file records what was run. Every data step only
-- touches rows still in the state it changes, so running it again changes
-- nothing.
--
-- Why. Migration 384 left out transfers between a member's own committees
-- when the line was filed as receipt type 18G or line 12. The
-- fec_pac_inflows loader stored many transfers with neither field, so 384's
-- rule did not see them. These are lines where the giver is a joint
-- fundraising committee (FEC designation J) and the receiver is a member's
-- principal campaign committee or member record.
--
-- Part A. The rows. 2,302 counted rows, $102,972,890.51, staged in
--   qpq_untyped_transfer_stage.
--   Repeats. Each row was checked against every other stored line with the
--   same FEC line id, the same giver, receiver, amount and date, or the same
--   giving committee id, receiver, amount and date. 2,279 rows, $102,679,017.19, have
--   no such twin. 19 rows, $174,055.02, have a counted twin and 4 rows,
--   $119,818.30, an uncounted twin. A sample of these pairs was read from the
--   FEC (schedule A by committee, contributor, amount and date): each pair is
--   two separate filed lines, so none was set aside as a repeat. Of the 16
--   sampled rows, 15 are filed as 18G or line 12 and one as line 14.
--
-- Part B. Committee facts. 174 giving committees and 104 receiving committees
--   had no record in qpq_committee_fec_stage. They were read from the FEC API
--   on 2026-12-08 (/committee/{id}/ and /committee/{id}/history/, 912
--   requests) and stored there with source 'FEC API committee and history,
--   read 2026-12-08 for migration 386' or 'FEC API committee, read
--   2026-12-08 for migration 386'. The rows are not repeated here.
--
-- Part C. Classification, by migration 384's rule. A joint fundraising
--   committee stands for the union of its participants' candidates; party
--   committees stand for no one; a leadership PAC stands for its sponsor.
--     own, whose only candidate is the member: 1,037 rows at first.
--     shared, with other candidates too: 1,217 rows, $35,297,767.98.
--     pending, with a participant whose candidate is not known: 48 rows,
--       $1,324,189.25 (Wesley Hunt Victory Fund, Patriot PAC Fund, Kari Lake
--       Victory Fund, Furman Victory Fund).
--   Added check. A fund counts as standing only for the member only if none
--   of its stored lines pass money to another candidate's campaign committee.
--   Two funds failed and their 23 rows, $1,072,067.45, stay counted
--   (status shared_paid_others):
--     Cornyn Victory Committee (C00770180), which passed money to 31 other
--       Senate campaign committees, $8,811,767, among them Rick Scott for
--       Florida, Friends of John Barrasso and Josh Hawley for Senate.
--     Integrity Tour 2024 (C00876953), which passed $17,790 to Rogers for
--       Senate.
--   Result. 1,014 rows, $65,278,865.83, from 126 funds to 100 members,
--   tagged as self-transfers (self_transfer_tag '386').
--
-- Part D. The same check applied to migration 384's funds. Three funds
--   tagged by 384 passed money to another candidate's campaign committee, so
--   their 28 transfers, $704,664.19, count again (self_transfer_lifted):
--     Raskin Victory Fund (C00858027), 7 rows, $223,000.00 (Kaptur for
--       Congress, $20,661.52 on 2024-03-29).
--     Reschenthaler Victory Fund (C00689836), 15 rows, $278,905.77 (Friends
--       of Dave McCormick, $3,300.00 on 2024-04-23).
--     Winning For America Fund (C00829705), 6 rows, $202,758.42 (Sheehy and
--       Moreno Senate committees, $5,534.29).
--   No memo line refers to these transfers.
--   Team McCormick also paid Dave McCormick for US Senate (C00800623), his
--   own 2022 committee, so it keeps its tag. Mooney for Senate's $2,000 to
--   Andy Harris for Congress is a campaign's gift, not a fund's transfer.
--
-- Part E. Memo lines. Joint fundraising memo lines (a donor's share of a gift
--   made through the fund) set aside by migrations 356, 362 and 385 because
--   the transfer they describe counted. Where that transfer is now left out
--   (by 384 or 386), migration 385's rule applies:
--     The donor's own gift to the fund is not stored: the memo line is the
--       only record of the money reaching the member, so it counts again.
--       453 rows, $1,360,238.57 (364 rows, $1,073,938.57, under 386's
--       transfers; 89 rows, $286,300.00, under 384's transfers, which 384
--       had left set aside).
--     The donor's own gift to the fund is stored and counts: the memo line
--       stays set aside, now pointing at that gift. 136 rows, $346,578.66.
--   None of the 453 has a counted twin (same giver, receiver, amount and
--   date), and no two of them share a filing committee and transaction id.
--
-- Net change in counted money: -$65,278,865.83 + $704,664.19
--   + $1,360,238.57 = -$63,213,963.07.

-- ── Stage table (untyped_transfer_stage_386) ─────────────────────────────
create table if not exists public.qpq_untyped_transfer_stage (
  donation_id uuid primary key,
  amount numeric, date date, donor_id uuid, recipient_id uuid, member uuid,
  donor_cmte text, recip_cmte text, source text,
  fec_transaction_id text, fec_sub_id text,
  twin_id uuid, twin_kind text, twin_counts boolean,
  status text, dc text[], fc text[], up int, dname text,
  added_at timestamptz not null default now());
-- Added 2026-12-08 for the check in Part C.
alter table public.qpq_untyped_transfer_stage add column if not exists note text;
alter table public.qpq_untyped_transfer_stage enable row level security;
revoke all on public.qpq_untyped_transfer_stage from anon, authenticated;

-- Rows: counted, from a joint fundraising committee (FEC designation J, or
-- kind jfc in the stage), into a member's principal campaign committee or a
-- member record, with no receipt type code and not line 12. Run in four
-- batches (abs(hashtext(e.id::text)) % 4 = 0 to 3); shown here as one.
with jd as materialized (
  select e.id, e.name, e.external_ids->>'fec_committee_id' cid from entities e
  where e.type in ('pac','organization') and (e.metadata->>'fec_committee_designation'='J'
     or exists (select 1 from qpq_committee_fec_stage s where s.role='donor' and s.kind='jfc' and s.fec_committee_id=e.external_ids->>'fec_committee_id'))
), links as materialized (
  select distinct on (r.source_entity_id) r.source_entity_id cmte, r.target_entity_id member from relationships r
  where r.relationship_type='affiliated_with' and r.metadata->>'link_kind'='principal_campaign_committee'
)
insert into qpq_untyped_transfer_stage (donation_id, amount, date, donor_id, recipient_id, member, donor_cmte, recip_cmte, source, fec_transaction_id, fec_sub_id, dname)
select d.id, d.amount, d.date, d.donor_id, d.recipient_id,
  coalesce(l.member, case when p.external_ids->>'bioguide' is not null then p.id end),
  coalesce(d.metadata->>'fec_contributor_id', jd.cid), re.external_ids->>'fec_committee_id',
  coalesce(d.metadata->>'source','(weekly)'), d.metadata->>'fec_transaction_id', d.metadata->>'fec_sub_id', jd.name
from jd join donations d on d.donor_id=jd.id
left join links l on l.cmte=d.recipient_id
left join entities p on p.id=d.recipient_id and p.type='person'
left join entities re on re.id=d.recipient_id
where (l.member is not null or p.external_ids->>'bioguide' is not null)
  and public.qpq_donation_countable(d.metadata)
  and coalesce(d.metadata->>'fec_receipt_type_code','')='' and coalesce(d.metadata->>'fec_line_number','')<>'12'
on conflict (donation_id) do nothing;
-- Result: 2,302 rows, $102,972,890.51.

-- Twins: the same FEC line id, the same giver, receiver, amount and date, or
-- the same giving committee id, receiver, amount and date. Run in batches of
-- 800 until no row was left unchecked.
with b as (select * from qpq_untyped_transfer_stage where twin_kind is null order by donation_id limit 800),
c as (
  select b.donation_id, o.id oid, o.kind, public.qpq_donation_countable(o.metadata) counts, o.pri
  from b
  cross join lateral (
    select o.id, o.metadata, 'same_line_id'::text kind, 1 pri from donations o where o.metadata->>'fec_line_id_read' = b.fec_sub_id and o.id<>b.donation_id
    union all
    select o.id, o.metadata, 'same_donor_amount_date', 2 from donations o where o.donor_id=b.donor_id and o.recipient_id=b.recipient_id and o.date=b.date and o.amount=b.amount and o.id<>b.donation_id
    union all
    select o.id, o.metadata, 'same_committee_amount_date', 3 from donations o join entities od on od.id=o.donor_id
      where o.recipient_id=b.recipient_id and o.amount=b.amount and o.date=b.date and o.id<>b.donation_id and o.donor_id<>b.donor_id
        and coalesce(o.metadata->>'fec_contributor_id', od.external_ids->>'fec_committee_id') = b.donor_cmte
  ) o(id, metadata, kind, pri)
), best as (
  select distinct on (donation_id) donation_id, oid, kind, counts from c order by donation_id, counts desc, pri
)
update qpq_untyped_transfer_stage s set twin_id = best.oid, twin_kind = coalesce(best.kind,'none'), twin_counts = best.counts
from b left join best on best.donation_id=b.donation_id
where s.donation_id=b.donation_id;
-- Result: none, 2,279 rows; same_donor_amount_date with a counted twin, 19
-- rows; with an uncounted twin, 4 rows. No same_line_id or
-- same_committee_amount_date twins.

-- ── Part C. Classification ───────────────────────────────────────────────
with m as (
  select me.id member, array(select distinct x from (
      select me.external_ids->>'fec_candidate_id' x
      union select jsonb_array_elements_text(case when jsonb_typeof(me.external_ids->'fec_candidate_ids') = 'array' then me.external_ids->'fec_candidate_ids' else '[]'::jsonb end)
      union select replace(a, 'fec_candidate:', '') from jsonb_array_elements_text(case when jsonb_typeof(me.external_ids->'internal_key_aliases') = 'array' then me.external_ids->'internal_key_aliases' else '[]'::jsonb end) a where a like 'fec_candidate:%'
      union select replace(me.external_ids->>'internal_key', 'fec_candidate:', '') where me.external_ids->>'internal_key' like 'fec_candidate:%'
      union select unnest(s.candidate_ids) from relationships l join entities ce on ce.id = l.source_entity_id
        join qpq_committee_fec_stage s on s.role = 'recipient' and s.fec_committee_id = ce.external_ids->>'fec_committee_id'
        where l.target_entity_id = me.id and l.relationship_type = 'affiliated_with' and l.metadata->>'link_kind' = 'principal_campaign_committee'
  ) z where x is not null) cands
  from entities me where me.id in (select distinct member from qpq_untyped_transfer_stage)),
tm as (
  select t.donation_id, s.fec_committee_id s_id, s.candidate_ids dc, s.unknown_participants up, s.name dn,
    (m.cands || coalesce(rs.candidate_ids, '{}')) mc
  from qpq_untyped_transfer_stage t join m on m.member = t.member
  left join qpq_committee_fec_stage s on s.role = 'donor' and s.fec_committee_id = t.donor_cmte
  left join qpq_committee_fec_stage rs on rs.role = 'recipient' and rs.fec_committee_id = t.recip_cmte
  where coalesce(t.status, '') <> 'shared_paid_others'),
tk as (select tm.*, array(select k.name from qpq_committee_fec_stage k where k.role = 'candidate' and k.fec_committee_id = any(tm.mc)) mkeys from tm),
tf as (select tk.*, array(select dc1 from unnest(coalesce(tk.dc, '{}')) dc1
   where not (dc1 = any(tk.mc) or exists (select 1 from qpq_committee_fec_stage k2 where k2.role = 'candidate' and k2.fec_committee_id = dc1 and k2.name = any(tk.mkeys)))) fc from tk),
st as (select tf.*, case when tf.s_id is null then 'no_donor_committee'
   when cardinality(tf.dc) > 0 and cardinality(tf.fc) = 0 and coalesce(tf.up, 0) = 0 then 'own'
   when cardinality(tf.fc) = 0 and coalesce(tf.up, 0) > 0 then 'pending'
   when cardinality(tf.dc) = 0 then 'no_candidate_found' else 'shared' end status from tf)
update qpq_untyped_transfer_stage u set status = st.status, dc = st.dc, fc = st.fc, up = st.up, dname = coalesce(st.dn, u.dname)
from st where st.donation_id = u.donation_id;

-- Added check: funds whose stored lines pass money to another candidate's
-- campaign committee (FEC committee type H, S or P, a member record, or
-- another person's principal campaign committee).
update qpq_untyped_transfer_stage set status = 'shared_paid_others',
  note = 'The FEC participant list names only this member''s campaign, but the fund''s stored lines show it also passed money to other candidates'' campaigns, so it stood for more than the member.'
where status = 'own' and donor_cmte in ('C00770180', 'C00876953');

-- ── Part C. Tag ──────────────────────────────────────────────────────────
update donations d set metadata = d.metadata || jsonb_build_object(
  'self_transfer', true,
  'money_type_label', 'transfer between the politician''s own committees (not new money; never add to totals)',
  'retagged_at', '2026-12-08',
  'retag_reason', 'self-transfer from the member''s own joint fundraising committee (' || coalesce(t.dname, t.donor_cmte) || '), whose only candidate is the member (migration 386; untyped fec_pac_inflows line; FEC committee and participant records)',
  'self_transfer_tag', '386',
  'own_committee_check', 'own',
  'own_committee_checked_at', '2026-12-08')
from qpq_untyped_transfer_stage t
where t.donation_id = d.id and t.status = 'own' and coalesce(d.metadata->>'self_transfer', '') <> 'true';
-- Result: 1,014 rows, $65,278,865.83.

-- ── Part D. Lift 384's tag on three funds ────────────────────────────────
create table if not exists public.qpq_fix_386_lifted as
select d.id, d.amount, d.donor_id, d.recipient_id, d.cycle, f.external_ids->>'fec_committee_id' fund_cmte,
       d.metadata->>'fec_committee_id' filer, d.metadata->>'fec_transaction_id' txid
from donations d join entities f on f.id = d.donor_id
where d.metadata->>'self_transfer_tag' = '384'
  and f.external_ids->>'fec_committee_id' in ('C00858027', 'C00829705', 'C00689836');
alter table public.qpq_fix_386_lifted enable row level security;
revoke all on public.qpq_fix_386_lifted from anon, authenticated;

update donations d set metadata = (d.metadata - 'self_transfer' - 'money_type_label' - 'retagged_at' - 'retag_reason' - 'self_transfer_tag') || jsonb_build_object(
  'own_committee_check', 'shared',
  'own_committee_checked_at', '2026-12-08',
  'self_transfer_lifted', jsonb_build_object('on', '2026-12-08', 'migration', '386', 'was_tag', '384', 'was_reason', d.metadata->>'retag_reason',
     'reason', 'The FEC participant list names only this member''s campaign, but the fund''s stored lines show it also passed money to another candidate''s campaign (' ||
       case l.fund_cmte when 'C00858027' then 'Kaptur for Congress, $20,661.52 on 2024-03-29' when 'C00829705' then 'Sheehy and Moreno Senate committees, $5,534.29' else 'Friends of Dave McCormick, $3,300.00 on 2024-04-23' end ||
       '), so it stood for more than the member and the transfer counts again.'))
from qpq_fix_386_lifted l
where l.id = d.id and d.metadata->>'self_transfer_tag' = '384';
-- Result: 28 rows, $704,664.19.

-- ── Part E. Memo lines ───────────────────────────────────────────────────
-- Built after the classification and before the tag, so the stage's own
-- rows were still counted.
create table if not exists public.qpq_fix_386_memos as
with lf as materialized (select id from entities where external_ids->>'fec_committee_id' in ('C00858027', 'C00829705', 'C00689836')),
q as materialized (
  select d.id, d.amount, d.donor_id, d.recipient_id, d.cycle, d.metadata->>'quarantine_migration' qm, (d.metadata->>'duplicate_of')::uuid tid
  from donations d where d.metadata->>'quarantined' = 'true' and d.metadata->>'quarantine_reason' like 'Joint fundraising memo line%'),
c as (
  select q.*, p.donor_id jfc_id, case when t.donation_id is not null then 'stage_386' else 'tag_384' end via
  from q join donations p on p.id = q.tid
  left join qpq_untyped_transfer_stage t on t.donation_id = p.id and t.status = 'own'
  where t.donation_id is not null or (p.metadata->>'self_transfer_tag' = '384' and p.donor_id not in (select id from lf)))
select c.*,
  (select x.id from donations x where x.donor_id = c.donor_id and x.recipient_id = c.jfc_id
     and public.qpq_donation_countable(x.metadata) order by x.date limit 1) gift_id,
  null::text decision
from c;
update qpq_fix_386_memos set decision = case when gift_id is not null then 'retarget_to_gift' else 'restore' end where decision is null;
alter table public.qpq_fix_386_memos enable row level security;
revoke all on public.qpq_fix_386_memos from anon, authenticated;

update donations d set metadata = (d.metadata - 'quarantined' - 'quarantined_on' - 'quarantine_migration' - 'quarantine_reason' - 'duplicate_of') || jsonb_build_object(
  'quarantine_restored', jsonb_build_object('on', '2026-12-08', 'migration', '386', 'was_migration', d.metadata->>'quarantine_migration', 'was_duplicate_of', d.metadata->>'duplicate_of',
    'reason', 'Joint fundraising memo line set aside because the transfer it describes counted. That transfer is now left out as money between the member''s own committees (migration ' || f.via_tag || '), and the donor''s own gift to the fund is not stored, so this line is the only record of the money reaching the member (the rule of migration 385).'))
from (select id, case via when 'stage_386' then '386' else '384' end via_tag from qpq_fix_386_memos where decision = 'restore') f
where f.id = d.id and d.metadata->>'quarantined' = 'true' and d.metadata->>'quarantine_reason' like 'Joint fundraising memo line%';
-- Result: 453 rows, $1,360,238.57.

update donations d set metadata = d.metadata || jsonb_build_object(
  'duplicate_of', f.gift_id,
  'quarantine_migration', '386',
  'quarantined_on', '2026-12-08',
  'quarantine_previous', jsonb_build_object('migration', d.metadata->>'quarantine_migration', 'duplicate_of', d.metadata->>'duplicate_of'),
  'quarantine_reason', 'Joint fundraising memo line (receipt type 15J, memo). The donor''s own gift to the joint fundraising committee is stored and counted, and this line is the share of that gift passed on to the member, so it counts the same money again. The transfer itself is left out as money between the member''s own committees (migration ' || f.via_tag || '; rule of migration 385).')
from (select id, gift_id, case via when 'stage_386' then '386' else '384' end via_tag from qpq_fix_386_memos where decision = 'retarget_to_gift') f
where f.id = d.id and d.metadata->>'quarantined' = 'true' and d.metadata->>'quarantine_reason' like 'Joint fundraising memo line%'
  and d.metadata->>'quarantine_migration' <> '386';
-- Result: 136 rows, $346,578.66.

-- Before figures for the affected people and committees were kept in
-- qpq_fix_386_before (entity_profile_stats_cache, cycle 'all', as of the
-- rebuild of 2026-12-08 at 11.47 a.m. UTC).

-- Afterwards. Rebuild the totals.
--   set statement_timeout = 0;
--   select public.refresh_all_stats_caches();
--   select public.refresh_data_center_study_cache();
