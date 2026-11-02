-- 315_revoke_public_execute_on_compute_functions.sql
--
-- STATUS: APPLIED 2026-11-02 15:41 UTC through apply_migration
-- (ledger version 20261102154119, name 315_revoke_public_execute_on_compute_functions)
--
-- Four functions do the heavy work behind cached page payloads:
--   get_policy_event_spending_compute(text)
--   get_revolving_door_compute(integer)
--   get_revolving_door_stats_compute()
--   get_think_tank_data_compute()
-- All four were executable by PUBLIC, anon and authenticated. Three are
-- reached through anon-executable wrappers that read page_payload_cache and
-- fall back to the compute function:
--   get_think_tank_data()        -> get_think_tank_data_compute()
--   get_revolving_door(integer)  -> get_revolving_door_compute(integer)
--   get_revolving_door_stats()   -> get_revolving_door_stats_compute()
-- page_payload_cache has RLS on and no policy, so for anon the cache read is
-- always empty and every anonymous RPC call ran the full computation. No
-- data leaked (the functions are SECURITY INVOKER), but any visitor could
-- spend database CPU at will through /rest/v1/rpc/.
--
-- Nothing on the site needs anon access. src/ and scripts/ never call the
-- compute functions; the pages call the wrappers with createServiceClient.
-- The only database callers are the wrappers above and the refresh
-- functions refresh_page_payload_caches() and
-- refresh_policy_event_spending_cache(), which anon already cannot execute.
-- postgres owns the functions and service_role keeps EXECUTE, so the pages
-- and the refreshes are unchanged. An anonymous call to a wrapper now fails
-- with permission denied instead of computing. Same pattern as 302.
--
-- Checked after applying: the ACL on all four is postgres and service_role
-- only. As anon and as authenticated, get_think_tank_data(),
-- get_revolving_door(5) and get_revolving_door_stats() fail with 42501 on
-- the compute function. As service_role all three return the cached payload.

revoke execute on function public.get_policy_event_spending_compute(text) from public, anon, authenticated;
revoke execute on function public.get_revolving_door_compute(integer) from public, anon, authenticated;
revoke execute on function public.get_revolving_door_stats_compute() from public, anon, authenticated;
revoke execute on function public.get_think_tank_data_compute() from public, anon, authenticated;
