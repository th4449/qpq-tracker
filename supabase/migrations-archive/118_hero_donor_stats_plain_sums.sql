-- 118_hero_donor_stats_plain_sums.sql
--
-- Migration 114 shipped get_hero_donor_cards() and get_pac_network_funders()
-- with a `select distinct` over (recipient, date, amount, type) as a stopgap
-- against the amended-filing duplicates in `donations`. Migration 117 removed
-- those duplicates at the source, so the stopgap now does damage rather than
-- good: it also collapses the same-day repeats that are real, which are the
-- ordinary shape of conduit giving (Peter Thiel's six $5,800 WINRED rows on
-- 2021-09-15 are six earmarks to six candidates, not one contribution six
-- times, and `distinct` counts them once).
--
-- Both functions go back to plain sums. Everything else about them —
-- transaction types excluded, intra-network transfers excluded, ordering — is
-- unchanged from 114.

drop function if exists public.get_hero_donor_cards(uuid[]);

create or replace function public.get_hero_donor_cards(donor_ids uuid[])
returns table (
  donor_id uuid,
  donor_name text,
  tracked_total numeric,
  top_recipient_id uuid,
  top_recipient_name text,
  top_recipient_amount numeric,
  top_cycle integer,
  top_cycle_amount numeric
)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with scoped as (
    select d.donor_id, d.recipient_id, d.cycle, d.amount
    from donations d
    where d.donor_id = any(donor_ids)
      and coalesce(d.type, '') not in
        ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
  ),
  totals as (
    select donor_id, sum(amount) as tracked_total from scoped group by donor_id
  ),
  recips as (
    select donor_id, recipient_id, recipient_name, amt from (
      select s.donor_id, s.recipient_id, re.name as recipient_name,
             sum(s.amount) as amt,
             row_number() over (
               partition by s.donor_id order by sum(s.amount) desc
             ) as rn
      from scoped s
      join entities re on re.id = s.recipient_id
      group by s.donor_id, s.recipient_id, re.name
    ) r where rn = 1
  ),
  cycles as (
    select donor_id, cycle, amt from (
      select donor_id, cycle, sum(amount) as amt,
             row_number() over (
               partition by donor_id order by sum(amount) desc
             ) as rn
      from scoped where cycle is not null group by donor_id, cycle
    ) c where rn = 1
  )
  select t.donor_id, e.name, t.tracked_total,
         r.recipient_id, r.recipient_name, r.amt,
         c.cycle, c.amt
  from totals t
  join entities e on e.id = t.donor_id
  left join recips r on r.donor_id = t.donor_id
  left join cycles c on c.donor_id = t.donor_id
  order by t.tracked_total desc;
$function$;

create or replace function public.get_pac_network_funders(
  pac_ids uuid[], cycle_filter integer, n integer default 5
)
returns table (
  funder_id uuid,
  funder_name text,
  funder_type text,
  contributed numeric
)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select d.donor_id, e.name, e.type, sum(d.amount) as contributed
  from donations d
  join entities e on e.id = d.donor_id
  where d.recipient_id = any(pac_ids)
    and (cycle_filter is null or d.cycle = cycle_filter)
    and coalesce(d.type, '') not in
      ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
    and not (d.donor_id = any(pac_ids))   -- exclude intra-network transfers
  group by d.donor_id, e.name, e.type
  order by contributed desc
  limit n;
$function$;
