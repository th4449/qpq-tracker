-- 155_lda_lobbyist_positions.sql
--
-- /lobbying/revolving-door read lobbyview_lobbyists, which has been empty
-- since it was created: the LobbyView bulk files this site loaded (reports,
-- clients, bills, issues) never included a lobbyists dataset, so the page has
-- always shown "0 former officials". lobbying_filings.lobbyists was empty on
-- all 56,052 rows for a second reason — lda-all-sectors.js read a `name`
-- field the LDA API does not return (it returns first_name / last_name).
--
-- Senate LDA filings carry each lobbyist's disclosed covered government
-- position directly (2 U.S.C. 1603(b)(6)), and the public API needs no key.
-- scripts/ingest/lda-revolving-door.js sweeps every filing for a year and
-- stores one row per (filing, lobbyist) where a covered position was
-- disclosed; lda_sweep_progress makes the multi-hour sweep resumable.

create table if not exists public.lda_lobbyist_positions (
  id uuid primary key default gen_random_uuid(),
  filing_uuid text not null,
  filing_year integer not null,
  filing_period text,
  filing_type text,
  dt_posted timestamptz,
  filing_document_url text,
  registrant_id integer,
  registrant_name text,
  client_id integer,
  client_name text,
  lobbyist_id integer not null,
  lobbyist_name text not null,
  covered_position text not null,
  issue_codes text[] not null default '{}',
  income numeric(14,2),
  expenses numeric(14,2),
  imported_at timestamptz not null default now(),
  unique (filing_uuid, lobbyist_id)
);

create index if not exists idx_lda_lobbyist_positions_lobbyist
  on public.lda_lobbyist_positions (lobbyist_id);
create index if not exists idx_lda_lobbyist_positions_year
  on public.lda_lobbyist_positions (filing_year);
create index if not exists idx_lda_lobbyist_positions_registrant
  on public.lda_lobbyist_positions (registrant_name);

alter table public.lda_lobbyist_positions enable row level security;
drop policy if exists "lda_lobbyist_positions_public_read" on public.lda_lobbyist_positions;
create policy "lda_lobbyist_positions_public_read"
  on public.lda_lobbyist_positions for select using (true);

create table if not exists public.lda_sweep_progress (
  filing_year integer primary key,
  next_page integer not null default 1,
  total_pages integer,
  total_filings integer,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

-- No policy: service role only.
alter table public.lda_sweep_progress enable row level security;

-- Coarse branch label derived from the disclosed position text, for the
-- page's filter. The first matching clause wins, so a career that touched
-- both chambers and an agency is labelled by the chamber.
create or replace function public.lda_covered_position_branch(p_position text)
returns text
language sql
immutable
as $function$
  select case
    when p_position ~* '(^|[^a-z])(senate|senator|sen\.)' then 'U.S. Senate'
    when p_position ~* '(^|[^a-z])(house of representatives|house|representative|rep\.|congressman|congresswoman|congressional)' then 'U.S. House'
    when p_position ~* '(white house|executive office of the president|office of the president|vice president|national security council|office of management and budget|(^|[^a-z])omb([^a-z]|$))' then 'White House / EOP'
    when p_position ~* '(department|dept\.|agency|administration|commission|bureau|secretary|administrator|commissioner|attorney general|general counsel|federal|u\.s\.|united states)' then 'Executive branch / agency'
    else 'Other government'
  end
$function$;

-- Former officials now lobbying, ranked by how many filings name them.
create or replace function public.get_revolving_door(p_limit integer default 100)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with pos as (
    select lobbyist_id, lobbyist_name, covered_position, registrant_name, client_name,
           filing_year, filing_uuid, dt_posted, filing_document_url
    from lda_lobbyist_positions
    where length(btrim(covered_position)) > 3
      and covered_position !~* '^\s*(n/?a|none|no|not applicable|nothing|null|n\.a\.|-+)([^a-z]|$)'
      and covered_position ~ '[A-Za-z]{3,}'
  ),
  per_lobbyist as (
    select lobbyist_id,
           (array_agg(lobbyist_name order by dt_posted desc nulls last))[1] as lobbyist_name,
           (array_agg(covered_position order by length(covered_position) desc))[1] as covered_position,
           (array_agg(registrant_name order by dt_posted desc nulls last))[1] as registrant_name,
           count(distinct filing_uuid) as report_count,
           count(distinct client_name) as client_count,
           min(filing_year) as first_year,
           max(filing_year) as last_year,
           (array_agg(coalesce(filing_document_url,
                               'https://lda.senate.gov/filings/public/filing/' || filing_uuid || '/print/')
                      order by dt_posted desc nulls last))[1] as latest_filing_url
    from pos
    group by lobbyist_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'lobbyist_id', p.lobbyist_id,
    'lobbyist_name', p.lobbyist_name,
    'covered_position', p.covered_position,
    'government_entity', lda_covered_position_branch(p.covered_position),
    'registrant_name', p.registrant_name,
    'report_count', p.report_count,
    'client_count', p.client_count,
    'first_year', p.first_year,
    'last_year', p.last_year,
    'latest_filing_url', p.latest_filing_url,
    'clients', (
      select coalesce(jsonb_agg(c.client_name order by c.n desc, c.client_name), '[]'::jsonb)
      from (
        select client_name, count(*) as n
        from pos x
        where x.lobbyist_id = p.lobbyist_id and client_name is not null
        group by client_name
        order by n desc, client_name
        limit 12
      ) c
    )
  ) order by p.report_count desc, p.client_count desc, p.lobbyist_name), '[]'::jsonb)
  from (
    select * from per_lobbyist
    order by report_count desc, client_count desc, lobbyist_name
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  ) p;
$function$;

-- Coverage disclosure for the page: how much of the sweep has landed.
create or replace function public.get_revolving_door_stats()
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select jsonb_build_object(
    'former_officials', count(distinct lobbyist_id),
    'filings', count(distinct filing_uuid),
    'registrants', count(distinct registrant_name),
    'first_year', min(filing_year),
    'last_year', max(filing_year),
    'sweep', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'year', filing_year, 'next_page', next_page, 'total_pages', total_pages,
        'total_filings', total_filings, 'completed_at', completed_at
      ) order by filing_year desc), '[]'::jsonb)
      from lda_sweep_progress
    )
  )
  from lda_lobbyist_positions
  where length(btrim(covered_position)) > 3
    and covered_position !~* '^\s*(n/?a|none|no|not applicable|nothing|null|n\.a\.|-+)([^a-z]|$)'
    and covered_position ~ '[A-Za-z]{3,}';
$function$;

grant execute on function public.get_revolving_door(integer) to service_role;
grant execute on function public.get_revolving_door_stats() to service_role;
