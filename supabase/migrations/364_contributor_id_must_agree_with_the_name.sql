-- Migration 364: the id on a line is used only when it agrees with the name. 2026-11-27.
--
-- Migration 361 pointed a name-matched row at the committee whose id the
-- filed line carries. Reading all 4,971 lines showed the id is not always the
-- contributor's own. On a conduit's own filing (WinRed, the DCCC or the New
-- Democrat Coalition Action Fund acting as intermediary, the House Freedom
-- Fund), a committee's gift that is earmarked for another committee carries
-- the id of the committee it is earmarked FOR. A line naming Bill Foster for
-- Congress Committee carried the DCCC's id ($305,000, "earmarked for DCCC");
-- lines naming Ron Estes for Congress carried the ids of nine other
-- campaigns. Repointing on the id alone would have shown those committees
-- giving money they received.
--
-- qpq_check_contributor_targets() keeps a staged target only when the name
-- on the line and the name of the record the id belongs to agree:
--   - trigram similarity of the two names is at least 0.5, or
--   - the record is the principal campaign committee of the member the row
--     is stored under (the same committee under an older name: Schiff for
--     Congress and Schiff for Senate share C00343871), or
--   - every word of one name is in the other (Phillips 66 Political Action
--     Committee and Phillips 66 PAC).
-- Otherwise the target is cleared and the row is left as it was: flagged
-- unverified_name_match, counted for the recipient and not for the person.
-- The reason is written to qpq_line_detail_stage.target_note.
--
-- Result on 2026-11-27: name agrees 4,535 rows $56,542,439.58; own campaign
-- committee under another name 160 rows $145,477; one name contained in the
-- other 3 rows $11,000; id names another committee, not repointed 92 rows
-- $470,805.01; no committee id on the line or no record 181 rows $804,583.70.
--
-- Run before qpq_apply_contributor_repoint:
--   select public.qpq_check_contributor_targets();

alter table public.qpq_line_detail_stage add column if not exists target_note text;

create or replace function public.qpq_check_contributor_targets()
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  v jsonb;
begin
  create temp table t364 on commit drop as
  select s.donation_id,
         extensions.similarity(regexp_replace(upper(coalesce(s.f_contributor_name, '')), '[^A-Z0-9 ]', '', 'g'),
                               regexp_replace(upper(e.name), '[^A-Z0-9 ]', '', 'g')) as sim,
         exists (select 1 from relationships r
                  where r.source_entity_id = s.target_entity_id and r.target_entity_id = d.donor_id
                    and r.relationship_type = 'affiliated_with'
                    and r.metadata->>'link_kind' = 'principal_campaign_committee') as own_committee,
         (select array_agg(distinct w) from regexp_split_to_table(regexp_replace(regexp_replace(upper(coalesce(s.f_contributor_name, '')), 'POLITICAL ACTION COMMITTEE', 'PAC', 'g'), '[^A-Z0-9 ]', ' ', 'g'), '\s+') w where w <> '') as lt,
         (select array_agg(distinct w) from regexp_split_to_table(regexp_replace(regexp_replace(upper(e.name), 'POLITICAL ACTION COMMITTEE', 'PAC', 'g'), '[^A-Z0-9 ]', ' ', 'g'), '\s+') w where w <> '') as rt
  from qpq_line_detail_stage s
  join entities e on e.id = s.target_entity_id
  join donations d on d.id = s.donation_id
  where s.purpose = 'contributor' and s.found and s.target_entity_id is not null;

  update qpq_line_detail_stage s
  set target_note = case when c.sim >= 0.5 then 'name agrees with the id'
                         when c.own_committee then 'the id is the named member''s own campaign committee under another name'
                         when (c.lt <@ c.rt or c.rt <@ c.lt) then 'one name is contained in the other'
                         else 'the id on the line names another committee than the contributor name does; not repointed' end,
      target_entity_id = case when c.sim >= 0.5 or c.own_committee or (c.lt <@ c.rt or c.rt <@ c.lt) then s.target_entity_id else null end
  from t364 c
  where s.donation_id = c.donation_id and s.purpose = 'contributor';

  select jsonb_object_agg(coalesce(x.target_note, 'no committee id on the line, or no record'), jsonb_build_object('rows', x.n, 'amount', x.amt)) into v
  from (select s2.target_note, count(*) as n, sum(s2.amount) as amt from qpq_line_detail_stage s2 where s2.purpose = 'contributor' and s2.found group by 1) x;
  return v;
end;
$fn$;

revoke execute on function public.qpq_check_contributor_targets() from public, anon, authenticated;
