-- 277_audit_entity_and_donation_repairs.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
-- Sections 11c, 11d and 11e (the three table-wide updates) were run as
-- pg_cron one-off jobs the same day; their SQL is at the end of the file.
--
-- Database-wide audit, pass 1 of 3 (277 entities and donations, 278 outcomes,
-- 279 archives and merges approved separately). Every change here is a
-- correction that moves no money out of the database: names, keys, types,
-- offices, descriptions, and donor or recipient repoints where the FEC line
-- names the real party. The findings and their sources are recorded in
-- docs/reports/data-center-study/WORK-PLAN.md (audit section).

begin;

-- ---------------------------------------------------------------------------
-- 1. 439 members of Congress stored under a bare surname ("Slotkin", "Self")
--    take their official full name from the congress-legislators crosswalk
--    (legislators-current.json and legislators-historical.json, id.bioguide
--    -> name.official_full). The surname is kept in metadata.short_name.
--    A rename that would collide with an existing person row is skipped and
--    left for the merge pass.
-- ---------------------------------------------------------------------------
with v(bio, full_name) as (values
('R000599','Raul Ruiz'),
('W000815','Brad R. Wenstrup'),
('S001209','Abigail Davis Spanberger'),
('K000380','Daniel T. Kildee'),
('S001168','John P. Sarbanes'),
('V000136','Gabe Vasquez'),
('H001067','Richard Hudson'),
('G000604','Maggie Goodlander'),
('B001328','Everton Blair Jr.'),
('W000832','Aisha Wahab'),
('E000215','Anna G. Eshoo'),
('P000197','Nancy Pelosi'),
('L000601','Greg Landsman'),
('S001216','Kim Schrier'),
('P000619','Mary Sattler Peltola'),
('N000190','Ralph Norman'),
('S001193','Eric Swalwell'),
('G000600','Marie Gluesenkamp Perez'),
('T000472','Mark Takano'),
('S001208','Elissa Slotkin'),
('T000165','Thomas P. Tiffany'),
('C001114','John R. Curtis'),
('W000798','Tim Walberg'),
('V000129','David G. Valadao'),
('C001053','Tom Cole'),
('S001200','Darren Soto'),
('R000614','Chip Roy'),
('S001207','Mikie Sherrill'),
('T000483','David J. Trone'),
('P000616','Dean Phillips'),
('W000826','Susan Wild'),
('N000179','Grace F. Napolitano'),
('P000609','Gary J. Palmer'),
('N000189','Dan Newhouse'),
('W000800','Peter Welch'),
('B001286','Cheri Bustos'),
('K000386','John Katko'),
('M001196','Seth Moulton'),
('G000576','Glenn Grothman'),
('H001081','Jahana Hayes'),
('L000569','Blaine Luetkemeyer'),
('G000565','Paul A. Gosar'),
('C001118','Ben Cline'),
('F000471','Scott Fitzgerald'),
('J000298','Pramila Jayapal'),
('H001058','Bill Huizenga'),
('W000804','Robert J. Wittman'),
('O000175','Andrew Ogles'),
('P000599','Bill Posey'),
('C001119','Angie Craig'),
('L000583','Barry Loudermilk'),
('F000476','Maxwell Frost'),
('P000605','Scott Perry'),
('L000599','Michael Lawler'),
('F000246','Pat Fallon'),
('K000009','Marcy Kaptur'),
('M000194','Nancy Mace'),
('M001184','Thomas Massie'),
('O000086','Burgess Owens'),
('B001298','Don Bacon'),
('R000103','Matthew M. Rosendale, Sr.'),
('P000615','Greg Pence'),
('S000168','Maria Elvira Salazar'),
('M001199','Brian J. Mast'),
('B001299','Jim Banks'),
('F000466','Brian K. Fitzpatrick'),
('D000530','Christopher R. Deluzio'),
('F000474','Mike Flood'),
('C001129','Mike Collins'),
('P000034','Frank Pallone, Jr.'),
('P000048','August Pfluger'),
('Q000023','Mike Quigley'),
('R000576','C. A. Dutch Ruppersberger'),
('S001218','Melanie A. Stansbury'),
('T000482','Lori Trahan'),
('V000081','Nydia M. Velázquez'),
('B001282','Andy Barr'),
('W000823','Michael Waltz'),
('A000376','Colin Z. Allred'),
('D000626','Warren Davidson'),
('M001156','Patrick T. McHenry'),
('C001131','Greg Casar'),
('N000188','Donald Norcross'),
('S001224','Keith Self'),
('G000377','Kay Granger'),
('T000480','William R. Timmons IV'),
('G000583','Josh Gottheimer'),
('M001136','Lisa C. McClain'),
('S001196','Elise M. Stefanik'),
('T000468','Dina Titus'),
('M001206','Joseph D. Morelle'),
('N000026','Troy E. Nehls'),
('W000812','Ann Wagner'),
('L000595','Julia Letlow'),
('A000375','Jodey C. Arrington'),
('B001295','Mike Bost'),
('H000874','Steny H. Hoyer'),
('F000475','Brad Finstad'),
('F000446','Randy Feenstra'),
('S001215','Haley M. Stevens'),
('L000606','George Latimer'),
('P000622','Jimmy Patronis'),
('B001326','Janelle S. Bynum'),
('M001218','Richard McCormick'),
('L000588','Conor Lamb'),
('I000058','Glenn Ivey'),
('B000825','Lauren Boebert'),
('B000755','Kevin Brady'),
('A000378','Cynthia Axne'),
('S000250','Pete Sessions'),
('K000188','Ron Kind'),
('L000591','Elaine G. Luria'),
('B001312','Carolyn Bourdeaux'),
('K000378','Adam Kinzinger'),
('K000396','Kaiali’i Kahele'),
('J000294','Hakeem S. Jeffries'),
('H001053','Vicky Hartzler'),
('L000576','Billy Long'),
('S000929','Victoria Spartz'),
('R000515','Bobby L. Rush'),
('P000620','Brittany Pettersen'),
('C000754','Jim Cooper'),
('L000589','Debbie Lesko'),
('R000606','Jamie Raskin'),
('L000559','James R. Langevin'),
('H001084','Yvette Herrell'),
('D000627','Val Butler Demings'),
('M001227','Jennifer L. McClellan'),
('F000473','Mayra Flores'),
('S001199','Lloyd Smucker'),
('B001274','Mo Brooks'),
('C001097','Tony Cárdenas'),
('M001195','Alexander X. Mooney'),
('H001074','Trey Hollingsworth'),
('W000813','Jackie Walorski'),
('M001200','A. Donald McEachin'),
('M000871','Tracey Mann'),
('P000593','Ed Perlmutter'),
('M001165','Kevin McCarthy'),
('H001068','Jared Huffman'),
('S001165','Albio Sires'),
('M001240','Addison P. McDowell'),
('R000486','Lucille Roybal-Allard'),
('N000015','Richard E. Neal'),
('K000405','Brad Knott'),
('C000266','Steve Chabot'),
('D000610','Theodore E. Deutch'),
('B001297','Ken Buck'),
('T000481','Rashida Tlaib'),
('M001166','Jerry McNerney'),
('M001180','David B. McKinley'),
('C001128','Connie Conway'),
('F000482','Julie Fedorchak'),
('S001150','Adam B. Schiff'),
('Z000017','Lee M. Zeldin'),
('B001321','Tom Barrett'),
('J000306','Mondaire Jones'),
('M001194','John R. Moolenaar'),
('N000192','Marie Newman'),
('V000138','Eugene Simon Vindman'),
('R000621','Emily Randall'),
('J000311','Brian Jack'),
('S001212','Pete Stauber'),
('G000605','Adam Gray'),
('M001241','Dave Min'),
('O000019','Jay Obernolte'),
('L000566','Robert E. Latta'),
('M000312','James P. McGovern'),
('M001228','Celeste Maloy'),
('P000607','Mark Pocan'),
('C001135','Lori Chavez-DeRemer'),
('E000294','Tom Emmer'),
('M001225','Kevin Mullin'),
('S001220','Dale W. Strong'),
('L000603','Morgan Luttrell'),
('P000096','Bill Pascrell, Jr.'),
('S001176','Steve Scalise'),
('V000131','Marc A. Veasey'),
('S001183','David Schweikert'),
('M001229','LaMonica McIver'),
('P000621','Nellie Pou'),
('S001229','Jefferson Shreve'),
('S001188','Marlin A. Stutzman'),
('B001322','Michael Baumgartner'),
('W000187','Maxine Waters'),
('B001305','Ted Budd'),
('W000825','Jennifer Wexton'),
('M001234','Kelly Morrison'),
('K000395','Fred Keller'),
('B001251','G. K. Butterfield'),
('M001186','Peter Meijer'),
('R000619','Michael A. Rulli'),
('R000579','Patrick Ryan'),
('M001137','Gregory W. Meeks'),
('S001231','Lateefah Simon'),
('U000031','Fred Upton'),
('O000172','Alexandria Ocasio-Cortez'),
('M001230','Ryan Mackenzie'),
('E000298','Ron Estes'),
('F000484','Randy Fine'),
('M001157','Michael T. McCaul'),
('P000601','Steven M. Palazzo'),
('L000579','Alan S. Lowenthal'),
('C001084','David N. Cicilline'),
('S001175','Jackie Speier'),
('Y000062','John A. Yarmuth'),
('R000612','John W. Rose'),
('H001099','Mike Haridopolos'),
('P000597','Chellie Pingree'),
('D000191','Peter A. DeFazio'),
('G000558','Brett Guthrie'),
('B001270','Karen Bass'),
('G000591','Michael Guest'),
('B001327','Robert P. Bresnahan, Jr.'),
('S001180','Kurt Schrader'),
('J000289','Jim Jordan'),
('P000618','Katie Porter'),
('O000171','Tom O’Halleran'),
('B001323','Nicholas J. Begich III'),
('G000579','Mike Gallagher'),
('C001111','Charlie Crist'),
('J000307','John James'),
('E000297','Adriano Espaillat'),
('G000552','Louie Gohmert'),
('P000604','Donald M. Payne, Jr.'),
('L000581','Brenda L. Lawrence'),
('K000368','Ann Kirkpatrick'),
('K000400','Sydney Kamlager-Dove'),
('C001109','Liz Cheney'),
('W000829','Tony Wied'),
('S001222','George Santos'),
('S001190','Bradley Scott Schneider'),
('C001104','Madison Cawthorn'),
('A000055','Robert B. Aderholt'),
('G000563','Bob Gibbs'),
('M001203','Tom Malinowski'),
('L000564','Doug Lamborn'),
('M001238','Sarah McBride'),
('A000381','Yassamin Ansari'),
('M001226','Robert Menendez'),
('D000216','Rosa L. DeLauro'),
('H001095','Wesley Hunt'),
('K000381','Derek Kilmer'),
('T000487','Jill N. Tokuda'),
('H001096','Harriet M. Hageman'),
('N000002','Jerrold Nadler'),
('S001226','Andrea Salinas'),
('M001188','Grace Meng'),
('R000620','Luz M. Rivas'),
('S001230','Suhas Subramanyam'),
('R000603','David Rouzer'),
('M001216','Cory Mills'),
('N000191','Joe Neguse'),
('K000391','Raja Krishnamoorthi'),
('K000392','David Kustoff'),
('M000317','Nicole Malliotakis'),
('T000469','Paul Tonko'),
('R000610','Guy Reschenthaler'),
('C000537','James E. Clyburn'),
('N000194','Wiley Nickel'),
('L000598','Nick LaLota'),
('L000600','Nicholas A. Langworthy'),
('C001123','Gilbert Ray Cisneros, Jr.'),
('S001192','Chris Stewart'),
('W000830','George Whitesides'),
('D000634','Troy Downing'),
('G000602','Laura Gillen'),
('T000490','David J. Taylor'),
('L000607','Sam T. Liccardo'),
('S001223','Emilia Strong Sykes'),
('B001248','Michael C. Burgess'),
('E000246','Chuck Edwards'),
('L000582','Ted Lieu'),
('S000344','Brad Sherman'),
('B000668','Cliff Bentz'),
('F000470','Michelle Fischbach'),
('M001208','Lucy McBath'),
('C001069','Joe Courtney'),
('D000633','John S. Duarte'),
('M001215','Mariannette Miller-Meeks'),
('F000465','A. Drew Ferguson IV'),
('M001233','Mark B. Messmer'),
('C001116','Andrew S. Clyde'),
('F000469','Russ Fulcher'),
('D000615','Jeff Duncan'),
('C001063','Henry Cuellar'),
('F000468','Lizzie Fletcher'),
('O000173','Ilhan Omar'),
('D000197','Diana DeGette'),
('H001086','Diana Harshbarger'),
('U000040','Lauren Underwood'),
('M001221','Marcus J. Molinaro'),
('O000177','Robert F. Onder, Jr.'),
('F000481','Shomari Figures'),
('O000176','Johnny Olszewski, Jr.'),
('K000389','Ro Khanna'),
('T000491','Derek Tran'),
('S001205','Mary Gay Scanlon'),
('L000266','Jake LaTurner'),
('S001201','Thomas R. Suozzi'),
('S001156','Linda T. Sánchez'),
('M001177','Tom McClintock'),
('H001085','Chrissy Houlahan'),
('K000382','Ann M. Kuster'),
('S001135','Michelle Steel'),
('G000551','Raúl M. Grijalva'),
('S001225','Eric Sorensen'),
('T000488','Shri Thanedar'),
('V000130','Juan Vargas'),
('W000821','Bruce Westerman'),
('I000056','Darrell Issa'),
('P000608','Scott H. Peters'),
('L000585','Darin LaHood'),
('H001091','Ashley Hinson'),
('T000478','Claudia Tenney'),
('R000609','John H. Rutherford'),
('Z000018','Ryan K. Zinke'),
('Y000067','Rudy Yakym III'),
('R000305','Deborah K. Ross'),
('M001214','Frank J. Mrvan'),
('S001159','Marilyn Strickland'),
('C001059','Jim Costa'),
('S001214','W. Gregory Steube'),
('B001306','Troy Balderson'),
('P000617','Ayanna Pressley'),
('S001213','Bryan Steil'),
('M001163','Doris O. Matsui'),
('S001211','Greg Stanton'),
('B001292','Donald S. Beyer, Jr.'),
('C001117','Sean Casten'),
('M000687','Kweisi Mfume'),
('K000375','William R. Keating'),
('S001148','Michael K. Simpson'),
('W000809','Steve Womack'),
('S001185','Terri A. Sewell'),
('H001047','James A. Himes'),
('S001145','Janice D. Schakowsky'),
('M001143','Betty McCollum'),
('F000110','Cleo Fields'),
('M001239','John J. McGuire III'),
('F000478','Russell Fry'),
('H001093','Erin Houchin'),
('M001224','Nathaniel Moran'),
('S001228','Derek Schmidt'),
('M001217','Jared Moskowitz'),
('B001309','Tim Burchett'),
('P000613','Jimmy Panetta'),
('C001137','Jeff Crank'),
('S001221','Hillary J. Scholten'),
('R000617','Delia C. Ramirez'),
('D000399','Lloyd Doggett'),
('M001220','Morgan McGarvey'),
('E000235','Mike Ezell'),
('C001068','Steve Cohen'),
('C001120','Dan Crenshaw'),
('B000574','Earl Blumenauer'),
('D000632','Anthony D’Esposito'),
('A000377','Kelly Armstrong'),
('C001126','Mike Carey'),
('B001260','Vern Buchanan'),
('G000559','John Garamendi'),
('C001108','James Comer'),
('B001285','Julia Brownley'),
('G000597','Andrew R. Garbarino'),
('B001278','Suzanne Bonamici'),
('B001281','Joyce Beatty'),
('C001072','André Carson'),
('C001039','Kat Cammack'),
('A000148','Jake Auchincloss'),
('C001130','Jasmine Crockett'),
('C001061','Emanuel Cleaver'),
('G000593','Carlos A. Gimenez'),
('C001054','Jerry L. Carl'),
('C001133','Juan Ciscomani'),
('C001087','Eric A. "Rick" Crawford'),
('C001090','Matt Cartwright'),
('D000032','Byron Donalds'),
('F000454','Bill Foster'),
('F000450','Virginia Foxx'),
('C001112','Salud O. Carbajal'),
('D000624','Debbie Dingell'),
('G000574','Ruben Gallego'),
('G000585','Jimmy Gomez'),
('B001317','Josh Brecheen'),
('A000372','Rick W. Allen'),
('A000379','Mark Alford'),
('B001257','Gus M. Bilirakis'),
('B001324','Wesley Bell'),
('A000380','Gabe Amo'),
('D000600','Mario Diaz-Balart'),
('C001055','Ed Case'),
('G000578','Matt Gaetz'),
('B001301','Jack Bergman'),
('A000371','Pete Aguilar'),
('B001291','Brian Babin'),
('B001316','Eric Burlison'),
('F000477','Valerie P. Foushee'),
('A000370','Alma S. Adams'),
('C000059','Ken Calvert'),
('C001110','J. Luis Correa'),
('B001315','Nikki Budzinski'),
('B001223','Jamaal Bowman'),
('C001078','Gerald E. Connolly'),
('E000299','Veronica Escobar'),
('F000483','Laura Friedman'),
('C001136','Herbert C. Conaway, Jr.'),
('G000568','H. Morgan Griffith'),
('D000635','Maxine Dexter'),
('H001101','Pat Harrigan'),
('M001204','Daniel Meuser'),
('P000614','Chris Pappas'),
('L000397','Zoe Lofgren'),
('M001231','John W. Mannion'),
('B001224','Cori Bush'),
('L000604','Greg Lopez'),
('F000459','Charles J. "Chuck" Fleischmann'),
('D000623','Mark DeSaulnier'),
('M001223','Seth Magaziner'),
('B001300','Nanette Diaz Barragán'),
('C001121','Jason Crow'),
('B001307','James R. Baird'),
('L000596','Anna Paulina Luna'),
('L000491','Frank D. Lucas'),
('B001318','Becca Balint'),
('L000562','Stephen F. Lynch'),
('D000616','Scott DesJarlais'),
('M001135','Kathy E. Manning'),
('B001275','Larry Bucshon'),
('D000617','Suzan K. DelBene'),
('C001115','Michael Cloud'),
('C001134','Yadira Caraveo'),
('E000071','Jake Ellzey'),
('F000480','Vince Fong'),
('E000301','Sarah Elfreth'),
('L000578','Doug LaMalfa'),
('H001066','Steven Horsford'),
('C001080','Judy Chu'),
('C001132','Elijah Crane'),
('B001287','Ami Bera')
)
update entities e
   set name = v.full_name,
       metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('short_name', e.name),
       updated_at = now()
  from v
 where e.type = 'person'
   and e.external_ids->>'bioguide' = v.bio
   and e.name !~ '\s'
   and not exists (select 1 from entities x where x.type = 'person' and x.id <> e.id and lower(x.name) = lower(v.full_name));

-- ---------------------------------------------------------------------------
-- 2. Leading spaces and doubled spaces in names (FEC and FARA loads). Three
--    rows whose trimmed name already exists are left for the merge pass.
-- ---------------------------------------------------------------------------
update entities e
   set name = regexp_replace(btrim(name), '\s{2,}', ' ', 'g'), updated_at = now()
 where (name <> btrim(name) or name ~ '\s{2,}')
   and not exists (select 1 from entities t where t.type = e.type and t.id <> e.id
                     and lower(t.name) = lower(regexp_replace(btrim(e.name), '\s{2,}', ' ', 'g')));

-- ---------------------------------------------------------------------------
-- 3. Three candidate keys written as fec_candidate_H4RI01174 (underscore for
--    colon) follow the fec_candidate:<id> convention and carry the id.
-- ---------------------------------------------------------------------------
update entities
   set external_ids = external_ids
       || jsonb_build_object('internal_key', 'fec_candidate:' || substring(external_ids->>'internal_key' from '^fec_candidate_([HSP]\d\w+)$'),
                             'fec_candidate_id', substring(external_ids->>'internal_key' from '^fec_candidate_([HSP]\d\w+)$')),
       updated_at = now()
 where external_ids->>'internal_key' ~ '^fec_candidate_[HSP]\d';

-- ---------------------------------------------------------------------------
-- 4. FEC committee ids verified against api.open.fec.gov/v1/committee/{id}.
--    PACEG (C0074633 is eight characters; the committee is C00074633, PACEG
--    COMMITTEE). The pac row "RIMENSNYDER, NELSON FREDERICK" is the committee
--    RIMENSNYDER FOR CONGRESS (C00685990), named after its candidate. The pac
--    row "IVES, J. ATWOOD" keyed fec_committee:C00271338 is a treasurer-named
--    duplicate of AMERIPAC: THE FUND FOR A GREATER AMERICA (3549026a), which
--    now carries the committee id C00271338.
-- ---------------------------------------------------------------------------
update entities
   set external_ids = external_ids || '{"fec_committee_id":"C00074633","internal_key":"fec_committee:C00074633"}'::jsonb,
       metadata = coalesce(metadata, '{}'::jsonb) || '{"fec_id_corrected_from":"C0074633"}'::jsonb,
       updated_at = now()
 where id = '5abd1b89-b1ec-48b0-b211-16f73ab418c4';

update entities
   set name = 'RIMENSNYDER FOR CONGRESS',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"previous_name":"RIMENSNYDER, NELSON FREDERICK","fec_committee_name":"RIMENSNYDER FOR CONGRESS"}'::jsonb,
       updated_at = now()
 where id = 'd0425440-6d22-4285-9a8a-efab9a24a0ad' and type = 'pac'
   and not exists (select 1 from entities x where x.type = 'pac' and lower(x.name) = 'rimensnyder for congress');

update entities
   set external_ids = external_ids || '{"fec_committee_id":"C00271338"}'::jsonb,
       metadata = coalesce(metadata, '{}'::jsonb) || '{"fec_committee_name":"AMERIPAC: THE FUND FOR A GREATER AMERICA","treasurer":"J. Atwood Ives"}'::jsonb,
       updated_at = now()
 where id = '3549026a-81ca-4c89-8cfa-9e5bd9c9b916' and type = 'pac';

update entities
   set metadata = coalesce(metadata, '{}'::jsonb) || '{"mislabel_note":"Committee row named after its treasurer; AMERIPAC: THE FUND FOR A GREATER AMERICA (C00271338) is 3549026a. Merge pending.","fec_committee_name":"AMERIPAC: THE FUND FOR A GREATER AMERICA"}'::jsonb,
       updated_at = now()
 where id = 'e16d9fd1-d3a9-4c43-b191-04a8c8c06367' and type = 'pac';

-- ---------------------------------------------------------------------------
-- 5. Seven people carry a committee's key (fec_committee:<id>) because the
--    legacy loader keyed PAC receipts by the treasurer's name. The key comes
--    off the person; the committee's receipts filed under the committee's
--    own name move to the committee row (section 11a).
-- ---------------------------------------------------------------------------
update entities
   set external_ids = (external_ids - 'internal_key' - 'fec_committee_id')
       || jsonb_build_object('internal_key', 'person:' || lower(regexp_replace(name, '[^A-Za-z]+', '_', 'g'))),
       metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('committee_key_removed', external_ids->>'internal_key',
                     'committee_key_note', 'The committee key belonged to a PAC this person served as treasurer of or gave to; removed in the 2026-10-22 audit.'),
       updated_at = now()
 where type = 'person' and external_ids->>'internal_key' like 'fec_committee:%';

-- ---------------------------------------------------------------------------
-- 6. Description corrections (fact-checked against FEC filings and the
--    organisations' own records).
-- ---------------------------------------------------------------------------
-- a16z: FEC Schedule A shows $67,000,000.01 from A16Z Capital Management /
-- AH Capital Management to Fairshake and its affiliates in the 2024 cycle,
-- not $7.25M.
update entities
   set description = 'Venture capital firm, formerly AH Capital Management, L.L.C. FEC Schedule A records $67,000,000.01 from the firm to the Fairshake super PAC network in the 2024 cycle. Partners Marc Andreessen and Ben Horowitz gave separately as individuals.',
       updated_at = now()
 where id = '1db7b62e-179f-4cec-9fec-4c750b43a400';

-- CCIA PAC: the lineage from the Internet Association (dissolved 2021) is not
-- supported by FEC records; the committee is CCIA's own PAC.
update entities
   set name = 'Computer & Communications Industry Association PAC',
       description = 'Political action committee of the Computer & Communications Industry Association (CCIA), a trade group for internet and technology companies. Supports candidates favourable to internet platform interests.',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"previous_name":"Internet Association PAC (CCIA)"}'::jsonb,
       updated_at = now()
 where id = 'bbd25d65-b185-4c6a-8051-2dc9c78613c5'
   and not exists (select 1 from entities x where x.id <> 'bbd25d65-b185-4c6a-8051-2dc9c78613c5' and x.type = (select type from entities where id = 'bbd25d65-b185-4c6a-8051-2dc9c78613c5') and lower(x.name) = 'computer & communications industry association pac');

-- White House crypto body: Executive Order 14178 (Jan 23, 2025) created the
-- President's Working Group on Digital Asset Markets, chaired by the Special
-- Advisor for AI and Crypto (David Sacks); Bo Hines left the executive
-- director post in August 2025.
update entities
   set name = 'President''s Working Group on Digital Asset Markets',
       description = 'Interagency body created by Executive Order 14178 (January 23, 2025) to propose a federal regulatory framework for digital assets, chaired by the Special Advisor for AI and Crypto, David Sacks. Bo Hines served as executive director until August 2025. Often called the White House crypto council.',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"previous_name":"White House Crypto Council"}'::jsonb,
       updated_at = now()
 where id = '6eb0b06a-fa53-4d53-a9b2-302e3aedfaf4'
   and not exists (select 1 from entities x where x.id <> '6eb0b06a-fa53-4d53-a9b2-302e3aedfaf4' and x.type = (select type from entities where id = '6eb0b06a-fa53-4d53-a9b2-302e3aedfaf4') and lower(x.name) = lower('President''s Working Group on Digital Asset Markets'));

-- Stand Together Trust and the Wyss Foundation: characterisations without a
-- citation ("central node in conservative dark money infrastructure", "over
-- $400M") are replaced with what the filings show.
update entities
   set description = 'Formerly the Seminar Network, the coordinating organisation of the Koch donor network. Funds advocacy organisations and 501(c)(4) groups across the network; its grants are reported on its IRS Form 990.',
       updated_at = now()
 where id = '5a6cc5bb-4f3e-48cf-b3cc-8a66ce97a22f';

update entities
   set description = 'Private foundation of Hansjörg Wyss. Its IRS Form 990-PF grants include the Sixteen Thirty Fund, the New Venture Fund and other Arabella Advisors-managed funds.',
       updated_at = now()
 where id = '1674727e-7b86-4ceb-bc34-365b03121a16';

-- ---------------------------------------------------------------------------
-- 7. 3,056 rows label an auto-written description as "OpenSecrets org search
--    (auto-generated from name)" with a search-results URL as its source. The
--    description was generated from the filing name; no outside source was
--    read. The label now says so and the fake source URL comes off.
-- ---------------------------------------------------------------------------
update entities
   set metadata = (metadata - 'description_source')
       || '{"description_source_label":"Written from the filing name; no outside source consulted","description_source_auto":true}'::jsonb,
       updated_at = now()
 where metadata->>'description_source_label' = 'OpenSecrets org search (auto-generated from name)';

-- ---------------------------------------------------------------------------
-- 8. Texas legislators: 22 rows loaded from Texas Ethics Commission filings
--    describe former members as sitting ("State Representative, District N").
--    Their service ended with the 88th Legislature (January 14, 2025) unless
--    noted; the current member rows for HD-97, SD-27 and SD-30 get an office.
--    Solomon Ortiz Jr. filed for HD-34 (TEC filer 00059793), not HD-33.
-- ---------------------------------------------------------------------------
with f(id, label) as (values
  ('aacba9d4-682d-4a88-befb-39d66ffc1482', 'Former State Representative, District 2 (through January 2025)'),
  ('03c9a386-b37c-4d16-a52a-adc152255c8f', 'Former State Representative, District 11 (through January 2025)'),
  ('9d6983ff-c004-47e8-9efd-a513c293d0f0', 'Former State Representative, District 12 (through January 2025)'),
  ('df345b8d-00f2-4738-aa15-a91b34ea743e', 'Former State Representative, District 18 (through January 2025)'),
  ('d914eb49-f1bc-4382-aece-b2a2c253a07c', 'Former State Representative, District 26 (through January 2025)'),
  ('f1ea35d6-0457-4bb8-8c3e-a399eae077b2', 'Former State Representative, District 33 (through January 2025)'),
  ('4e1d0250-c2f7-4f84-8ce9-21523ad47d9a', 'Former State Representative, District 44 (through January 2025)'),
  ('a805539b-cce0-443e-bdad-daf1d8f70a18', 'Former State Representative, District 53 (through January 2025)'),
  ('fc0740a8-e4f3-41ed-bd1c-c6255e16796c', 'Former State Representative, District 55 (through January 2025)'),
  ('ee462475-ae74-44e0-bcf8-651874eb0282', 'Former State Representative, District 58 (through January 2025)'),
  ('60458a11-2819-4094-af5d-5bb558f4023a', 'Former State Representative, District 61 (through January 2025)'),
  ('c6311fa4-e385-4d66-a316-ac0c05b7c1d1', 'Former State Representative, District 62 (through January 2025)'),
  ('d2c8e127-ce29-4d9a-9f54-e6d625d712e0', 'Former State Representative, District 64 (through January 2025)'),
  ('13d7ce70-66c7-4767-97d6-cbce3d473855', 'Former State Representative, District 65 (through January 2025)'),
  ('85d731d3-7eb7-43f7-8a97-02a3158ee2fc', 'Former State Representative, District 91 (through January 2025)'),
  ('921a6e4a-3ee1-408a-bc7d-ef890961e031', 'Former State Representative, District 97 (through January 2025); U.S. Representative, TX-12, since January 2025'),
  ('1caff261-7ccd-4c48-803f-d6317f7ad35c', 'Former State Representative, District 107 (through January 2025)'),
  ('ff408606-98da-4744-8128-a17176690dee', 'Former State Representative, District 118 (resigned August 19, 2021)'),
  ('b8a57fb8-640d-4cfe-828c-256a04c1d32e', 'Former State Representative, District 121 (through January 2025)'),
  ('f7f7b6c1-4e8e-459a-9f36-8e9967e07a1d', 'Former State Representative, District 146 (through January 2025)'),
  ('87b540bf-838e-40a8-a209-aefc33de68f8', 'Former State Senator, District 27 (through January 2025)'),
  ('2debebb3-f5a7-4026-b984-5a3f4b3a588c', 'Former State Senator, District 30 (through January 2025)'),
  ('be246d6c-a66f-4b77-ab05-d19ca4a43ee9', 'State Representative, District 97'),
  ('ded0b378-309f-40a5-928f-e6b104d1087f', 'State Senator, District 27'),
  ('a94544b6-35cd-47e7-a649-50f111fba8d9', 'State Senator, District 30'),
  ('465f78a0-7702-46fe-8b54-6559647db653', 'Former State Representative, District 33 (through January 2013); 2024 candidate, District 34'))
update entities e
   set metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('office_held', f.label, 'office_label_source', 'Texas Legislature member records and TEC filer records, checked 2026-10-22'),
       description = case when e.description is null or e.description ~ '^Texas State (Representative|Senator), District \d+\.$'
                          then 'Texas ' || f.label || '.' else e.description end,
       updated_at = now()
  from f where e.id = f.id::uuid;

update entities
   set metadata = metadata || '{"district": 34, "district_note": "Filed for HD-34 (TEC filer 00059793); previously represented HD-33 (2011-2013)."}'::jsonb,
       updated_at = now()
 where id = '465f78a0-7702-46fe-8b54-6559647db653';

-- ---------------------------------------------------------------------------
-- 9. Committees stored as people. Rows whose committee already has a live pac
--    row are left for the merge pass; the rest become pac (or organization
--    for the vendor Targeted Victory). Three mangled names are repaired.
-- ---------------------------------------------------------------------------
update entities set name = 'Case For Congress', updated_at = now() where id = '7287eeb0-11d1-4fc2-8ea8-efc8cbd051b4' and name = 'N/A Case For Congress';
update entities set name = 'Clarke For Congress', metadata = coalesce(metadata, '{}'::jsonb) || '{"fec_committee_id_from_name":"C00415331"}'::jsonb, external_ids = coalesce(external_ids, '{}'::jsonb) || '{"fec_committee_id":"C00415331"}'::jsonb, updated_at = now() where id = '26066da9-9341-459a-8569-7e3c09676d2d' and name = 'C00415331 Clarke For Congress';
update entities set name = 'Joe Neguse For Congress', updated_at = now() where id = '23e12215-22bc-4d87-b980-43b780d91a76' and not exists (select 1 from entities where lower(name) = 'joe neguse for congress' and type = 'person');
update entities set name = 'Maxwell Frost For Congress', updated_at = now() where id = 'ced53eb4-8f47-45cb-ae9d-c1c01a201e04' and not exists (select 1 from entities where lower(name) = 'maxwell frost for congress' and type = 'person');

update entities e
   set type = 'pac',
       metadata = coalesce(e.metadata, '{}'::jsonb) || '{"retyped_from":"person","retyped_on":"2026-10-22","retype_reason":"committee stored as a person"}'::jsonb,
       updated_at = now()
 where e.type = 'person'
   and e.id in ('4bea5594-e965-4aaf-bf32-39298e762d79','9eca4f87-30bb-4082-a880-7d4fab721018','58464eb0-827f-4f5d-a97f-8d7e3cce045f',
                'aef71415-69e2-4752-92f5-b924e250e7b2','e1743339-9644-4a42-aeca-5cfc17fc2953','09bb6608-ae8a-4cb5-b626-12eae6b4bd37',
                '6c5fec32-d7e5-4019-a12b-b14d8a87ab71','de4c881f-915b-4a50-aac5-46e3d44359ac','bedb3035-745f-4a3e-b3a0-3321ddfe01fa',
                'eca83fb4-c288-4111-b088-8e544f887e39','8584d3e4-01dd-4369-9bf8-103c5f0c0f6f','26066da9-9341-459a-8569-7e3c09676d2d',
                '68eaf009-1844-4f17-b214-71012a45fe50','80a4909e-1aa1-4f83-9347-0cda5328a7e6','1c410ca9-8c72-4a4c-b2eb-dcee887993cd',
                '4979a023-46fb-4eed-9b8f-21bede21c001','5675309e-2a27-46d0-80d0-418044bb6d86','16fa01ee-3413-46da-a660-3d8ed48f5c49',
                '3fedcba2-cb05-4d49-b2bf-51804f178320','bfa55f41-231b-462d-819b-8832b6e8c40f','f3621d4c-b08d-4a26-bbdc-e4b3255e66f8',
                'b598827b-5d73-4eb7-a1df-ab00bdba42a4','31bb29d4-5aba-4047-8e58-c176f852a480','cf1e1d4d-c05e-4625-a186-daface110020',
                '73cfb2ac-218e-4204-88e5-f104c7a17320','b7e96dd6-f508-404d-be78-00a16248bc82','7f65c16c-3c52-43d5-81dd-808edb43866e',
                'd3010d25-268d-4ce0-ae81-d2442b0c2c9d','c90644b7-c1c8-41a1-896a-5016aa44e914','1acd9ca8-d64f-449f-9a85-9c97f3405996',
                'f502f39d-db4a-4811-aef1-fc382d79f5f1','bc0dd34f-ac05-485c-97c5-89a8a7782374','d37d7870-18e1-47e6-8aa6-73118e3561e5',
                '23e12215-22bc-4d87-b980-43b780d91a76','fcf6896f-bdda-4ef2-b702-20ea5310da4f','53c5851a-c046-47b7-a7c0-7341e58728de',
                '536737c6-432c-41b2-94d3-dd8da7c0a039','ced53eb4-8f47-45cb-ae9d-c1c01a201e04','c29274b9-4255-47e0-8118-15cc894d8c44',
                'c90b50bb-527b-48ce-88fd-392cf68edba4','7287eeb0-11d1-4fc2-8ea8-efc8cbd051b4','e877a128-c1a3-4c0d-b88d-50304f9449d9',
                '52e8c63a-17d5-4019-8577-6f0f519c6e1e','3ae2e99b-8637-4d88-a930-9242af9b9de7','c28b39dc-ffca-4b99-a0bd-0bbc7140100c',
                '079a1c59-aaca-4c59-ae1f-5d06ea35d098','c17283b2-5498-487a-aeef-a2086aeb32f7','627b3dc6-8737-41ca-81a3-2bd55d512603',
                '9f95214c-165a-48b8-bba5-5af7dd37d3af','a2977133-878b-4637-81df-e2e1ac3f4c77','73275179-b0c6-47ea-8337-e337a8406514',
                '137e69e6-c44e-44e2-984c-d9ea4ecace63','1bfd1f25-8de7-483e-968a-113def3dd28a','00ba7185-26ea-46ed-b205-31602c8bfda3')
   and not exists (select 1 from entities x where x.type = 'pac' and lower(x.name) = lower(e.name))
   and not exists (select 1 from entities x where x.type = 'pac' and x.external_ids->>'fec_committee_id' is not null
                     and x.external_ids->>'fec_committee_id' = substring(e.external_ids->>'internal_key' from 'fec_(?:candidate_cmte|committee):(C\d+)'));

update entities
   set type = 'organization',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"retyped_from":"person","retyped_on":"2026-10-22","retype_reason":"political consulting firm stored as a person"}'::jsonb,
       updated_at = now()
 where id = '5efe87aa-c7e4-4bdf-9af8-25c94ff2bf97' and type = 'person'
   and not exists (select 1 from entities where type = 'organization' and lower(name) = 'targeted victory');

-- The EMILY's List committee (C00193433) is stored under a donor's name.
-- Migration 149 merged the committee into the row for Debra van Buren; the
-- rows are relabelled now and merged into the canonical EMILY'S LIST row in
-- the approved merge pass.
update entities set name = 'EMILY''S LIST (federal committee C00193433)', metadata = coalesce(metadata, '{}'::jsonb) || '{"previous_name":"Debra van Buren","mislabel_note":"Committee row carried a donor''s name after migration 149; relabelled 2026-10-22, merge pending."}'::jsonb, updated_at = now()
 where id = 'b8959966-fd86-4216-bd01-7ab4eb8a2f65' and type = 'pac';
update entities set name = 'EMILY''S LIST (duplicate committee row)', metadata = coalesce(metadata, '{}'::jsonb) || '{"previous_name":"VAN BUREN, DEBRA","mislabel_note":"Committee row carried a donor''s name; relabelled 2026-10-22, merge pending."}'::jsonb, updated_at = now()
 where id = '2f3d2b63-73f9-4d58-b615-fc37bac2da78' and type = 'pac';

-- ---------------------------------------------------------------------------
-- 10. New rows the repoints below need.
-- ---------------------------------------------------------------------------
-- Debra van Buren, the real donor of two 2023 receipts filed by EMILY's List
-- (FEC image 202306209582258393 and 202306209582258676: VAN BUREN, DEBRA MS.,
-- Farmington Hills MI 48331, retired).
insert into entities (id, name, type, description, external_ids, metadata)
select gen_random_uuid(), 'Debra van Buren', 'person', 'Retired, Farmington Hills, Michigan. Individual donor recorded in FEC Schedule A filings by EMILY''s List.',
       '{"internal_key":"fec_contributor:VAN_BUREN,_DEBRA||48331"}'::jsonb,
       '{"fec_contributor_city":"FARMINGTON HILLS","fec_contributor_state":"MI","fec_contributor_zip":"48331","fec_occupation":"RETIRED","fec_employer":"NOT-EMPLOYED","created_by":"audit 2026-10-22"}'::jsonb
 where not exists (select 1 from entities where type = 'person' and lower(name) = 'debra van buren');

-- John J. Lee, Republican candidate for NV-04 in 2024 (FEC H4NV04116), the
-- target of seven independent expenditures that were attached to a FARA
-- registrant row of the same surname.
insert into entities (id, name, type, description, external_ids, metadata)
select gen_random_uuid(), 'John J. Lee', 'person', 'Former mayor of North Las Vegas; Republican nominee for Nevada''s 4th congressional district in 2024 (FEC candidate H4NV04116).',
       '{"internal_key":"fec_candidate:H4NV04116","fec_candidate_id":"H4NV04116","fec_candidate_ids":["H4NV04116"]}'::jsonb,
       '{"state":"NV","party":"Republican","office_sought":"U.S. House, NV-04 (2024)","created_by":"audit 2026-10-22"}'::jsonb
 where not exists (select 1 from entities where external_ids->>'fec_candidate_id' = 'H4NV04116');

-- Eleven university foundations whose IRS 990 Schedule I grants to their
-- universities were loaded with the university as both grantor and grantee.
-- Names from ProPublica Nonprofit Explorer by filer EIN.
insert into entities (id, name, type, description, external_ids, metadata)
select gen_random_uuid(), f.name, 'organization', f.name || ' (EIN ' || f.ein || '), the fundraising foundation that reports grants to the university on IRS Form 990 Schedule I.',
       jsonb_build_object('ein', f.ein, 'internal_key', 'irs_ein:' || f.ein),
       jsonb_build_object('source', 'irs_990', 'propublica_url', 'https://projects.propublica.org/nonprofits/organizations/' || f.ein, 'created_by', 'audit 2026-10-22')
  from (values
    ('566049503', 'North Carolina State University Foundation Inc'),
    ('936015767', 'University of Oregon Foundation'),
    ('382138856', 'Western Michigan University Foundation'),
    ('237099379', 'Appalachian State University Foundation Inc'),
    ('261689914', 'Worker Power Institute'),
    ('237098397', 'Colorado State University Foundation'),
    ('990085260', 'University of Hawaii Foundation'),
    ('590974739', 'University of Florida Foundation Inc'),
    ('866051042', 'Arizona State University Foundation for a New American University'),
    ('541603842', 'George Mason University Foundation Inc'),
    ('237092731', 'East Tennessee State University Foundation')) f(ein, name)
 where not exists (select 1 from entities x where x.external_ids->>'ein' = f.ein)
   and not exists (select 1 from entities x where x.type = 'organization' and lower(x.name) = lower(f.name));

-- ---------------------------------------------------------------------------
-- 11. Donations: donor and recipient repoints where the FEC line names the
--     real party, and flags.
-- ---------------------------------------------------------------------------
-- 11a. PAC receipts credited to the treasurer's person row (section 5) move to
--      the committee row. Matched on the contributor name in the FEC query URL.
with m(person_id, pattern, pac_id) as (values
  ('4f956b01-9b62-4871-9192-ca2ed707861b', '^(NATIONAL%20ASSOCIATION%20(OF%20)?BROADCASTERS|NAB%20PAC)', '78d84072-526c-47b0-9af4-eadbe36ab03d'),
  ('568dcb7f-4536-4649-a4c1-92a936a2dc82', '^AMERIPAC', '3549026a-81ca-4c89-8cfa-9e5bd9c9b916'),
  ('7f5987b8-b04d-4fb6-ad5f-491e0aacf4f6', '^NOR%20?PAC', 'ddba2452-ff67-45ba-802b-fe72f904f5fc'),
  ('d1fb02a7-b2b8-4481-9552-b5b1c90f67b9', '^WOMENCOUNT', '8dce3ee1-5d64-41ac-8205-db01abb16941'))
update donations d
   set donor_id = m.pac_id::uuid,
       type = 'pac',
       metadata = coalesce(d.metadata, '{}'::jsonb) || jsonb_build_object('donor_repointed_from', m.person_id, 'donor_repoint_reason', 'FEC contributor is the committee, not its treasurer', 'donor_repointed_on', '2026-10-22')
  from m
 where d.donor_id = m.person_id::uuid
   and substring(d.source_url from 'contributor_name=([^&]+)') ~ m.pattern;

-- 11b. Self-loops.
-- NEA Advocacy Fund: 18 Schedule A receipts filed as "NEA ADVOCACY FUND,
-- ASSOCIATION" (employer NEA) are the union's transfers to its own 527.
update donations
   set donor_id = 'ad028567-d653-4b2a-a29a-74ee63122fbf',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"donor_repointed_from":"6497d359-self","donor_repoint_reason":"Filed contributor name NEA ADVOCACY FUND, ASSOCIATION with employer NEA; the payer is the National Education Association","donor_repointed_on":"2026-10-22","filed_contributor_name":"NEA ADVOCACY FUND, ASSOCIATION"}'::jsonb
 where donor_id = recipient_id and metadata->>'source' = 'fec_pac_inflows' and metadata->>'fec_employer' = 'NEA';

-- AIPAC PAC (C00797670): 28 receipts stored as the PAC paying itself are
-- earmarked gifts from two individuals, resolved line by line against FEC
-- Schedule A by image number (scratchpad audit/aipac_resolved.json).
with v(id, donor_id, receipt_type, employer, occupation, sub_id) as (values
('4f46c899-12f1-4206-93e3-2d63d98e460c'::uuid,'ec3d974f-79d1-4bfc-a051-505d0abd9ad4'::uuid,'EARMARKED FOR GARBARINO FOR CONGRESS (C00729954)','INSIDEBOARD USA','GENERAL MANAGER','4042820231745857666'),
('d05c8226-37ff-40e3-a86b-a586841588f7'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR TORRES FOR CONGRESS (C00699744)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4102420231807054680'),
('ece36687-a15d-43d0-a81d-22500070c951'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR BOB CASEY FOR SENATE INC (C00431056)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4102420231807009829'),
('f09d9402-ec2a-4cbe-afd6-21804ff48a84'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR KATHY MANNING FOR CONGRESS (C00662577)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4102420231807010276'),
('5c9e9aa7-e777-4311-8bc8-63caf96a9da4'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR TED LIEU FOR CONGRESS (C00556506)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4110720231809900812'),
('8aaaa24c-40a5-4926-b52d-c8f8885fa26b'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR MENENDEZ FOR SENATE (C00264564)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4082120231799935515'),
('507afeb9-c1a4-44e4-8ce4-27ba91ac674b'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR PETE AGUILAR FOR CONGRESS (C00510461)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4092520231802907217'),
('0e8d917b-a4c7-4c0f-a7c8-fe7f5658fc10'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR JOSH GOTTHEIMER FOR CONGRESS (C00573949)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4110120231808000848'),
('abe92981-ec2b-400e-984b-35742eb1bc7e'::uuid,'ec3d974f-79d1-4bfc-a051-505d0abd9ad4'::uuid,'EARMARKED FOR JAKE AUCHINCLOSS FOR CONGRESS (C00721449)','IBM CORP','VP, BUSINESS TRANSFORMATION SERVICES','4110120231808001156'),
('05bab3fd-144b-4af4-84fe-d64eefc280b2'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR GILLIBRAND FOR SENATE (C00413914)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4112220231811443926'),
('26b9212b-7625-4c9c-a1d8-f47f721ff1f3'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR FRIENDS FOR GREGORY MEEKS (C00430991)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4122120231813092910'),
('4e5a0b1b-a21a-4045-a963-873c658cf84f'::uuid,'ec3d974f-79d1-4bfc-a051-505d0abd9ad4'::uuid,'EARMARKED FOR JIM COSTA FOR CONGRESS (C00391029)','IBM CONSULTING','SENIOR PARTNER','4122120231813093338'),
('659b706e-d430-43e9-b9bb-1ce2c7501090'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR BELL FOR MISSOURI (C00842336)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4032520241885654028'),
('c077650d-dbfc-4c0f-ad83-a3bb08c3745d'::uuid,'ec3d974f-79d1-4bfc-a051-505d0abd9ad4'::uuid,'EARMARKED FOR GEORGE LATIMER FOR CONGRESS (C00859041)','IBM CONSULTING','CONSULTANT','4060420241953435286'),
('f014cd5e-2d5b-40b5-b4ef-060648b4cf40'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR HOYER FOR CONGRESS (C00140715)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4052120241949841633'),
('adfabe85-752c-4a4d-aee2-206d30d3bc9e'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR FRIENDS OF LUCY MCBATH (C00672295)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4052120241949842226'),
('ee56fd18-0dd3-4df6-b4cf-bbb3c1e16cfb'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR GEORGE LATIMER FOR CONGRESS (C00859041)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4062420241962022241'),
('9cbedd9c-11fa-4f40-bae5-de677f156d1c'::uuid,'ec3d974f-79d1-4bfc-a051-505d0abd9ad4'::uuid,'EARMARKED FOR KEAN FOR CONGRESS INC (C00703058)','IBM CORP','VP, BUSINESS TRANSFORMATION SERVICES','4062420241962023526'),
('f61b0bb0-b0e1-4859-b743-3ca2b5b14b91'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR TED LIEU FOR CONGRESS (C00556506)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4062420241962023956'),
('d296eb3f-ed79-4851-a2b3-f368e340aa1a'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR SWALWELL FOR CONGRESS (C00502294)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4062420241962024578'),
('e3db6a50-8e32-4ef0-9b80-ba201120b991'::uuid,'ec3d974f-79d1-4bfc-a051-505d0abd9ad4'::uuid,'EARMARKED FOR GEORGE LATIMER FOR CONGRESS (C00859041)','IBM CORP','VP, BUSINESS TRANSFORMATION SERVICES','4062420241962026698'),
('b92d6300-168a-4cc6-9d8e-d09c143454aa'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR DELBENE FOR CONGRESS (C00459099)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4072420241978924740'),
('ded4c497-f24c-4aed-89d5-a267ee30b556'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR BELLFORMISSOURI (C00842336)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4082220242014749612'),
('32a2e705-847d-4283-853f-5b119c13af78'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR JAKE AUCHINCLOSS FOR CONGRESS (C00721449)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4092320242041365058'),
('b024fa57-50d2-4c0a-b151-65ba59ba0bd7'::uuid,'ec3d974f-79d1-4bfc-a051-505d0abd9ad4'::uuid,'EARMARKED FOR SCHIFF FOR SENATE (C00343871)','IBM CORP','VICE PRESIDENT, BUSINESS TRANSFORMATIO','4092320242041366507'),
('b93cf520-38d4-4ee8-bf47-4cdbebd82ae7'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR FRIENDS OF MARIA (C00349506)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4112020241071382126'),
('2b5d7296-d328-49c8-969a-cf140b2e37fd'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR GRACE FOR NEW YORK (C00516666)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4030320251179409147'),
('56998c67-84fe-43c2-9b6d-85a38a118a98'::uuid,'5fe18a9c-eb43-4c2a-9d18-c4c20a124569'::uuid,'EARMARKED FOR CITIZENS FOR BOYLE (C00543363)','MARBLE BRIDGE FUNDING GROUP','MANAGER','4030320251179409146')
)
update donations d
   set donor_id = v.donor_id,
       type = 'individual',
       metadata = coalesce(d.metadata, '{}'::jsonb) || jsonb_build_object('donor_repointed_from', '3bd220d4-aa74-4708-a9dd-7123a791a290', 'donor_repoint_reason', 'FEC Schedule A names the individual contributor; the PAC was both donor and recipient',
                     'donor_repointed_on', '2026-10-22', 'fec_receipt_type_full', v.receipt_type, 'fec_employer', v.employer, 'fec_occupation', v.occupation, 'fec_sub_id', v.sub_id, 'is_earmark', true)
  from v where d.id = v.id and d.donor_id = d.recipient_id;

-- Debra van Buren's two gifts, recorded as EMILY's List paying itself.
update donations d
   set donor_id = (select id from entities where type = 'person' and lower(name) = 'debra van buren' limit 1),
       type = 'individual',
       metadata = coalesce(d.metadata, '{}'::jsonb) || '{"donor_repointed_from":"b8959966-fd86-4216-bd01-7ab4eb8a2f65","donor_repoint_reason":"FEC Schedule A names VAN BUREN, DEBRA MS. as contributor","donor_repointed_on":"2026-10-22"}'::jsonb
 where d.id in ('42380cd0-1633-4f48-becb-537a15785620', '426d835b-dac7-4470-bad4-a085e1a3f94e') and d.donor_id = d.recipient_id;

-- Candidates' own money (Texas and Indiana filings): real, flagged so totals
-- can leave them out.
update donations
   set metadata = coalesce(metadata, '{}'::jsonb) || '{"self_funded":true,"self_funded_note":"Candidate contribution or loan to own committee, tagged 2026-10-22"}'::jsonb
 where id in ('46a6608a-17de-4c86-8451-7f4ace045d00', '3793c853-0a7c-4c03-8f66-52d2043d53ae', 'af06741e-d05f-4092-a11e-eb0aa31628d4', 'b6de2ede-2f96-41b4-ac55-34481b3559b9')
   and donor_id = recipient_id;

-- 11c. Independent expenditures attached to the wrong person. The FEC
--      candidate id on the line (candidate_fec_id) names the real target.
with v(id, new_recipient) as (values
  ('1cc7be95-e4f4-47b4-bb8b-c3703db6c266', '0e21a55d-bb8d-454a-936d-1e6712eafb0a'),  -- H2NC01149 Don Davis
  ('daee8c91-589d-46d9-8b5d-ac3e0ca7178b', '7f887671-8af3-4851-b90d-6c9f0d16352a'),  -- H8CA39240 Young Kim
  ('44ee5a33-2b83-405f-8105-ae325d7fa17b', 'e4bb0f02-4360-474c-8043-be1976190892'),  -- H0CA25105 Mike Garcia
  ('68d8f087-df8a-4a98-9265-c64d9990db77', '9cc682e5-262e-4f4f-9941-aee4177f4b71'),  -- H6MN02131 Angie Craig
  ('191463a7-ea1b-41bc-9d61-5da4d6c99637', '8b44cf5d-35a2-4b4c-8b97-ae3bd0960a5e'),  -- H4TX32089 Julie Johnson
  ('0e508c11-e9ad-4777-b48c-741452931296', '71e89e0a-541a-4a34-92ac-a0fbc1d056e3'),  -- H4GA03126 Brian Jack
  ('0a5743ea-790f-42e2-99bc-63b4e3771d53', '71e89e0a-541a-4a34-92ac-a0fbc1d056e3'),  -- H4GA03126 Brian Jack
  ('771a21f3-6048-4f72-bad0-2ddd26e559ac', 'e288d279-8c2f-4d1e-8ccb-e95a0894a93e'),  -- H4WV02205 Riley Moore
  ('5aa54773-72ef-4bce-bebe-0ba163fa1f1f', 'b8e59976-cf0b-408e-b15b-d3bf352352b8'),  -- H4NC14015 Tim Moore
  ('c27a626b-80fe-4f2d-a7be-fc0cc986d7a7', 'b8e59976-cf0b-408e-b15b-d3bf352352b8'),  -- H4NC14015 Tim Moore
  ('3f372bc7-24be-4809-af6f-60cb5589f48c', '4cf5232b-ed5f-43ab-ab8e-6209f079d138'),  -- H2IL13153 Nikki Budzinski
  ('fd7b190e-1864-49d4-b703-481a7abad621', '4a1c99d0-572e-4055-94e9-5a5050139bab'),  -- H2NE02132 Tony Vargas
  ('de8a1d04-237e-495d-a304-be91564940fc', '7c7ae02e-5536-4010-9ecf-6cde03b15c98'))  -- P00009423 Kamala Harris
update donations d
   set recipient_id = v.new_recipient::uuid,
       metadata = coalesce(d.metadata, '{}'::jsonb) || jsonb_build_object('recipient_repointed_from', d.recipient_id, 'recipient_repoint_reason', 'FEC candidate id on the line names a different person than the surname match', 'recipient_repointed_on', '2026-10-22')
  from v where d.id = v.id::uuid and d.recipient_id <> v.new_recipient::uuid;

-- Seven Schedule E lines against "Lee, John" (a FARA registrant row) are for
-- the 2024 NV-04 candidate; four lines on the organization row "NORMAN, RALPH
-- W JR" are for Rep. Ralph Norman.
update donations d
   set recipient_id = (select id from entities where external_ids->>'fec_candidate_id' = 'H4NV04116' and type = 'person' limit 1),
       metadata = coalesce(d.metadata, '{}'::jsonb) || '{"recipient_repointed_from":"a07f4e73-7ba2-41c8-b855-c402506a2ce4","recipient_repoint_reason":"Independent expenditure for or against the NV-04 candidate, not the FARA registrant of the same name","recipient_repointed_on":"2026-10-22"}'::jsonb
 where d.recipient_id = 'a07f4e73-7ba2-41c8-b855-c402506a2ce4' and d.type = 'independent_expenditure';

update donations d
   set recipient_id = '53d04ebf-8f2a-4e9b-9ce3-355379cd2bd4',
       metadata = coalesce(d.metadata, '{}'::jsonb) || '{"recipient_repointed_from":"b319781f-0f72-42ce-b737-944c9402a79c","recipient_repoint_reason":"Recipient row typed organization is the candidate Ralph Norman","recipient_repointed_on":"2026-10-22"}'::jsonb
 where d.recipient_id = 'b319781f-0f72-42ce-b737-944c9402a79c';

-- 11d. Donation type follows the donor: 189 state rows typed corporate whose
--      donor is a PAC, and 27 FEC individual-donor rows whose contributor is
--      a committee (fec_entity_type COM).
update donations d
   set type = 'pac', metadata = coalesce(d.metadata, '{}'::jsonb) || '{"type_corrected_from":"corporate","type_corrected_on":"2026-10-22"}'::jsonb
  from entities e
 where e.id = d.donor_id and e.type = 'pac' and d.type = 'corporate';

update donations d
   set type = 'pac', metadata = coalesce(d.metadata, '{}'::jsonb) || '{"type_corrected_from":"individual","type_corrected_on":"2026-10-22"}'::jsonb
  from entities e
 where e.id = d.donor_id and d.metadata->>'source' = 'fec_individual_donors' and d.type = 'individual' and e.type = 'pac' and d.metadata->>'fec_entity_type' = 'COM';

-- ---------------------------------------------------------------------------
-- 12. IRS 990 Schedule I grants where the filer (a university foundation) and
--     the grantee (the university) were resolved to one entity: the grantor
--     becomes the foundation row created in section 10.
-- ---------------------------------------------------------------------------
update relationships r
   set source_entity_id = f.id,
       metadata = coalesce(r.metadata, '{}'::jsonb) || jsonb_build_object('source_repointed_from', r.target_entity_id, 'source_repoint_reason', 'Filer EIN is the university foundation, not the university', 'source_repointed_on', '2026-10-22')
  from entities f
 where r.source_entity_id = r.target_entity_id
   and r.relationship_type = 'gave_money_to'
   and f.external_ids->>'ein' = substring(r.source_url from '/organizations/(\d+)')
   and f.external_ids->>'ein' <> r.metadata->>'grantee_ein';

commit;

-- ===========================================================================
-- Applied separately the same day (execute_sql and pg_cron one-off jobs,
-- each of which unscheduled itself when done). Recorded here so the file is
-- the complete account of the pass.
-- ===========================================================================

-- 12 (corrected). The first version of section 12 found that the university
-- rows already carried the foundations' filer EINs (the 990 loader keyed the
-- grantee by the filer), so the repoint pointed at itself. The universities
-- took their own EIN (the grantee EIN on the filing), the eleven foundations
-- were created, and every Schedule I grant filed under a foundation's EIN
-- moved to it (61 edges; 26 filer-equals-grantee self-grants remain for the
-- archive pass).

-- helper for 11e
-- create or replace function public.audit_url_decode(t text) returns text ...
--   (percent-decodes the contributor_name query parameter of FEC URLs)

-- staging table filled through the REST API for migration 278
-- create table public.audit_staging (kind text, id uuid, payload jsonb, loaded_at timestamptz);

-- 11c (cron audit-277-legacy-source, 11,524 rows): the early FEC docquery
-- load had no source tag.
--   update donations set metadata = metadata || '{"source":"fec_legacy_docquery","source_note":"Early FEC docquery load; source tag added 2026-10-22"}'
--    where metadata->>'source' is null and metadata ? 'fec_transaction_id';

-- 11d (cron audit-277-inflow-types, 73,842 rows): the fec_pac_inflows loader
-- typed every Schedule A receipt 'individual'; the FEC entity type decides.
--   update donations set type = case metadata->>'fec_entity_type' when 'ORG' then 'corporate' when 'PTY' then 'party' else 'pac' end,
--          metadata = metadata || '{"type_corrected_from":"individual","type_corrected_on":"2026-10-22","type_correction_note":"fec_pac_inflows loader typed every Schedule A receipt individual; retyped from the FEC entity type"}'
--    where metadata->>'source' = 'fec_pac_inflows' and type = 'individual'
--      and metadata->>'fec_entity_type' in ('ORG','COM','PAC','CAN','PTY','CCM');

-- 11e (cron audit-277-committee-donors, 1,876 rows repointed, 170 committee
-- rows created, 9 duplicate loads flagged duplicate_of_committee_row): the
-- fec_individual_donors loader matched committee contributors (FEC entity
-- type PAC: joint fundraising and victory funds, law-firm PACs, "HMP") to
-- politicians by surname. Each row's donor is now the committee named on
-- the FEC line (decoded from the query URL), matched to an existing pac row
-- by name or created.
--   create table public.audit_4b_rows as select d.id donation_id, d.donor_id old_donor,
--     public.audit_url_decode(substring(d.source_url from 'contributor_name=([^&]+)')) cname ...
--   insert into entities ... where not exists (pac with the same name);
--   update donations ... set donor_id = committee where not already loaded under the committee.

-- Sector tags the sector pages name but the rows lacked: TechNet and TechNet
-- PAC tech_ai; SIFMA AMG and "SIFMA & BPI" finance_banking; Blue Cross Blue
-- Shield Association, BCBSA and BCBSA PAC insurance; DMFI PAC israel_lobby.

-- Cache refresh: cron audit-277-refresh-caches ran refresh_all_stats_caches().
