-- 258_state_person_identity_repair_log.sql
--
-- Proofing, 2026-10-20. The shared upsertEntity() answers a
-- (lower(name), type) collision with the existing row, so a state loader that
-- created a person under a plain name attached that person's state money to
-- whoever already held the name, usually an unrelated FEC contributor stub
-- (Virginia Attorney General Jay Jones's VPAP receipts sat on a Riviera Beach,
-- Florida attorney's row). The Texas session fixed its loader on 2026-10-20
-- (commit 3f1a6da). scripts/cleanup/state-person-identity-repair.js repairs the
-- VPAP, North Carolina and Wisconsin rows; this table logs every row it moves
-- so each move can be undone:
--   update donations d set donor_id = l.old_entity_id from qpq_identity_repair_20261020 l
--   where l.side = 'donor' and d.id = l.donation_id;   (and likewise for recipient)

create table if not exists qpq_identity_repair_20261020 (
  donation_id   uuid not null,
  side          text not null check (side in ('donor', 'recipient')),
  source        text not null,
  old_entity_id uuid not null,
  new_entity_id uuid not null,
  reason        text not null,
  moved_at      timestamptz not null default now(),
  primary key (donation_id, side)
);
alter table qpq_identity_repair_20261020 enable row level security;
