-- 259: turn on row-level security for the two merge audit tables.
--
-- dc1_merge_pairs (208) and qpq_proof_removed_donations (245) were created
-- without RLS, so the anon key could read, edit and delete them through
-- PostgREST (Supabase advisor rls_disabled_in_public, 17 Oct 2026). Neither
-- table is read by the site. They are audit records written by migrations,
-- so they follow the page_payload_cache pattern: RLS on, no policies, and
-- only the service role (which bypasses RLS) can touch them.

alter table public.dc1_merge_pairs enable row level security;
alter table public.qpq_proof_removed_donations enable row level security;

revoke all on public.dc1_merge_pairs from anon, authenticated;
revoke all on public.qpq_proof_removed_donations from anon, authenticated;
