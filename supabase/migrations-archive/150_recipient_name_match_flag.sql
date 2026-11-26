-- 150_recipient_name_match_flag.sql
--
-- Marc Andreessen's profile said "How money flowed to Marc Andreessen".
-- He is a donor. Three PAC rows named him as RECIPIENT: American Defense
-- and Military PAC $2,000, DEREK PAC $5,000, American Petroleum Institute
-- PAC $2,500, all from the fec_pac_disbursements ingest. That script
-- resolved a Schedule B payee with `ilike '%<first word of the name>%'`
-- and took the first hit, so a gift to some "MARC ..." committee landed on
-- the first entity containing "MARC". Its Schedule E path matched a
-- candidate to any person whose name CONTAINED the candidate's surname.
-- fec-pac-outflows.js is stricter (whole-name match) but has no type or
-- identity check, so an expenditure against candidate "GARCIA, MICHAEL"
-- resolved to a retired builder named Michael Garcia, a private donor:
-- $4.7M of House Majority PAC spending against Rep. Mike Garcia sits on
-- him, and $6.4M of Congressional Leadership Fund spending against
-- George Whitesides sits on a self-employed entrepreneur of that name.
--
-- Same family as 127-129 (provenance key as identity) and 144 (giver by
-- bare name), on the receiving side: a dollar figure asserted about a real
-- private individual who never received it. CLAUDE.md credibility
-- invariant 1, and invariant 4 (the page then renders the wrong direction).
--
-- WHAT THIS DOES.
--   1. REPOINT where the truth is on the row. 287 rows ($40.8M) carry the
--      FEC candidate id of the expenditure's target, and an entity that
--      carries that same fec_candidate_id already exists (created later by
--      another ingest, which is why the outflow script fell through to the
--      name match). Those rows move to the id-bearing entity. 21 of them
--      duplicate a row the candidate already holds (same donor, amount,
--      date and FEC transaction id) and are deleted instead, per the rule
--      every earlier pass used.
--   2. FLAG the rest. 388 rows ($33.5M) name a private contributor row —
--      a person with no candidate or member id whose only identity is an
--      FEC donor record (employer, occupation, zip) — as the recipient of
--      PAC money, with no id to repoint by. They are marked
--      metadata.unverified_recipient_match = 'true', the recipient-side
--      twin of 144's flag: the money is real and reached SOMEONE, the
--      recipient named here is unverified, so the rows stay for a
--      verification pass and leave every aggregate that makes a public
--      claim about the person. Reversible.
--   3. HONOUR the flag on the recipient side of every function that
--      already honours the memo flag there: get_entity_profile_stats,
--      refresh_entity_profile_stats_cache, refresh_leaderboard_cache
--      (recipients), get_sector_top_entities, refresh_sector_page_cache.
--      Each is restated in full, per the replay lesson from 134/144.
--      src/lib/queries/money-trail.ts, the entity profile's received list
--      and the Explore graph route add the same guard in the app.
--
-- NOT touched: rows whose recipient is a candidate-shaped person row (no
-- contributor fields, no id) that no id-bearing entity can claim. Those
-- are the outflow ingest's own candidate stubs or election-results rows;
-- nothing says they are wrong. Rows on legislators and candidates that
-- carry ids are untouched.
--
-- Going forward: canResolveRecipientByName() in scripts/ingest/_lib.js
-- refuses a name match to a private contributor row; both PAC scripts
-- use it and match whole names only.
--
-- Idempotent: the repoint set is empty on replay, the flag update is
-- guarded on the flag it sets, functions are CREATE OR REPLACE.
--
-- Applied to production 2026-09-04: 266 rows ($37.9M) repointed to 19
-- candidate entities, 21 duplicate rows deleted, 388 rows ($33.5M) on 64
-- private contributor rows flagged. Marc Andreessen's profile now reports
-- $0 received in every bucket and all 106 of his trail rows are "given".

-- ── 1. Repoint rows that carry the target's FEC candidate id ─────────────

create temporary table _p150_repoint as
with cand as (
  select external_ids->>'fec_candidate_id' as cid, min(id::text)::uuid as cid_entity
  from public.entities
  where external_ids ? 'fec_candidate_id'
  group by 1
)
select d.id as donation_id, d.donor_id, d.recipient_id as old_recipient, c.cid_entity as new_recipient,
       d.amount, d.date, d.metadata->>'fec_transaction_id' as txn
from public.donations d
join public.entities r on r.id = d.recipient_id
join cand c on c.cid = coalesce(d.metadata->>'fec_candidate_id', d.metadata->>'candidate_fec_id')
where d.metadata->>'source' in ('fec_pac_outflows', 'fec_pac_disbursements')
  and r.type = 'person'
  and not (r.external_ids ? 'bioguide' or r.external_ids ? 'bioguide_id')
  and r.external_ids->>'fec_candidate_id' is null
  and c.cid_entity <> d.recipient_id;

-- A repointed row that would duplicate one the candidate already holds
-- (donations_txn_id_uniq) is the same expenditure counted twice: drop it.
delete from public.donations d
using _p150_repoint rp
where d.id = rp.donation_id
  and rp.txn is not null
  and exists (
    select 1 from public.donations k
    where k.donor_id = rp.donor_id and k.recipient_id = rp.new_recipient
      and k.amount = rp.amount and k.date = rp.date
      and k.metadata->>'fec_transaction_id' = rp.txn
  );

update public.donations d
set recipient_id = rp.new_recipient,
    metadata = coalesce(d.metadata, '{}'::jsonb) || jsonb_build_object(
      'recipient_repointed_by', 'migration 150',
      'recipient_repointed_from', rp.old_recipient)
from _p150_repoint rp
where d.id = rp.donation_id;

-- ── 2. Flag rows whose recipient is a private contributor row ────────────

create temporary table _p150_flagged as
select d.id as donation_id, d.recipient_id
from public.donations d
join public.entities r on r.id = d.recipient_id
where d.metadata->>'source' in ('fec_pac_outflows', 'fec_pac_disbursements')
  and r.type = 'person'
  and not (r.external_ids ? 'bioguide' or r.external_ids ? 'bioguide_id')
  and r.external_ids->>'fec_candidate_id' is null
  and coalesce(r.metadata->>'employer', r.metadata->>'fec_employer',
               r.metadata->>'occupation', r.metadata->>'fec_occupation',
               r.metadata->>'zip') is not null
  and coalesce(d.metadata->>'unverified_recipient_match', '') <> 'true';

update public.donations d
set metadata = coalesce(d.metadata, '{}'::jsonb) || jsonb_build_object(
      'unverified_recipient_match', 'true',
      'recipient_match_flagged_by', 'migration 150')
from _p150_flagged f
where d.id = f.donation_id;

create index if not exists idx_donations_unverified_recipient_match
  on public.donations ((metadata->>'unverified_recipient_match'))
  where metadata->>'unverified_recipient_match' = 'true';

-- ── 3. Recipient-side guards, restated in full ───────────────────────────

CREATE OR REPLACE FUNCTION public.get_entity_profile_stats(p_entity_id uuid, p_cycle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  WITH
  given_agg AS (
    SELECT
      coalesce(sum(amount), 0) AS total_given
    FROM donations
    WHERE donor_id = p_entity_id
      AND (p_cycle IS NULL OR cycle = p_cycle::integer)
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'unverified_name_match', '') <> 'true'
  ),
  received_agg AS (
    SELECT
      coalesce(sum(CASE
        WHEN type != 'independent_expenditure' THEN amount
        ELSE 0
      END), 0) AS total_received_direct,
      coalesce(sum(CASE
        WHEN type = 'independent_expenditure'
         AND metadata->>'support_oppose' = 'S' THEN amount
        ELSE 0
      END), 0) AS total_received_ie_support,
      coalesce(sum(CASE
        WHEN type = 'independent_expenditure'
         AND metadata->>'support_oppose' = 'O' THEN amount
        ELSE 0
      END), 0) AS total_received_ie_oppose,
      coalesce(sum(CASE
        WHEN type = 'independent_expenditure'
         AND metadata->>'support_oppose' IS DISTINCT FROM 'S'
         AND metadata->>'support_oppose' IS DISTINCT FROM 'O' THEN amount
        ELSE 0
      END), 0) AS total_received_ie_unknown
    FROM donations
    WHERE recipient_id = p_entity_id
      AND (p_cycle IS NULL OR cycle = p_cycle::integer)
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'unverified_recipient_match', '') <> 'true'
  ),
  dm_agg AS (
    SELECT
      coalesce(sum(CASE WHEN type = 'independent_expenditure' THEN amount ELSE 0 END), 0)
        AS total_dm_ie_spent,
      coalesce(sum(CASE WHEN type = 'electioneering_communication' THEN amount ELSE 0 END), 0)
        AS total_dm_ec_spent
    FROM donations
    WHERE donor_id = p_entity_id
      AND type IN ('independent_expenditure', 'electioneering_communication')
      AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
      AND coalesce(metadata->>'unverified_name_match', '') <> 'true'
  ),
  cycles AS (
    SELECT DISTINCT cycle AS c
    FROM donations
    WHERE cycle IS NOT NULL
      AND (
        (donor_id = p_entity_id
          AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
          AND coalesce(metadata->>'unverified_name_match', '') <> 'true')
        OR
        (recipient_id = p_entity_id
          AND coalesce(metadata->>'is_conduit_memo', '') <> 'true'
          AND coalesce(metadata->>'unverified_recipient_match', '') <> 'true')
      )
    ORDER BY c DESC
  )
  SELECT jsonb_build_object(
    'total_given',               (SELECT total_given FROM given_agg),
    'total_received_direct',     (SELECT total_received_direct FROM received_agg),
    'total_received_ie_support', (SELECT total_received_ie_support FROM received_agg),
    'total_received_ie_oppose',  (SELECT total_received_ie_oppose FROM received_agg),
    'total_received_ie_unknown', (SELECT total_received_ie_unknown FROM received_agg),
    'total_dm_ie_spent',         (SELECT total_dm_ie_spent FROM dm_agg),
    'total_dm_ec_spent',         (SELECT total_dm_ec_spent FROM dm_agg),
    'available_cycles',          coalesce((SELECT jsonb_agg(c) FROM cycles), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION public.refresh_entity_profile_stats_cache()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'extensions', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
  WITH donor_side AS (
    SELECT donor_id AS id,
      sum(amount) FILTER (
        WHERE coalesce(metadata->>'is_conduit_memo','') <> 'true'
          AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      ) AS total_given,
      sum(amount) FILTER (
        WHERE type = 'independent_expenditure'
          AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
          AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      ) AS dm_ie,
      sum(amount) FILTER (
        WHERE type = 'electioneering_communication'
          AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
          AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      ) AS dm_ec
    FROM donations
    GROUP BY donor_id
  ),
  recipient_side AS (
    SELECT recipient_id AS id,
      sum(amount) FILTER (WHERE type != 'independent_expenditure') AS received_direct,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' = 'S') AS ie_support,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' = 'O') AS ie_oppose,
      sum(amount) FILTER (WHERE type = 'independent_expenditure'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'S'
        AND metadata->>'support_oppose' IS DISTINCT FROM 'O') AS ie_unknown
    FROM donations
    WHERE coalesce(metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(metadata->>'unverified_recipient_match','') <> 'true'
    GROUP BY recipient_id
  ),
  cycle_side AS (
    SELECT id, jsonb_agg(DISTINCT c ORDER BY c DESC) AS cycles FROM (
      SELECT donor_id AS id, cycle AS c FROM donations
       WHERE cycle IS NOT NULL
         AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
         AND coalesce(metadata->>'unverified_name_match','') <> 'true'
      UNION
      SELECT recipient_id, cycle FROM donations
       WHERE cycle IS NOT NULL
         AND coalesce(metadata->>'is_conduit_memo','') <> 'true'
         AND coalesce(metadata->>'unverified_recipient_match','') <> 'true'
    ) x GROUP BY id
  )
  INSERT INTO entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  SELECT
    coalesce(d.id, r.id),
    'all',
    jsonb_build_object(
      'total_given',               coalesce(d.total_given, 0),
      'total_received_direct',     coalesce(r.received_direct, 0),
      'total_received_ie_support', coalesce(r.ie_support, 0),
      'total_received_ie_oppose',  coalesce(r.ie_oppose, 0),
      'total_received_ie_unknown', coalesce(r.ie_unknown, 0),
      'total_dm_ie_spent',         coalesce(d.dm_ie, 0),
      'total_dm_ec_spent',         coalesce(d.dm_ec, 0),
      'available_cycles',          coalesce(c.cycles, '[]'::jsonb)
    ),
    now()
  FROM donor_side d
  FULL OUTER JOIN recipient_side r ON r.id = d.id
  LEFT JOIN cycle_side c ON c.id = coalesce(d.id, r.id)
  WHERE coalesce(d.id, r.id) IS NOT NULL
  ON CONFLICT (entity_id, cycle_key)
  DO UPDATE SET stats = excluded.stats, updated_at = excluded.updated_at;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_leaderboard_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  delete from leaderboard_cache;

  -- Donor side excludes conduit memo annotations (migration 134) and
  -- bare-name-matched contributions wrongly attached to members of Congress
  -- (migration 144). Recipient side keeps donor-name-matched rows (the money
  -- really did reach that committee, only the giver is unverified) but
  -- excludes recipient-name-matched rows (migration 150): there the money
  -- never reached the named person.
  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
  select 'donors', t.entity_id, e.name, e.type, t.total,
         row_number() over (order by t.total desc), now()
  from (select donor_id as entity_id, sum(amount) as total
        from donations
        where coalesce(metadata->>'is_conduit_memo','') <> 'true'
          and coalesce(metadata->>'unverified_name_match','') <> 'true'
        group by donor_id order by total desc limit 50) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined','') <> 'true';

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
  select 'recipients', t.entity_id, e.name, e.type, t.total,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id, sum(amount) as total
        from donations
        where coalesce(metadata->>'is_conduit_memo','') <> 'true'
          and coalesce(metadata->>'unverified_recipient_match','') <> 'true'
        group by recipient_id order by total desc limit 50) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined','') <> 'true';
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_sector_top_entities(sector_slug text, n integer DEFAULT 5)
 RETURNS TABLE(entity_id uuid, entity_name text, entity_type text, entity_description text, degree bigint, total_donations numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  with degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all select target_entity_id as id from relationships where target_entity_id is not null
    ) sub group by id
  ),
  entity_donations as (
    select recipient_id, sum(amount) as total from donations
    where coalesce((metadata->>'type'),'') not in ('enforcement_fine','federal_subsidy','post_office_investment')
      and coalesce(metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(metadata->>'unverified_recipient_match','') <> 'true'
    group by recipient_id
  )
  select e.id, e.name, e.type, e.description,
         coalesce(d.deg,0), coalesce(ed.total,0)
  from entities e
  left join degrees d on d.id = e.id
  left join entity_donations ed on ed.recipient_id = e.id
  where sector_slug = any(e.sectors)
  order by coalesce(d.deg,0) desc
  limit n;
$function$;

CREATE OR REPLACE FUNCTION public.refresh_sector_page_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  with
  degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub group by id
  ),
  entity_donations as (
    select recipient_id, sum(amount) as total from donations
    where coalesce((metadata->>'type'),'') not in ('enforcement_fine','federal_subsidy','post_office_investment')
      and coalesce(metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(metadata->>'unverified_recipient_match','') <> 'true'
    group by recipient_id
  ),
  sector_entities as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type, e.description
    from entities e where e.sectors is not null and array_length(e.sectors,1) > 0
  ),
  ranked as (
    select se.sector, se.id, se.name, se.type, se.description,
           coalesce(d.deg,0) as degree, coalesce(ed.total,0) as total_donations,
           row_number() over (partition by se.sector order by coalesce(d.deg,0) desc, se.id) as rn
    from sector_entities se
    left join degrees d on d.id = se.id
    left join entity_donations ed on ed.recipient_id = se.id
  ),
  top_ents as (
    select sector, jsonb_agg(jsonb_build_object(
      'entity_id', id, 'entity_name', name, 'entity_type', type,
      'entity_description', description, 'degree', degree, 'total_donations', total_donations
    ) order by rn) as top_entities
    from ranked where rn <= 5 group by sector
  ),
  type_hist as (
    select sector, jsonb_object_agg(type, c) as type_counts
    from (select unnest(e.sectors) as sector, e.type, count(*) as c from entities e
          where e.sectors is not null and array_length(e.sectors,1) > 0 group by 1,2) x
    group by sector
  ),
  outcome_rows_base as (
    select unnest(po.sectors) as sector, po.id, po.title, po.type, po.status
    from policy_outcomes po where po.sectors is not null and array_length(po.sectors,1) > 0
  ),
  outcome_rows as (
    select sector, id, title, type, status,
           row_number() over (partition by sector order by title, id) as rn
    from outcome_rows_base
  ),
  outc as (
    select sector, jsonb_agg(jsonb_build_object('id',id,'title',title,'type',type,'status',status) order by rn) as outcomes
    from outcome_rows where rn <= 3 group by sector
  ),
  ent_counts as (select sector, count(distinct id) as entity_count from sector_entities group by sector),
  outcome_counts as (
    select sector, count(distinct id) as outcome_count
    from (select unnest(sectors) as sector, id from policy_outcomes
          where sectors is not null and array_length(sectors,1) > 0) o group by sector
  ),
  don_totals as (
    select se.sector, sum(ed.total) as total_donations
    from sector_entities se join entity_donations ed on ed.recipient_id = se.id group by se.sector
  ),
  conn_totals as (
    select se.sector, sum(d.deg) as total_connections
    from sector_entities se join degrees d on d.id = se.id group by se.sector
  )
  insert into sector_page_cache as spc (
    sector_slug, entity_count, outcome_count, total_donations, total_connections,
    top_entities, outcomes, type_counts, updated_at)
  select ec.sector, coalesce(ec.entity_count,0), coalesce(oc.outcome_count,0),
         coalesce(dt.total_donations,0), coalesce(ct.total_connections,0),
         coalesce(te.top_entities,'[]'::jsonb), coalesce(o.outcomes,'[]'::jsonb),
         coalesce(th.type_counts,'{}'::jsonb), now()
  from ent_counts ec
  left join outcome_counts oc on oc.sector = ec.sector
  left join don_totals dt on dt.sector = ec.sector
  left join conn_totals ct on ct.sector = ec.sector
  left join top_ents te on te.sector = ec.sector
  left join outc o on o.sector = ec.sector
  left join type_hist th on th.sector = ec.sector
  on conflict (sector_slug) do update set
    entity_count = excluded.entity_count, outcome_count = excluded.outcome_count,
    total_donations = excluded.total_donations, total_connections = excluded.total_connections,
    top_entities = excluded.top_entities, outcomes = excluded.outcomes,
    type_counts = excluded.type_counts, updated_at = now();
end;
$function$;

-- ── 4. Invalidate the per-entity cache for everyone touched, rebuild the
--       leaderboard and sector caches ─────────────────────────────────────

delete from public.entity_profile_stats_cache
where entity_id in (
  select old_recipient from _p150_repoint
  union select new_recipient from _p150_repoint
  union select recipient_id from _p150_flagged
);

drop table _p150_repoint;
drop table _p150_flagged;

select public.refresh_leaderboard_cache();
select public.refresh_sector_page_cache();
