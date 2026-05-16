-- 071_p7t25_homepage_aggregate_fn.sql
--
-- Postgres function returning the total tracked-dollar aggregate
-- in a single call. The homepage was paginating fetchAll across
-- 251 requests of 1,000 amount-rows each to compute the same
-- result, which exceeded Vercel's edge render timeout under load
-- and produced visibly different headline numbers on different
-- page loads ($6.7B one second, $8.0B the next, depending on how
-- many pages the request had time to fetch before the response
-- was returned).
--
-- This function does the SUM server-side in Postgres in a
-- single millisecond-scale aggregate. Public + anon execution
-- because the homepage runs without an authenticated session.

create or replace function get_tracked_dollar_total()
returns numeric
language sql
stable
security definer
as $$
  select coalesce(sum(amount), 0)::numeric from donations;
$$;

grant execute on function get_tracked_dollar_total() to anon, authenticated, service_role;
