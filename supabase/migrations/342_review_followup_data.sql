-- 342: data follow-ups to the review of 2026-11-23.
--
-- 1. FEC committee types for the committees on the leaderboards (F16). The
--    leaderboard page reads metadata.fec_committee_type to label a candidate's
--    campaign committee and a party committee; 47 of the committees listed had
--    an FEC id and no type. Types are from the FEC committee record on
--    2026-11-23. Two presidential committees have since converted to PACs and
--    keep the type they held in the 2024 campaign.
update entities e set
  metadata = e.metadata || jsonb_build_object('fec_committee_type', v.t, 'fec_committee_type_source', 'FEC committee record, 2026-11-23')
from (values
  ('C00848440','O'),('C00042366','Y'),('C00027466','Y'),('C00484642','O'),('C00836221','O'),('C00797670','Q'),('C00835959','O'),
  ('C00504530','W'),('C00669259','V'),('C00844613','O'),('C00770941','N'),('C00490847','O'),('C00786624','O'),('C00831925','N'),
  ('C00010603','Y'),('C00489815','O'),('C00075820','Y'),('C00825851','O'),('C00545830','N'),('C00687103','V'),('C00488742','O'),
  ('C00838912','N'),('C00000935','Y'),('C00849729','O'),('C00019331','Y'),('C00658476','N'),('C00744946','N'),('C00858373','N'),
  ('C00821439','V'),('C00487470','O'),('C00487363','O'),('C00571703','O'),('C00799031','O'),('C00768200','N'),('C00837518','N'),
  ('C00770180','N'),('C00003418','Y'),('C00867036','O'),('C00688655','O'),('C00580068','W'),('C00873893','N'),('C00578609','N'),
  ('C00486845','O'),('C00867937','N'),('C00495028','W')
) as v(cid, t)
where e.external_ids->>'fec_committee_id' = v.cid
  and coalesce(e.metadata->>'fec_committee_type', '') = '';

update entities e set
  metadata = e.metadata || jsonb_build_object(
    'fec_committee_type', 'P',
    'fec_committee_type_source', 'Presidential campaign committee in the 2024 cycle',
    'fec_committee_type_note', v.note)
from (values
  ('C00828541', 'Donald J. Trump for President 2024, Inc. was the principal campaign committee of the 2024 campaign. It converted to a PAC after the election and the FEC record now reads NEVER SURRENDER, INC., type Q.'),
  ('C00833392', 'Nikki Haley for President was a presidential committee in the 2024 cycle (FEC 2024 totals, type P). It converted to a PAC and the FEC record now reads SFA ACTION, type Q.')
) as v(cid, note)
where e.external_ids->>'fec_committee_id' = v.cid;

-- 2. Office descriptions (F13). 668 people were described as "Member of
--    Congress". 165 of them are not in the current roster and are in the
--    historical one (unitedstates/congress-legislators, fetched 2026-11-23);
--    their description now gives the chamber, the state and when they left.
--    One (bioguide "S441") is in neither roster and loses the description.
update entities e set
  description = case when v.chamber = 'sen' then 'Former U.S. Senator' else 'Former U.S. Representative' end
                || ' (' || v.st || '; left office ' || to_char(v.ended::date, 'FMMonth YYYY') || ')',
  metadata = e.metadata || jsonb_build_object(
    'description_previous', e.description,
    'description_corrected_on', '2026-11-23',
    'description_source', 'unitedstates/congress-legislators, fetched 2026-11-23')
from (values
('W000813','rep','IN','2022-08-03'),('C001111','rep','FL','2022-08-31'),('D000610','rep','FL','2022-09-30'),('M001200','rep','VA','2022-11-28'),('B001270','rep','CA','2023-01-03'),
('B000755','rep','TX','2023-01-03'),('B001274','rep','AL','2023-01-03'),('B001135','sen','NC','2023-01-03'),('B001251','rep','NC','2022-12-30'),('C000266','rep','OH','2023-01-03'),
('C000754','rep','TN','2023-01-03'),('D000191','rep','OR','2023-01-03'),('D000482','rep','PA','2022-12-31'),('G000563','rep','OH','2023-01-03'),('G000552','rep','TX','2023-01-03'),
('H001053','rep','MO','2023-01-03'),('H001056','rep','WA','2023-01-03'),('K000188','rep','WI','2023-01-03'),('K000378','rep','IL','2023-01-03'),('L000559','rep','RI','2023-01-03'),
('L000174','sen','VT','2023-01-03'),('L000576','rep','MO','2023-01-03'),('M000087','rep','NY','2023-01-03'),('M001180','rep','WV','2023-01-03'),('M001166','rep','CA','2023-01-03'),
('P000601','rep','MS','2023-01-03'),('P000593','rep','CO','2023-01-03'),('P000449','sen','OH','2023-01-03'),('P000523','rep','NC','2023-01-03'),('R000486','rep','CA','2023-01-03'),
('R000515','rep','IL','2023-01-03'),('S001180','rep','OR','2023-01-03'),('S000320','sen','AL','2023-01-03'),('S001165','rep','NJ','2023-01-03'),('S001175','rep','CA','2023-01-03'),
('T000461','sen','PA','2023-01-03'),('U000031','rep','MI','2023-01-03'),('Y000062','rep','KY','2023-01-03'),('L000579','rep','CA','2023-01-03'),('D000619','rep','IL','2023-01-03'),
('B001286','rep','IL','2023-01-03'),('M001185','rep','NY','2023-01-03'),('R000597','rep','SC','2023-01-03'),('H001071','rep','GA','2023-01-03'),('L000581','rep','MI','2023-01-03'),
('Z000017','rep','NY','2023-01-03'),('R000602','rep','NY','2023-01-03'),('K000386','rep','NY','2023-01-03'),('O000171','rep','AZ','2023-01-03'),('L000586','rep','FL','2023-01-03'),
('M001202','rep','FL','2023-01-03'),('D000627','rep','FL','2023-01-03'),('H001074','rep','IN','2023-01-03'),('B001304','rep','MD','2023-01-03'),('C001109','rep','WY','2023-01-03'),
('L000588','rep','PA','2023-01-03'),('K000368','rep','AZ','2023-01-03'),('A000378','rep','IA','2023-01-03'),('L000592','rep','MI','2023-01-03'),('M001203','rep','NJ','2023-01-03'),
('G000588','rep','OH','2023-01-03'),('L000591','rep','VA','2023-01-03'),('K000395','rep','PA','2023-01-03'),('J000020','rep','NY','2023-01-03'),('B001312','rep','GA','2023-01-03'),
('K000396','rep','HI','2023-01-03'),('N000192','rep','IL','2023-01-03'),('M001186','rep','MI','2023-01-03'),('C001104','rep','NC','2023-01-03'),('H001084','rep','NM','2023-01-03'),
('J000306','rep','NY','2023-01-03'),('C001128','rep','CA','2023-01-03'),('F000473','rep','TX','2023-01-03'),('I000024','sen','OK','2023-01-03'),('S001197','sen','NE','2023-01-08'),
('C001084','rep','RI','2023-05-31'),('S001192','rep','UT','2023-09-15'),('S001222','rep','NY','2023-12-01'),('M001165','rep','CA','2023-12-31'),('J000292','rep','OH','2024-01-21'),
('H001038','rep','NY','2024-02-02'),('P000604','rep','NJ','2024-04-24'),('B001297','rep','CO','2024-03-22'),('G000579','rep','WI','2024-04-24'),('J000032','rep','TX','2024-07-19'),
('P000096','rep','NJ','2024-08-21'),('M000639','sen','NJ','2024-08-20'),('G000578','rep','FL','2024-11-13'),('B001320','sen','CA','2024-12-08'),('A000377','rep','ND','2024-12-14'),
('C000141','sen','MD','2025-01-03'),('C000174','sen','DE','2025-01-03'),('C001070','sen','PA','2025-01-03'),('S000770','sen','MI','2025-01-03'),('T000464','sen','MT','2025-01-03'),
('M001183','sen','WV','2025-01-03'),('B000574','rep','OR','2025-01-03'),('B001275','rep','IN','2025-01-03'),('B001248','rep','TX','2025-01-03'),('D000615','rep','SC','2025-01-03'),
('E000215','rep','CA','2025-01-03'),('G000377','rep','TX','2025-01-03'),('L000564','rep','CO','2025-01-03'),('L000551','rep','CA','2025-01-03'),('L000569','rep','MO','2025-01-03'),
('M001156','rep','NC','2025-01-03'),('M001159','rep','WA','2025-01-03'),('N000179','rep','CA','2025-01-03'),('P000599','rep','FL','2025-01-03'),('R000576','rep','MD','2025-01-03'),
('S001168','rep','MD','2025-01-03'),('S001191','sen','AZ','2025-01-03'),('C001097','rep','CA','2025-01-03'),('K000380','rep','MI','2025-01-03'),('K000382','rep','NH','2025-01-03'),
('W000815','rep','OH','2025-01-03'),('C001090','rep','PA','2025-01-03'),('K000381','rep','WA','2025-01-03'),('G000577','rep','LA','2025-01-03'),('M001195','rep','WV','2025-01-03'),
('F000465','rep','GA','2025-01-03'),('L000589','rep','AZ','2025-01-03'),('W000826','rep','PA','2025-01-03'),('P000615','rep','IN','2025-01-03'),('T000483','rep','MD','2025-01-03'),
('P000616','rep','MN','2025-01-03'),('A000376','rep','TX','2025-01-03'),('S001209','rep','VA','2025-01-03'),('W000825','rep','VA','2025-01-03'),('B001310','sen','IN','2025-01-03'),
('R000615','sen','UT','2025-01-03'),('B001311','rep','NC','2025-01-03'),('G000061','rep','CA','2025-01-03'),('C001054','rep','AL','2025-01-03'),('S001135','rep','CA','2025-01-03'),
('L000266','rep','KS','2025-01-03'),('R000103','rep','MT','2025-01-03'),('M001135','rep','NC','2025-01-03'),('G000595','rep','VA','2025-01-03'),('P000619','rep','AK','2025-01-03'),
('D000633','rep','CA','2025-01-03'),('C001134','rep','CO','2025-01-03'),('N000194','rep','NC','2025-01-03'),('J000308','rep','NC','2024-12-31'),('D000632','rep','NY','2025-01-03'),
('M001221','rep','NY','2025-01-03'),('W000828','rep','NY','2025-01-03'),('C001135','rep','OR','2025-01-03'),('L000604','rep','CO','2025-01-03'),('L000605','rep','TX','2025-01-03'),
('V000137','sen','OH','2025-01-09'),('R000595','sen','FL','2025-01-20'),('W000823','rep','FL','2025-01-20'),('G000551','rep','AZ','2025-03-13'),('C001078','rep','VA','2025-05-21'),
('G000590','rep','TN','2025-07-21'),('S001207','rep','NJ','2025-11-20'),('G000596','rep','GA','2026-01-05'),('L000578','rep','CA','2026-01-05'),('M001190','sen','OK','2026-03-23'),
('S001193','rep','CA','2026-04-14'),('G000594','rep','TX','2026-04-14'),('C001127','rep','FL','2026-04-21'),('S001157','rep','GA','2026-04-21'),('G000359','sen','SC','2026-07-11')
) as v(bio, chamber, st, ended)
where e.type = 'person' and e.description = 'Member of Congress' and e.external_ids->>'bioguide' = v.bio;

update entities set
  description = null,
  metadata = metadata || jsonb_build_object(
    'description_previous', description,
    'description_corrected_on', '2026-11-23',
    'description_note', 'Described as Member of Congress with bioguide S441, which is in neither the current nor the historical congressional roster; description removed pending identification')
where type = 'person' and description = 'Member of Congress' and external_ids->>'bioguide' = 'S441';

-- 3. Industry tags on candidate, party and leadership committees (L6,
--    engineering invariant 6). A committee the FEC codes as a candidate
--    committee (type H, S, P), a party committee (X, Y, Z) or as principal,
--    authorized, leadership or joint fundraising (designation P, A, D, J) is
--    not a member of an industry. The tags made gifts to those committees look
--    like transfers inside the sector. The earlier tags are kept in metadata.
--    326 entities on 2026-11-23.
update entities set
  sectors = '{}'::text[],
  metadata = metadata || jsonb_build_object('sectors_previous', to_jsonb(sectors), 'sectors_removed_in', '342')
where type in ('pac', 'organization')
  and sectors is not null and array_length(sectors, 1) > 0
  and (coalesce(metadata->>'fec_committee_type', '') in ('H', 'S', 'P', 'X', 'Y', 'Z')
       or coalesce(metadata->>'fec_committee_designation', '') in ('P', 'A', 'D', 'J')
       or metadata->>'fec_candidate_id' is not null);
