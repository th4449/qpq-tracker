-- 295_policy_stance_and_spending_accuracy.sql
--
-- STATUS: APPLIED 2026-10-23 through apply_migration (cache refreshes run separately by the coordinator)
-- Written 2026-10-22 by the policy/entity fix package. Every statement is
-- CREATE OR REPLACE / GRANT, so a re-run is harmless. Each body below was run
-- as a plain SELECT against the live database on 2026-10-22; the figures in
-- the comments are from those runs.
--
-- Two functions:
--
--   1. get_policy_event_spending_compute(text)  (replaces migration 268)
--      The /policy/[slug] "Tracked giving" figure summed every donation whose
--      DONOR carried the event's sector tag, whatever the recipient. For the
--      Basel III endgame proposal that was $34.4M on 3,177 rows, of which
--      $33.1M (3,064 rows) were corporate->PAC, PAC->PAC and party transfers
--      and only $891K (109 rows) reached a candidate (entities.type =
--      'person'). A company->PAC->candidate chain was also counted twice.
--      The recompute keeps the same keys and adds new ones, so the page can
--      tell a recomputed cache from an old one:
--        total_giving / donation_count   direct contributions to person
--                                        recipients only (no independent
--                                        expenditures)
--        support_giving / support_count  IE support of person recipients
--        oppose_spending / oppose_count  IE oppose (any recipient)
--        pac_transfer_giving / _count    contributions to non-person
--                                        recipients (PACs, parties, orgs)
--        recipient_scope                 'person' (marker for the page)
--      Standard exclusions (COMMON-FIX-RULES "Database") are applied to
--      donations and to lobbying_filings (excluded_reason, superseded).
--      Basel after: total_giving 891,278.38 / 109; support 388,353.75 / 2;
--      oppose 0; pac_transfer 33,083,631.69 / 3,064; lobbying 605,347,608 /
--      1,787 filings.
--
--   2. get_bill_voter_donors(uuid, integer)  (new)
--      /bill/[id] "Money behind this bill" aggregated donations in JavaScript
--      from a .limit(500)-per-50-voters read (PostgREST caps at 1,000 rows
--      anyway) and summed independent expenditures AGAINST the voters into
--      the "donor money behind these voters" figure: FIT21 showed $445M of
--      which $307M was IE oppose. This function picks the decisive roll per
--      chamber (latest vote_date, highest roll number), sums direct
--      contributions to those voters per donor, and reports IE support,
--      IE oppose and undirected IE as separate labelled figures.
--      FIT21 (209284b2-...) after: 430 voters; direct $55,995,411.54 on 8,688
--      rows from 2,947 donors; IE support $89,219,457.35; IE oppose
--      $307,338,776.99; IE without support/oppose flag $23,911,601.57.
--
-- After applying, refresh the policy-event cache so the page shows the new
-- shape (the nightly refresh_all_stats_caches job also runs it):
--   select refresh_policy_event_spending_cache();
-- That call walks every event and may exceed the connector's statement
-- timeout; if it does, let the nightly job pick it up. Until the cache holds
-- the new keys the page labels total_giving as "all recipients incl. PACs".

-- ---------------------------------------------------------------------------
-- 1. Policy-event spending: candidates only, PAC transfers reported apart
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_policy_event_spending_compute(p_event_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with ev as (select * from policy_events where slug = p_event_slug limit 1),
  codes as (
    select ev.id, ev.event_date,
      (select array_agg(distinct s) from financial_sector_taxonomy t, unnest(t.entity_sector_slugs) s where t.slug = any(ev.taxonomy_slugs)) as sector_slugs,
      case when array_length(ev.lda_issue_codes,1) is not null then ev.lda_issue_codes
           else (select array_agg(distinct c) from financial_sector_taxonomy t, unnest(t.lda_issue_codes) c where t.slug = any(ev.taxonomy_slugs)) end as issue_codes
    from ev
  ),
  -- Every tracked donation from a sector-tagged donor in the year before the
  -- event, with the recipient's entity type so transfers to PACs can be kept
  -- apart from money that reached a candidate.
  win_don as (
    select d.amount, d.type, d.metadata->>'support_oppose' as so, r.type as recipient_type
    from donations d
    join entities e on e.id = d.donor_id
    join entities r on r.id = d.recipient_id
    join codes c on true
    where c.sector_slugs is not null and e.sectors && c.sector_slugs
      and (c.event_date is null or d.date between (c.event_date - interval '365 days') and c.event_date)
      -- standard exclusions (COMMON-FIX-RULES)
      and coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  win_lob as (
    select lf.amount from lobbying_filings lf join codes c on true
    where c.issue_codes is not null and lf.issue_area_codes && c.issue_codes
      and lf.metadata->>'superseded_by_amendment' is null  -- migration 268
      and lf.metadata->>'excluded_reason' is null
      and (c.event_date is null or lf.filing_year between (extract(year from c.event_date)::int - 1) and extract(year from c.event_date)::int)
  )
  select jsonb_build_object(
    'sector_slugs', coalesce((select sector_slugs from codes),'{}'),
    'issue_codes', coalesce((select issue_codes from codes),'{}'),
    -- Direct contributions that reached a candidate (person recipient).
    'total_giving', coalesce((select sum(amount) from win_don where recipient_type = 'person' and type is distinct from 'independent_expenditure'),0),
    'donation_count', (select count(*) from win_don where recipient_type = 'person' and type is distinct from 'independent_expenditure'),
    -- Independent expenditures, reported apart and never summed into the above.
    'support_giving', coalesce((select sum(amount) from win_don where recipient_type = 'person' and type = 'independent_expenditure' and so = 'S'),0),
    'support_count', (select count(*) from win_don where recipient_type = 'person' and type = 'independent_expenditure' and so = 'S'),
    'oppose_spending', coalesce((select sum(amount) from win_don where type = 'independent_expenditure' and so = 'O'),0),
    'oppose_count', (select count(*) from win_don where type = 'independent_expenditure' and so = 'O'),
    -- Money that went to PACs, parties and other organisations rather than
    -- to a candidate. Shown as its own figure on the page.
    'pac_transfer_giving', coalesce((select sum(amount) from win_don where recipient_type <> 'person' and type is distinct from 'independent_expenditure'),0),
    'pac_transfer_count', (select count(*) from win_don where recipient_type <> 'person' and type is distinct from 'independent_expenditure'),
    'recipient_scope', 'person',
    'lobbying_total', coalesce((select sum(amount) from win_lob),0),
    'lobbying_count', (select count(*) from win_lob)
  );
$function$;

-- ---------------------------------------------------------------------------
-- 2. Bill page: donors to the voters on the decisive roll, aggregated in SQL
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_bill_voter_donors(p_outcome_id uuid, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with v as (
    select member_entity_id, chamber, vote_date, roll_number
    from votes where outcome_id = p_outcome_id
  ),
  -- The decisive roll per chamber: latest date, highest roll number. Matches
  -- the roster the page shows (src/app/bill/[id]/page.tsx).
  dec as (
    select distinct on (chamber) chamber, vote_date, roll_number
    from v order by chamber, vote_date desc nulls last, roll_number desc nulls last
  ),
  voters as (
    select distinct v.member_entity_id
    from v join dec on dec.chamber = v.chamber
      and v.vote_date is not distinct from dec.vote_date
      and v.roll_number is not distinct from dec.roll_number
  ),
  d as (
    select d.donor_id, d.recipient_id, d.amount, d.type, d.metadata->>'support_oppose' as so
    from donations d join voters on voters.member_entity_id = d.recipient_id
    where coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  -- Direct contributions only. Independent expenditures are spent FOR or
  -- AGAINST a candidate, never given to one, and are totalled separately.
  direct as (select * from d where type is distinct from 'independent_expenditure'),
  per_donor as (
    select donor_id, sum(amount) as total, count(*) as n,
           count(distinct recipient_id) as recipients,
           (array_agg(distinct recipient_id))[1:5] as sample_recipients
    from direct group by donor_id
  ),
  top as (
    select pd.*, e.name, e.type
    from per_donor pd join entities e on e.id = pd.donor_id
    order by pd.total desc
    limit greatest(coalesce(p_limit, 100), 1)
  )
  select jsonb_build_object(
    'voter_count', (select count(*) from voters),
    'direct_total', coalesce((select sum(amount) from direct), 0),
    'direct_row_count', (select count(*) from direct),
    'direct_donor_count', (select count(distinct donor_id) from direct),
    'ie_support_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so = 'S'), 0),
    'ie_oppose_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so = 'O'), 0),
    'ie_undirected_total', coalesce((select sum(amount) from d where type = 'independent_expenditure' and so is null), 0),
    'top_donors', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'donor_id', t.donor_id,
          'name', t.name,
          'type', t.type,
          'total', t.total,
          'donation_count', t.n,
          'recipient_count', t.recipients,
          'recipient_names', (select coalesce(jsonb_agg(e2.name), '[]'::jsonb) from entities e2 where e2.id = any(t.sample_recipients))
        ) order by t.total desc), '[]'::jsonb)
      from top t)
  );
$function$;

grant execute on function public.get_bill_voter_donors(uuid, integer) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Recompute the policy-event cache so /policy/[slug] shows the new shape.
--    May exceed the connector timeout; the nightly job runs the same call.
-- ---------------------------------------------------------------------------
select refresh_policy_event_spending_cache();
