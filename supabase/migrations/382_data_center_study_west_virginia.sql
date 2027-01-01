-- 382_data_center_study_west_virginia.sql
--
-- STATUS: applied 2026-12-07 with apply_migration after the owner's approval in
-- chat (ledger 20261207190107, data_center_study_west_virginia). The cache was
-- rebuilt at 19:01 UTC: 17 states, 16,867 payer rows, $148,896,060.
--
-- Adds West Virginia to the data center study as its seventeenth state.
--
-- 1. get_data_center_study_compute() reads each state's rows by metadata.source.
--    The West Virginia rows (source 'wv_cfrs', loaded by
--    scripts/ingest/wv-cfrs-contributions.js from the Secretary of State's CFRS
--    data downloads) join the list. Nothing else in the function changes. The
--    statement takes the live text, which is migration 374's (body md5
--    0409649c8468f0b45ba45a0e212a95b4), swaps the one line, checks that the swap
--    happened exactly once, and replaces the function.
--
-- 2. data_center_payer_family() gains lines for the West Virginia names that the
--    existing lines do not catch:
--      FirstEnergy and its West Virginia utilities, Mon Power (Monongahela Power)
--      and Potomac Edison. After the rebuild the FirstEnergy family holds
--      West Virginia rows only: no other state's payer rows carry its names.
--      Appalachian Power and Wheeling Power, AEP's West Virginia utilities.
--      Fundamental Data (the Ridgeline campus in Tucker and Grant counties) and
--      Fidelis New Energy (the Monarch campus in Mason County).
--    The new lines sit just before the final else, so no existing name changes
--    family.
--
-- The gas and coal companies are loaded as context (selection 'fuel_supplier',
-- study_role 'data_center_fuel_supplier') and are not payer rows: the "pm" list
-- reads selection 'payer' or a donor whose study_role is a payer role, so they
-- stay out of the study totals, as in the other sixteen states.

do $mig$
declare
  src text;
  new_src text;
  old_line constant text := $$('mi_mitn','MI','Michigan'), ('or_orestar','OR','Oregon'), ('mn_cfb','MN','Minnesota'), ('ca_calaccess','CA','California')),$$;
  new_line constant text := $$('mi_mitn','MI','Michigan'), ('or_orestar','OR','Oregon'), ('mn_cfb','MN','Minnesota'), ('ca_calaccess','CA','California'),
  ('wv_cfrs','WV','West Virginia')),$$;
begin
  select prosrc into src from pg_proc where proname = 'get_data_center_study_compute' and pronamespace = 'public'::regnamespace;
  if md5(src) <> '0409649c8468f0b45ba45a0e212a95b4' then
    raise exception 'get_data_center_study_compute is not the migration 374 text (md5 %)', md5(src);
  end if;
  if (length(src) - length(replace(src, old_line, ''))) / length(old_line) <> 1 then
    raise exception 'the src line is not found exactly once';
  end if;
  new_src := replace(src, old_line, new_line);
  execute format($f$CREATE OR REPLACE FUNCTION public.get_data_center_study_compute()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$%s$function$$f$, new_src);
end
$mig$;

do $mig$
declare
  src text;
  old_tail constant text := $$    else p_name end$$;
  new_tail constant text := $$    when n like '%firstenergy%' or n like '%first energy%' or n like '%mon power%' or n like '%monpower%'
      or n like '%monongahela power%' or n like '%potomac edison%' then 'FirstEnergy'
    when n like '%appalachian power%' or n like '%appalachian electric power%' or n like '%wheeling power%' then 'AEP'
    when n like '%fundamental data%' then 'Fundamental Data'
    when n like '%fidelis%' then 'Fidelis New Energy'
    else p_name end$$;
begin
  select prosrc into src from pg_proc where proname = 'data_center_payer_family' and pronamespace = 'public'::regnamespace;
  if (length(src) - length(replace(src, old_tail, ''))) / length(old_tail) <> 1 then
    raise exception 'the else line is not found exactly once';
  end if;
  if src like '%firstenergy%' then
    raise exception 'data_center_payer_family already has a FirstEnergy line';
  end if;
  execute format($f$CREATE OR REPLACE FUNCTION public.data_center_payer_family(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$%s$function$$f$, replace(src, old_tail, new_tail));
end
$mig$;

-- Then rebuild the cache (run on its own; it can outlast a connector call):
--   select refresh_data_center_study_cache();
