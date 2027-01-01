-- 004_add_sectors_column.sql
-- Adds a sectors text array to entities and policy_outcomes for multi-sector
-- tagging. Entities can belong to multiple sectors (e.g., crypto, financial).
-- The graph API uses this to filter the network by sector.

alter table entities add column sectors text[] not null default '{}';
create index idx_entities_sectors on entities using gin (sectors);

alter table policy_outcomes add column sectors text[] not null default '{}';
create index idx_policy_outcomes_sectors on policy_outcomes using gin (sectors);
