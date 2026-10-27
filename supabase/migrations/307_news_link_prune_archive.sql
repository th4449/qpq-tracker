-- 307: archive for news links removed by scripts/cleanup/prune-dead-news-links.js.
-- Entity pages list news_articles and news_events; links that now return
-- 404/410 or whose domain no longer resolves are deleted from those tables
-- and the full row is kept here so a removal can be reversed.

create table if not exists public.news_link_prune_archive (
  id bigserial primary key,
  source_table text not null check (source_table in ('news_articles', 'news_events')),
  row_id text not null,
  url text not null,
  http_status text not null,
  row_data jsonb not null,
  pruned_at timestamptz not null default now()
);

alter table public.news_link_prune_archive enable row level security;
