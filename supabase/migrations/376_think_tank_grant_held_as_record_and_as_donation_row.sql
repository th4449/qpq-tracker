-- 376_think_tank_grant_held_as_record_and_as_donation_row.sql
--
-- STATUS: APPLIED 2026-12-05 through apply_migration.
--
-- The think tank page adds two kinds of funding for a think tank: grant
-- records taken from the grantor's IRS Form 990 Schedule I (relationship rows
-- of type gave_money_to) and donation rows. A grant held in both forms would
-- be counted twice.
--
-- Checked first. The tracker holds 405 grant records ($338,213,262) and one
-- donation row to a think tank: DonorsTrust to the Federalist Society,
-- $5,192,200 for tax year 2023, sourced to the 2023 return. The one grant
-- record for that pair is $25,000 for tax year 2024. No grant is held twice
-- today, and the page's figures do not move with this migration (the four
-- parts of the page's data were compared before and after).
--
-- The guard. A donation row now counts only for the part of its amount that
-- grant records for the same grantor, the same think tank and the same tax
-- year do not already hold. A row fully covered by grant records adds
-- nothing. A press estimate is left as it was (it never enters a total).
-- The change is made to the live text of get_think_tank_data_compute(), in
-- the two places named below, and fails without changing anything if either
-- is not found exactly once.

do $do$
declare
  def text;
  old_a text := E'    select d.donor_id, d.recipient_id as tt_id, d.amount,\n           case when coalesce(d.metadata->>''estimated'', '''') = ''true'' then ''press_estimate'' else ''tracked_donation'' end as source,';
  new_a text := E'    select d.donor_id, d.recipient_id as tt_id,\n           -- Migration 376: the part of the row that grant records for the same\n           -- grantor, think tank and tax year do not already hold.\n           case when coalesce(d.metadata->>''estimated'', '''') = ''true'' then d.amount\n                else greatest(d.amount - coalesce((\n                  select sum(g.amount) from grants g\n                  where g.donor_id = d.donor_id and g.tt_id = d.recipient_id\n                    and g.tax_year = coalesce(nullif(d.metadata->>''tax_year'', ''''), to_char(d.date, ''YYYY''))), 0), 0)\n           end as amount,\n           case when coalesce(d.metadata->>''estimated'', '''') = ''true'' then ''press_estimate'' else ''tracked_donation'' end as source,';
  old_b text := E'    select donor_id, tt_id, amount, source, null, funded_through from estimates\n';
  new_b text := E'    select donor_id, tt_id, amount, source, null, funded_through from estimates where amount > 0\n';
begin
  select pg_get_functiondef('public.get_think_tank_data_compute()'::regprocedure) into def;
  if position('Migration 376' in def) > 0 then
    raise notice 'guard already present';
    return;
  end if;
  if (length(def) - length(replace(def, old_a, ''))) / length(old_a) <> 1 then
    raise exception 'get_think_tank_data_compute: the donations read was not found exactly once, nothing changed';
  end if;
  if (length(def) - length(replace(def, old_b, ''))) / length(old_b) <> 1 then
    raise exception 'get_think_tank_data_compute: the funding union was not found exactly once, nothing changed';
  end if;
  def := replace(def, old_a, new_a);
  def := replace(def, old_b, new_b);
  execute def;
end $do$;
