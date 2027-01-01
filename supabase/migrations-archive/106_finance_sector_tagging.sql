-- 106_finance_sector_tagging.sql
-- Stage 2, Pass 2: tag existing donations and lobbying filings with the
-- financial-sector taxonomy so the money side of the join is queryable directly
-- (without an entity join). Deterministic and idempotent — derived entirely
-- from data already present (entities.sectors and LDA issue codes).
--
-- Tag values are the representative taxonomy slug per sector:
--   finance_banking -> large_bank, insurance -> insurance, crypto -> crypto.
-- Coarse by design: a bank donor cannot be resolved to a specific GSIB/large/
-- regional slug from sector tags alone, so the banking representative is used.

-- Donations: tag by the donor entity's finance sector.
update donations d
set financial_sector_tags = (
  select coalesce(array_agg(distinct tag), '{}')
  from (
    select 'large_bank' as tag where 'finance_banking' = any(e.sectors)
    union all
    select 'insurance'  where 'insurance' = any(e.sectors)
    union all
    select 'crypto'     where 'crypto' = any(e.sectors)
  ) t
)
from entities e
where e.id = d.donor_id
  and e.sectors && array['finance_banking','crypto','insurance']
  and d.financial_sector_tags = '{}';   -- only untagged rows (idempotent)

-- Lobbying filings: tag by LDA issue codes (BAN/FIN -> banking, INS -> insurance).
update lobbying_filings lf
set financial_sector_tags = (
  select coalesce(array_agg(distinct tag), '{}')
  from (
    select 'large_bank' as tag where lf.issue_area_codes && array['BAN','FIN']
    union all
    select 'insurance'  where lf.issue_area_codes && array['INS']
  ) t
)
where lf.issue_area_codes && array['BAN','FIN','INS']
  and lf.financial_sector_tags = '{}';
