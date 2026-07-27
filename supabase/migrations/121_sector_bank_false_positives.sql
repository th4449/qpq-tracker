-- 121_sector_bank_false_positives.sql
--
-- "bank" earns a finance tag as a generic term in assign-sector-tags.js, which
-- means the charity exclusion applies to it. That list was not complete: it
-- covered food, diaper, clothing, toy, book, milk, seed, blood, organ and time
-- banks but not furniture banks, of which there are nine, nor a beef bank. And
-- nothing vetoed the surname: BANKS FOR SENATE, BANKS VICTORY FUND and BANKS
-- FOR IN SENATE REPUBLICAN NOMINEE FUND 2024 are Jim Banks's campaign
-- committees. Canadian Bank Note Company prints banknotes.
--
-- 14 tags removed. The rules in the script are corrected in the same commit so
-- the next run does not put them back.

update entities
set sectors = array_remove(sectors, 'finance_banking')
where id in (
  '25596cc8-00d4-46a5-8abf-49b052af4e9d'   -- BANKS FOR IN SENATE REPUBLICAN NOMINEE FUND 2024,
  '19e74da5-caee-4155-8750-8885a49df5a6'   -- BANKS FOR SENATE,
  'f10b96d7-8af2-44ff-a2b3-a05adc4990ae'   -- BANKS VICTORY FUND,
  '9fc2a6f2-1771-4522-9797-c057666bfe73'   -- BEEF BANK COLORADO INC,
  'f59fe52a-0da1-43b3-a156-20cd4c6dff4d'   -- BRIDGING AZ FURNITURE BANK INC,
  '5ec8ed39-251d-4440-95e8-d10102f9b4e0'   -- Canadian Bank Note Company, Ltd.,
  '188053f6-5482-472c-ab52-cf551aa571f4'   -- CHICAGO FURNITURE BANK INC,
  '66fbc540-ce2b-42b9-b945-ca9abef1344c'   -- CLEVELAND FURNITURE BANK,
  '6b83bb94-9c95-4b18-aac4-ea9c518c28fb'   -- COMMUNITY FURNITURE BANK INC,
  '8f27ab2c-daa2-4046-bbde-92859abb4500'   -- DALLAS FURNITURE BANK,
  '08533456-d867-461a-8da3-42861dd8237f'   -- FURNITURE BANK OF CENTRAL OHIO,
  '47559ac6-9b02-42d9-9b6d-6cf5c4f3f7aa'   -- MUSTARD SEED FURNITURE BANK OF FW,
  '9c250734-2a22-4208-807d-06e45b436879'   -- NEW LIFE FURNITURE BANK,
  'b82cb107-8bdb-4e9b-804d-985a87827389'   -- NW FURNITURE BANK
)
and sectors @> array['finance_banking']::text[];
