-- The external_ids branches of the election lookup use the existing JSONB
-- containment index. Legacy candidate IDs still live in metadata.
set local lock_timeout='3s';
create index if not exists entities_person_legacy_fec_candidate_id
on public.entities ((metadata->>'fec_candidate_id'))
where type='person' and metadata->>'fec_candidate_id' is not null;
