-- 210_exclude_self_transfers_from_money_totals.sql
--
-- Proofing fix, 2026-10-15. The VPAP ingest (DC-4) tags a payer's transfer
-- into its own Virginia committee with metadata.self_transfer = true:
-- Dominion Energy's 52 rows, $38,390,000 for 2023-2026, and three Clean
-- Virginia Fund rows, $20,250. The ticket required those rows to stay in
-- the table but never be summed as money "given". None of the site's
-- money-summing functions knew the tag, so Dominion's profile, the
-- leaderboard, the homepage total and the sector pages counted the
-- $38.39M as giving, and counted it twice wherever the committee then gave
-- the same money to candidates.
--
-- Every one of these functions already excludes conduit earmark memos with
-- a standalone predicate, coalesce([alias.]metadata->>'is_conduit_memo',
-- '') <> 'true', on its own AND/WHERE line (never inside an OR; checked
-- 2026-10-15 against pg_get_functiondef). This migration appends the
-- matching self-transfer predicate after each occurrence, so the two
-- exclusions always travel together, then re-creates the function.
-- get_sector_dashboard has no conduit predicate at all and is left alone
-- here (a separate, pre-existing gap: it also counts conduit memos).
--
-- Idempotent: a function that already mentions self_transfer is skipped.
-- The migration raises if a function it expects to change does not change.

do $$
declare
  fn text;
  def text;
  newdef text;
  fns text[] := array[
    'get_entity_profile_stats',
    'get_sector_top_entities',
    'get_top_pac_spenders',
    'refresh_entity_profile_stats_cache',
    'refresh_homepage_stats_cache',
    'refresh_leaderboard_cache',
    'refresh_sector_page_cache'
  ];
begin
  foreach fn in array fns loop
    select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = fn;
    if def is null then
      raise exception 'function % not found', fn;
    end if;
    if position('self_transfer' in def) > 0 then
      raise notice '% already excludes self_transfer; skipped', fn;
      continue;
    end if;
    newdef := regexp_replace(
      def,
      '(coalesce\((\w+\.)?metadata->>''is_conduit_memo'',\s*''''\)\s*<>\s*''true'')',
      '\1 AND coalesce(\2metadata->>''self_transfer'', '''') <> ''true''',
      'g');
    if newdef = def then
      raise exception 'function % has no conduit predicate to extend', fn;
    end if;
    execute newdef;
    raise notice '% now excludes self_transfer', fn;
  end loop;
end $$;
