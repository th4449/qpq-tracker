-- This historical audit backup is an internal table, including in a fresh
-- preview. The service role keeps its maintenance access.
alter table public.qpq_fix_336_superseded_flag_backup enable row level security;
revoke all on public.qpq_fix_336_superseded_flag_backup from public, anon, authenticated;
