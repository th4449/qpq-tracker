-- 038_phase4_t1_featured_stories_table.sql
--
-- Phase 4 ticket P4-T1: featured_stories table powering the homepage
-- rotating Featured Story block. Editorial team (or a future CMS-lite
-- admin) inserts rows here; the homepage server component picks the
-- row whose active window contains today's date.
--
-- Each row tells one entity's QPQ pattern in three acts. Body text is
-- plain text; the homepage component already handles paragraph
-- rendering. The hero is the one big Instrument Serif sentence.

create table if not exists featured_stories (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text not null unique,
  case_study_entity_id  uuid not null references entities(id) on delete restrict,

  hero                  text not null,
  act1_headline         text not null,
  act1_body             text not null,
  act2_headline         text not null,
  act2_body             text not null,
  act2_big_number_label text not null,
  act3_headline         text not null,
  act3_body             text not null,
  act3_bullets          text[] not null default '{}',

  -- Optional: explicit big-number entity + relationship-type filter so
  -- the page query can compute the Act 2 number live. When NULL the
  -- query falls back to the seeded act2_big_number_amount.
  act2_donor_entity_id  uuid references entities(id) on delete set null,
  act2_donor_relationship_filter text,
  act2_big_number_amount numeric(15,2),

  active_from           date,
  active_until          date,
  priority              integer not null default 100,

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists idx_featured_stories_active
  on featured_stories (active_from, active_until, priority);

alter table featured_stories enable row level security;

create policy "featured_stories public read" on featured_stories
  for select using (true);

create policy "featured_stories service insert" on featured_stories
  for insert with check (auth.role() = 'service_role');
create policy "featured_stories service update" on featured_stories
  for update using (auth.role() = 'service_role');
create policy "featured_stories service delete" on featured_stories
  for delete using (auth.role() = 'service_role');

create or replace function featured_stories_set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end $$ language plpgsql;

create trigger featured_stories_set_updated_at
  before update on featured_stories
  for each row execute function featured_stories_set_updated_at();
