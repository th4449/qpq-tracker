-- 249_donations_superseded_primary_key.sql
--
-- donations_superseded (migration 203) was created with LIKE donations, which
-- copies columns and defaults but not the primary key. The Schedule E
-- reconcile (scripts/cleanup/reconcile-schedule-e.js) and the PAC duplicate
-- pass archive by upsert on id, so a re-run cannot archive one row twice.
-- Applied 2026-10-15 through the Supabase connector (apply_migration).

alter table public.donations_superseded add constraint donations_superseded_pkey primary key (id);
notify pgrst, 'reload schema';
