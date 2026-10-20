-- 220_tx_tec_money_type.sql
--
-- Data center study, Texas (DC-7 TX follow-up, 2026-10-20). Labels every
-- Texas Ethics Commission row (donations.metadata.source = 'tx_tec') with the
-- study's money type (QPQ-Data-Center-Study.md §3.2; the PAC / CORP / EXEC
-- labels used in §6), so no reader sums PAC, corporate and individual money
-- into one number:
--
--   PAC    contribution from a payer-company committee (payer_key *_pac)
--   CORP   corporate or entity contribution from a payer company
--          (payer_key *_corp, and dcc)
--   EXEC   executive or employee contribution: the named executives
--          (kelcy_warren, thomas_long, ed_roski, harlan_crow) and every
--          *_employee match on the TEC employer field
--   OTHER  donor outside the payer set, kept only because the contribution is
--          $10,000 or more to a study politician
--   SELF   transfer between a politician's own accounts (set by
--          scripts/ingest/tx-tec-contributions.js, with self_transfer = true;
--          never added to totals)
--
-- scripts/ingest/tx-tec-contributions.js writes metadata.money_type on every
-- row it inserts or updates from 2026-10-20 on; this migration fills the rows
-- loaded on 2026-10-14 and left untouched by the 2026-10-20 run. Only rows
-- without a money_type are changed, so it is safe to re-run.

update donations d
set metadata = d.metadata || jsonb_build_object(
      'money_type', v.mt,
      'money_type_label', case v.mt
        when 'PAC'   then 'PAC contribution from a payer-company committee'
        when 'CORP'  then 'corporate or entity contribution from a payer company'
        when 'EXEC'  then 'executive or employee contribution (payer identified by the TEC employer field or by name)'
        else 'donor outside the data center payer set ($10,000 or more to a study politician)' end)
from (
  select id,
         case
           when metadata->>'payer_key' is null then 'OTHER'
           when metadata->>'payer_key' ~ '_pac$' then 'PAC'
           when metadata->>'payer_key' ~ '_corp$' or metadata->>'payer_key' = 'dcc' then 'CORP'
           else 'EXEC'
         end as mt
  from donations
  where metadata->>'source' = 'tx_tec' and not (metadata ? 'money_type')
) v
where d.id = v.id;
