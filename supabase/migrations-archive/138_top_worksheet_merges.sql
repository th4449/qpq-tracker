-- 138_top_worksheet_merges.sql
--
-- The five largest rows of the org-shaped-person review worksheet, resolved by
-- filing-level evidence and merged. $47.4M of the worksheet's $81.75M.
--
-- THE METHOD, because it is the whole point. These rows were held out of
-- migration 124 as "name-only evidence" — the trap being that a union, its
-- separate segregated fund and its super PAC are different legal entities, and
-- resolving by name similarity could move eight figures onto the wrong one.
-- The resolution here is not name similarity. Each row's underlying donation
-- rows identify the recipient committee, and the recipient's own Schedule A
-- filings at FEC name the contributor. Retrieved 2026-07-29:
--
--   NATIONAL EDUCATION, ASSOCIATION ($20.00M, 7 rows) and
--   ASSOCIATION, NATIONAL EDUCATION ($12.18M, 3 rows)
--     Every receipt is a transfer to NEA ADVOCACY FUND (C00489815), the NEA's
--     super PAC. The FEC filings name the contributor 'NATIONAL EDUCATION,
--     ASSOCIATION', Washington DC — the comma is in the FEC source, and the
--     filer marked entity_type IND, which is exactly why our ingest typed
--     these rows person. This is the union funding its own super PAC from
--     treasury. Merged into the NATIONAL EDUCATION ASSOCIATION organization
--     (ad028567). Survivor: $44.28M given.
--
--   ASSOCIATION OF REALTORS, NATIONAL ($10.23M, 25 rows)
--     Every receipt is a transfer to NATIONAL ASSOCIATION OF REALTORS
--     CONGRESSIONAL FUND (C00488742), 2015-2016. FEC names the contributor
--     'ASSOCIATION OF REALTORS, NATIONAL', Chicago IL — NAR headquarters —
--     again misfiled IND. The trade association funding its own super PAC.
--     Merged into NATIONAL ASSOCIATION OF REALTORS (463d8bdc).
--     Survivor: $90.28M given.
--
--   DNC SERVICES CORPORATION/ DEMOCRATIC NATIONAL COMMITTEE ($4.00M) and
--   DNC SERVICES CORPORATION.COMDEMOCRACTIC NATIONAL COMMITTEE ($1.00M)
--     Three 2016 transfers to the DSCC. The DSCC's filings carry
--     contributor_id C00010603 on the receipts themselves — the DNC's own
--     committee id, the strongest evidence class there is. Merged into the
--     DNC canonical from migration 135 (5bdede9c). Survivor: $88.74M given.
--
-- All five dupes carried zero relationships, zero received rows, zero
-- pac_attribution references, zero external_ids and no leaderboard entries —
-- donor-side donation rows only — so the merge is the minimal form.
--
-- What remains on the worksheet after this: ~728 rows totalling ~$34M, none
-- above $1M, which stay under review per the standing rule.
--
-- Idempotent: keys on dupe ids a first run deletes.

delete from donations a using donations b
where a.donor_id in ('82cd2f16-a7ac-45aa-9649-836af46752c6','86865067-a549-4d43-ae9c-6fc320e1cd61')
  and b.donor_id = 'ad028567-d653-4b2a-a29a-74ee63122fbf'
  and a.recipient_id = b.recipient_id and a.amount = b.amount and a.date = b.date;
delete from donations a using donations b
where a.donor_id = '04f1632f-1ef8-4365-9313-6d7a8020a71e'
  and b.donor_id = '463d8bdc-df46-468f-98db-4c0e5657fcf0'
  and a.recipient_id = b.recipient_id and a.amount = b.amount and a.date = b.date;
delete from donations a using donations b
where a.donor_id in ('a3a6a343-05a3-4e05-8661-3d86e434cfa0','cc701963-c1d5-4ac8-aedf-88fe4c872f6b')
  and b.donor_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92'
  and a.recipient_id = b.recipient_id and a.amount = b.amount and a.date = b.date;

update donations set donor_id = 'ad028567-d653-4b2a-a29a-74ee63122fbf'
  where donor_id in ('82cd2f16-a7ac-45aa-9649-836af46752c6','86865067-a549-4d43-ae9c-6fc320e1cd61');
update donations set donor_id = '463d8bdc-df46-468f-98db-4c0e5657fcf0'
  where donor_id = '04f1632f-1ef8-4365-9313-6d7a8020a71e';
update donations set donor_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92'
  where donor_id in ('a3a6a343-05a3-4e05-8661-3d86e434cfa0','cc701963-c1d5-4ac8-aedf-88fe4c872f6b');

delete from entities where id in
 ('82cd2f16-a7ac-45aa-9649-836af46752c6','86865067-a549-4d43-ae9c-6fc320e1cd61',
  '04f1632f-1ef8-4365-9313-6d7a8020a71e','a3a6a343-05a3-4e05-8661-3d86e434cfa0',
  'cc701963-c1d5-4ac8-aedf-88fe4c872f6b');

select refresh_homepage_stats_cache();
