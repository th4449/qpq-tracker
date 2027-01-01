-- 158_fec_committee_id_dedup.sql
--
-- fec-pac-inflows.js refuses to attach a contributing committee's receipts
-- when two or more pac/organization rows claim the same FEC committee id
-- (migration 128: guessing is how a committee's money landed on a private
-- individual). The 2026-cycle sweep stopped on its second page — Honeywell
-- International PAC exists twice under C00096156 — and the same shape recurs
-- across ~170 committees that the weekly crons and earlier seeds minted
-- under variant spellings after the May 2026 PAC dedup (migration 046).
--
-- Each cluster collapses onto its most-connected row (relationships plus
-- donations, oldest row on a tie) through merge_entities (migration 156),
-- which moves every foreign key and records the merge in metadata.
-- Quarantined rows (migrations 127-129) are never merged. Two passes match
-- the loader's own lookup: authoritative external_ids.fec_committee_id
-- claims first, then, for ids with no authoritative row, the
-- internal_key fallback. Idempotent: a merged cluster no longer qualifies.

create or replace function public.fec_committee_dedup_pass(p_authoritative boolean)
returns integer
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  c record;
  dup uuid;
  canon uuid;
  merged integer := 0;
begin
  for c in
    select fec, array_agg(id) as ids
    from (
      select e.id,
             case when p_authoritative
                  then e.external_ids->>'fec_committee_id'
                  else substring(e.external_ids->>'internal_key' from '^fec_committee:(.+)$')
             end as fec
      from entities e
      where e.type in ('pac', 'organization')
        and coalesce(e.metadata->>'quarantined', '') <> 'true'
    ) t
    where fec is not null and fec <> ''
      and (p_authoritative or not exists (
            select 1 from entities a
            where a.type in ('pac', 'organization')
              and a.external_ids->>'fec_committee_id' = t.fec))
    group by fec
    having count(*) > 1
  loop
    select e.id into canon
    from entities e
    where e.id = any(c.ids)
    order by (select count(*) from relationships r where r.source_entity_id = e.id or r.target_entity_id = e.id)
           + (select count(*) from donations d where d.donor_id = e.id or d.recipient_id = e.id) desc,
             e.created_at asc
    limit 1;
    foreach dup in array c.ids loop
      if dup <> canon then
        perform merge_entities(dup, canon);
        merged := merged + 1;
      end if;
    end loop;
  end loop;
  return merged;
end;
$function$;

select fec_committee_dedup_pass(true) as merged_authoritative,
       fec_committee_dedup_pass(false) as merged_fallback;
