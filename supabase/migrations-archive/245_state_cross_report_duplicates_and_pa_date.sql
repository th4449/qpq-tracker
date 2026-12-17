-- 245_state_cross_report_duplicates_and_pa_date.sql
--
-- Proofing fix, 2026-10-15 (data center study). Two kinds of double counts
-- found in the state campaign-finance loads, plus one bad date.
--
-- 1. The same contribution filed on two different reports. A contribution
--    belongs to one reporting period, but some filers list it again on a
--    later or amended report, and the loads kept both lines:
--      pa_dos     67 rows, $933,500 (e.g. a $15,000 cheque dated
--                 2026-04-21 on report 438191, submitted May 7, and again
--                 on report 443196, submitted Aug 12)
--      nc_sbe     33 rows, $14,157.70 (the same cheque on the 2023 Mid Year
--                 and 2023 Year End amended reports)
--      la_ethics   1 row,  $250
--    Rule: within (source, donor, recipient, amount, date) keep every row
--    from the earliest report (PA by submission date, then report id; NC by
--    report name; LA by report number) and archive the copies from later
--    reports. Identical lines inside one report are left alone: a filer can
--    list two real cheques of the same size on the same day (Louisiana's
--    primary/general pairs, Meta's two $12,000 rows to Gov. Landry).
--
-- 2. pa_dos lines inserted twice: 17 rows ($177,500) whose pa_dos_row_key
--    (the hash of the source line) is identical to another row's.
--
-- 3. One pa_dos row dated 2029-02-09 (PECO PAC to Friends of Chris Pielli,
--    $500) sits on report 436964, cycle 1 of 2026, submitted 2026-04-07; the
--    filer mistyped the year. Corrected to 2026-02-09, original kept in
--    metadata.date_as_filed.
--
-- Removed rows are copied first to qpq_proof_removed_donations (with the
-- reason and the id of the row kept), so the change is reversible. Not
-- touched: tx_tec repeats inside one report (87 groups, distinct TEC
-- contribution ids, mostly Texans for Lawsuit Reform in-kind items); they
-- need checking against the filed reports before anything is removed.

begin;

create table if not exists qpq_proof_removed_donations (
  like donations including defaults,
  removed_reason text,
  kept_id uuid,
  removed_at timestamptz default now()
);

create temp table dup_remove on commit drop as
with ranked as (
  select id, metadata->>'source' src,
    dense_rank() over (partition by metadata->>'source', donor_id, recipient_id, amount, date
                       order by coalesce(metadata->>'pa_dos_submitted', ''),
                                coalesce(metadata->>'pa_dos_report_id', metadata->>'nc_sbe_report_name', metadata->>'la_ethics_report_number')) as rep_rank,
    row_number() over (partition by metadata->>'source', donor_id, recipient_id, amount, date,
                       coalesce(metadata->>'pa_dos_row_key', metadata->>'nc_sbe_row_key', metadata->>'la_ethics_row_key') order by id) as key_rank,
    first_value(id) over (partition by metadata->>'source', donor_id, recipient_id, amount, date
                          order by coalesce(metadata->>'pa_dos_submitted', ''),
                                   coalesce(metadata->>'pa_dos_report_id', metadata->>'nc_sbe_report_name', metadata->>'la_ethics_report_number'), id) as kept
  from donations where metadata->>'source' in ('pa_dos', 'nc_sbe', 'la_ethics')
)
select id, kept,
  case when rep_rank > 1 then 'same contribution on a later report (' || src || ')'
       else 'same source line inserted twice (' || src || ')' end as reason
from ranked
where rep_rank > 1 or (src = 'pa_dos' and key_rank > 1);

insert into qpq_proof_removed_donations
select d.*, r.reason, r.kept, now()
from donations d join dup_remove r on r.id = d.id
where not exists (select 1 from qpq_proof_removed_donations q where q.id = d.id);

delete from donations d using dup_remove r where d.id = r.id;

update donations
set date = '2026-02-09',
    metadata = metadata || jsonb_build_object('date_as_filed', '2029-02-09', 'year', 2026,
      'date_correction', 'Filed as 2029-02-09 on report 436964 (2026 cycle 1, submitted 2026-04-07); corrected to 2026-02-09 (migration 245)')
where metadata->>'source' = 'pa_dos' and date = '2029-02-09'
  and metadata->>'pa_dos_report_id' = '436964';

do $$
declare n_removed int; n_future int;
begin
  select count(*) into n_removed from qpq_proof_removed_donations where removed_reason like 'same %';
  select count(*) into n_future from donations where metadata->>'source' in ('pa_dos','nc_sbe','la_ethics') and date > current_date;
  if n_removed <> 118 then raise exception 'expected 118 archived duplicates, found %', n_removed; end if;
  if n_future <> 0 then raise exception 'future-dated rows remain: %', n_future; end if;
end $$;

commit;
