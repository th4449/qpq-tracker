-- 157_government_body_dedup.sql
--
-- The 239 government_body rows came from three ingests that each spelled
-- agencies their own way: federalregister.gov ("Treasury Department",
-- "Justice Department"), USASpending ("Department of the Treasury",
-- "Department of Justice") and regulations.gov docket acronyms ("TREAS",
-- "SEC", "EPA" — 22 rows, every one tagged with the crypto sector because
-- they were minted from crypto dockets). The Regulatory Capture page listed
-- all of them as separate agencies, and an official recorded on one spelling
-- was invisible on the other.
--
-- Canonical spelling is the full "Department of X" / full agency name. The
-- Federal Register rows' issued_rule edges and fr_agency_slug move onto the
-- canonical row through merge_entities (migration 156). The acronym rows lose
-- the sector tag they were minted with before merging, so it does not pollute
-- the survivor. Four Federal Register spellings with no duplicate are renamed
-- to the agency's own name. Idempotent: a pair whose duplicate is gone is
-- skipped, a rename whose target exists is skipped.

do $$
declare
  pairs text[][] := array[
    ['Agriculture Department', 'Department of Agriculture'],
    ['Commerce Department', 'Department of Commerce'],
    ['Defense Department', 'Department of Defense'],
    ['DOD', 'Department of Defense'],
    ['Education Department', 'Department of Education'],
    ['Energy Department', 'Department of Energy'],
    ['DOE', 'Department of Energy'],
    ['Health and Human Services Department', 'Department of Health and Human Services'],
    ['Homeland Security Department', 'Department of Homeland Security'],
    ['DHS', 'Department of Homeland Security'],
    ['Housing and Urban Development Department', 'Department of Housing and Urban Development'],
    ['Interior Department', 'Department of the Interior'],
    ['Justice Department', 'Department of Justice'],
    ['U.S. Department of Justice', 'Department of Justice'],
    ['State Department', 'Department of State'],
    ['Transportation Department', 'Department of Transportation'],
    ['Treasury Department', 'Department of the Treasury'],
    ['US DEPARTMENT OF TREASURY', 'Department of the Treasury'],
    ['TREAS', 'Department of the Treasury'],
    ['Veterans Affairs Department', 'Department of Veterans Affairs'],
    ['Office of the Secretary of War', 'Department of Defense'],
    ['Centers for Medicare and Medicaid Services', 'Centers for Medicare & Medicaid Services'],
    ['Federal Reserve', 'Federal Reserve System'],
    ['Government Ethics Office', 'Office of Government Ethics'],
    ['OCC', 'Office of the Comptroller of the Currency'],
    ['FINCEN', 'Financial Crimes Enforcement Network'],
    ['CFPB', 'Consumer Financial Protection Bureau'],
    ['FDIC', 'Federal Deposit Insurance Corporation'],
    ['FEC', 'Federal Election Commission'],
    ['FTC', 'Federal Trade Commission'],
    ['FERC', 'Federal Energy Regulatory Commission'],
    ['FEMA', 'Federal Emergency Management Agency'],
    ['FRTIB', 'Federal Retirement Thrift Investment Board'],
    ['STB', 'Surface Transportation Board'],
    ['USCIS', 'U.S. Citizenship and Immigration Services'],
    ['BIS', 'Industry and Security Bureau'],
    ['EBSA', 'Employee Benefits Security Administration'],
    ['SEC', 'Securities and Exchange Commission'],
    ['CFTC', 'Commodity Futures Trading Commission'],
    ['EPA', 'Environmental Protection Agency']
  ];
  acronyms text[] := array['DOD','DOE','DHS','TREAS','OCC','FINCEN','CFPB','FDIC','FEC','FTC',
                           'FERC','FEMA','FRTIB','STB','USCIS','BIS','EBSA','SEC','CFTC','EPA','IRS','EAB'];
  i integer;
  dup_id uuid;
  canon_id uuid;
begin
  -- The acronym rows were minted from crypto dockets; the tag says nothing
  -- about the agency.
  update entities set sectors = array_remove(sectors, 'crypto')
   where type = 'government_body' and name = any(acronyms);

  for i in 1 .. array_length(pairs, 1) loop
    select id into dup_id from entities where type = 'government_body' and name = pairs[i][1] limit 1;
    select id into canon_id from entities where type = 'government_body' and name = pairs[i][2] limit 1;
    if dup_id is not null and canon_id is not null and dup_id <> canon_id then
      perform merge_entities(dup_id, canon_id);
    end if;
  end loop;
end $$;

-- Federal Register spellings with no duplicate: use the agency's own name.
update entities set name = 'Department of Labor'
 where type = 'government_body' and name = 'Labor Department'
   and not exists (select 1 from entities where type = 'government_body' and lower(name) = 'department of labor');
update entities set name = 'Internal Revenue Service'
 where type = 'government_body' and name = 'IRS'
   and not exists (select 1 from entities where type = 'government_body' and lower(name) = 'internal revenue service');
update entities set name = 'Office of Management and Budget'
 where type = 'government_body' and name = 'Management and Budget Office'
   and not exists (select 1 from entities where type = 'government_body' and lower(name) = 'office of management and budget');
update entities set name = 'Office of Personnel Management'
 where type = 'government_body' and name = 'Personnel Management Office'
   and not exists (select 1 from entities where type = 'government_body' and lower(name) = 'office of personnel management');
update entities set name = 'Office of the United States Trade Representative'
 where type = 'government_body' and name = 'Trade Representative, Office of United States'
   and not exists (select 1 from entities where type = 'government_body' and lower(name) = 'office of the united states trade representative');
