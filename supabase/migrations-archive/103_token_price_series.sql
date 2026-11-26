-- Weekly-downsampled token price series for the timeline chart (single request
-- under PostgREST's 1000-row cap).
create or replace function public.get_token_price_series(sym text)
returns table(price_date date, close numeric)
language sql stable security definer set search_path to 'public','pg_temp' as $$
  with s as (
    select price_date, close, row_number() over (order by price_date) as rn,
           count(*) over () as n
    from security_prices
    where ticker = upper(sym) and price_date >= '2017-01-01'
  )
  select price_date, close from s
  where rn % 7 = 0 or rn = 1 or rn = n
  order by price_date;
$$;
