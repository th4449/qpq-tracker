-- 230_ga_hb1192_roll_call_votes.sql
--
-- Ticket DC-6/DC-7, Georgia (docs/reports/WORK-PLAN.md, "Study — Data
-- center money and policy"). Per-legislator roll calls on the two passage
-- votes for HB 1192 (2023-2024 Regular Session; two-year pause on new data
-- center sales-tax exemption certificates; vetoed May 7, 2024, Veto 7),
-- outcome ga-hb1192-2023-2024 (migration 177), replacing its tallies-only
-- state.
--
-- Read 2026-10-20 from the Georgia General Assembly's own bill page,
-- https://www.legis.ga.gov/legislation/66812, whose vote buttons load
-- https://www.legis.ga.gov/api/Vote/detail/<id>:
--   House Vote #580   PASSAGE, Feb 27, 2024 (vote id 23050):
--                     Yea 96, Nay 71, Not Voting 6, Excused 7.
--   Senate Vote #667  PASSAGE, Mar 14, 2024 (vote id 24277):
--                     Yea 29, Nay 22, Not Voting 0, Excused 5.
--   Procedural Senate votes the same day, recorded as tallies only:
--     #658 Motion to engross HB 1192 and HB 1339 (24268) 27-22, 3 NV, 4 E
--     #659 Motion to reconsider (24269) 32-22, 0 NV, 2 E
--     #660 Motion to engross HB 1192 and HB 1339 (24270) 32-22, 0 NV, 2 E
--     #666 Motion to table HB 1192 (24276) 21-30, 0 NV, 5 E (failed)
-- The vote lists print surname and district only ("YCARSON, 46TH"). Each
-- line is matched to the member holding that seat on the vote date from
-- the 2023-2024 rosters (https://www.legis.ga.gov/members/house?session=1031
-- and .../members/senate?session=1031, which carry the legis.ga.gov member
-- id and the "Until <date>" of members who left mid-session); the surname
-- on the vote line was checked against the roster name for every seat.
-- House Districts 125 and 139 were vacant on Feb 27, 2024 (the vote list
-- prints "VACANT"); they get no row. The per-member rows sum exactly to
-- 96-71-11 (6 not voting less the 2 vacant seats, plus 7 excused) and
-- 29-22-5.
--
-- CORRECTION to migration 177: it recorded Senate passage as "Vote #659,
-- 32-22". #659 was the motion to reconsider; passage was Vote #667, 29-22
-- (5 excused). The outcome's description and metadata.chamber_votes are
-- corrected below.
--
-- votes rows follow migration 211 (Arizona): congress = 157 (the 157th
-- Georgia General Assembly, 2023-2024), session = 2 (the 2024 session),
-- roll_number = the clerk's vote number (580, 667), vote_position
-- yea/nay/not_voting; "Excused" is stored as not_voting with
-- metadata.position_raw = 'E'.
--
-- Entity matching (no name-only matches). 17 members reuse existing rows
-- that carry a record tying them to the seat: the five ga_gtcfc_candidate
-- rows created by migration 177 (Carson, Martin, Blackmon, Albers,
-- Hufstetler), FEC contributor rows whose occupation is the Georgia
-- legislature (Kirkpatrick, Halpern, Mallow, Gaines), Colton Moore's FEC
-- candidate row (H6GA14193), Brandon Beach's PLUM row, and GTCFC
-- contributor rows whose employer/occupation is the General Assembly or
-- "Legislator" (Orrock, Park, Lewis-Ward, Cummings, Tran, Frye). The other
-- 217 are created keyed ga_legis_member:<legis.ga.gov member id>, with a
-- "(Georgia)" suffix where an unrelated row already carries the name.
-- Same-named Georgia rows that are probably the same person but carry no
-- such record (e.g. an FEC row for Clay Pirkle, Ashburn GA, farmer) are
-- listed in metadata.possible_twin_ids for review, not merged. Idempotent.

begin;

insert into sources (title, url, publication, date, type) values
  ('HB 1192 (2023-2024 Regular Session) bill status and votes', 'https://www.legis.ga.gov/legislation/66812', 'Georgia General Assembly', '2024-05-07', 'government_record'),
  ('HB 1192 House Vote #580 (Passage), Feb 27, 2024', 'https://www.legis.ga.gov/api/Vote/detail/23050', 'Georgia General Assembly', '2024-02-27', 'government_record'),
  ('HB 1192 Senate Vote #667 (Passage), Mar 14, 2024', 'https://www.legis.ga.gov/api/Vote/detail/24277', 'Georgia General Assembly', '2024-03-14', 'government_record')
on conflict (url) do nothing;

-- 1. Members: legis.ga.gov id, name, party, chamber (h/s), district,
--    city, the existing row to reuse (with the record that ties it to the
--    seat) and same-named Georgia rows left for review.
create temp table ga_members (legis_id integer primary key, name text, party text, ch text, district integer, city text, reuse_id uuid, evidence text, twins text[]) on commit drop;
insert into ga_members values
  (4986,'Mike Cameron','R','h',1,'Rossville',null,null,null),
  (849,'Steve Tarvin','R','h',2,'Chickamauga',null,null,null),
  (5018,'Mitchell Horner','R','h',3,'Ringgold',null,null,null),
  (4911,'Kasey Carpenter','R','h',4,'Dalton',null,null,null),
  (4966,'Matt Barton','R','h',5,'Calhoun',null,null,null),
  (4883,'Jason Ridley','R','h',6,'Chatsworth',null,null,null),
  (5057,'Johnny Chastain','R','h',7,'Blue Ridge',null,null,null),
  (4987,'Stan Gunter','R','h',8,'Blairsville',null,null,null),
  (4988,'Will Wade','R','h',9,'Dawsonville',null,null,null),
  (4989,'Victor Anderson','R','h',10,'Cornelia',null,null,null),
  (755,'Rick Jasperse','R','h',11,'Jasper',null,null,null),
  (826,'Eddie Lumsden','R','h',12,'Armuchee',null,null,null),
  (92,'Katie Dempsey','R','h',13,'Rome',null,null,null),
  (4964,'Mitchell Scoggins','R','h',14,'Cartersville',null,null,null),
  (4934,'Matthew Gambill','R','h',15,'Cartersville',null,null,array['3601d62b-3f06-4001-aa6f-364ad82a9963']),
  (825,'Trey Kelley','R','h',16,'Cedartown',null,null,null),
  (4935,'Martin Momtahan','R','h',17,'Dallas',null,null,null),
  (4990,'Tyler Paul Smith','R','h',18,'Bremen',null,null,null),
  (4936,'Joseph Gullett','R','h',19,'Dallas',null,null,array['cc001492-1698-4193-8b6f-275889287835']),
  (75,'Charlice Byrd','R','h',20,'Woodstock',null,null,null),
  (4991,'Brad Thomas','R','h',21,'Holly Springs',null,null,null),
  (5019,'Jordan Ridley','R','h',22,'Woodstock',null,null,array['5be559f8-354c-4f58-8016-87c24c978066']),
  (808,'Mandi Ballinger','R','h',23,'Canton',null,null,null),
  (5020,'Carter Barrett','R','h',24,'Cumming',null,null,null),
  (4885,'Todd Jones','R','h',25,'South Forsyth',null,null,null),
  (4992,'Lauren McDonald III','R','h',26,'Cumming',null,null,null),
  (19,'Lee Hawkins','R','h',27,'Gainesville',null,null,null),
  (5021,'Brent Cox','R','h',28,'Dawsonville',null,null,array['95fab12d-4fca-4a5a-885c-0f93d6178fd9']),
  (4886,'Matt Dubnik','R','h',29,'Gainesville',null,null,null),
  (5022,'Derrick McCollum','R','h',30,'Chestnut Mountain',null,null,null),
  (797,'Emory Dunahoo','R','h',31,'Gillsville',null,null,null),
  (4965,'Chris Erwin','R','h',32,'Homer',null,null,null),
  (187,'Alan Powell','R','h',33,'Hartwell',null,null,null),
  (5009,'Devan Seabaugh','R','h',34,'Marietta',null,null,null),
  (5023,'Lisa Campbell','D','h',35,'Kennesaw',null,null,null),
  (4937,'Ginny Ehrhart','R','h',36,'Powder Springs',null,null,null),
  (4938,'Mary Frances Williams','D','h',37,'Marietta',null,null,array['f1762dae-5cd6-4f73-a87e-1382be1de7a8']),
  (760,'David Wilkerson','D','h',38,'Powder Springs',null,null,null),
  (5024,'Terry Cummings','D','h',39,'Mableton','f5d04b39-92a4-436c-b3a8-7b41faca3062'::uuid,'GTCFC contributor row: employer State of Georgia, occupation State Rep.',null),
  (45,'Doug Stoner','D','h',40,'Smyrna',null,null,null),
  (832,'Michael Smith','D','h',41,'Marietta',null,null,null),
  (4915,'Teri Anulewicz','D','h',42,'Smyrna',null,null,array['49343eb0-5db3-49af-8437-f8287e44622a','e0b36c88-9c53-4ef5-bd6c-0a379e339d9d']),
  (5025,'Solomon Adesanya','D','h',43,'Marietta',null,null,null),
  (184,'Don Parsons','R','h',44,'Marietta',null,null,null),
  (86,'Sharon Cooper','R','h',45,'Marietta',null,null,null),
  (795,'John Carson','R','h',46,'Marietta','ff9f6604-f8a9-4b30-bc4e-1bb8b7b7ef8e'::uuid,'ga_gtcfc_candidate:john-carson (migration 177)',null),
  (142,'Jan Jones','R','h',47,'Milton',null,null,null),
  (4899,'Scott Hilton','R','h',48,'Peachtree Corners',null,null,null),
  (164,'Chuck Martin','R','h',49,'Alpharetta','42ca4f8f-4e37-4251-8433-80198b0f8368'::uuid,'ga_gtcfc_candidate:chuck-martin (migration 177)',null),
  (4983,'Michelle Au','D','h',50,'Johns Creek',null,null,null),
  (5026,'Esther Panitch','D','h',51,'Sandy Springs',null,null,null),
  (4994,'Shea Roberts','D','h',52,'Atlanta',null,null,null),
  (4887,'Deborah Silcox','R','h',53,'Sandy Springs',null,null,array['1b1ac777-cd99-48d8-b671-1e17806a17be']),
  (4943,'Betsy Holland','D','h',54,'Atlanta',null,null,null),
  (5027,'Inga Willis','D','h',55,'Atlanta',null,null,null),
  (4995,'Mesha Mainor','R','h',56,'Atlanta',null,null,null),
  (762,'Stacey Evans','D','h',57,'Atlanta',null,null,array['594a1368-ec95-4614-bbfa-46ad74136d7b']),
  (4880,'Park Cannon','D','h',58,'Atlanta',null,null,null),
  (5028,'Phil Olaleye','D','h',59,'Atlanta',null,null,null),
  (143,'Sheila Jones','D','h',60,'Atlanta',null,null,null),
  (69,'Roger Bruce','D','h',61,'Atlanta',null,null,null),
  (5029,'Tanya F. Miller','D','h',62,'Atlanta',null,null,null),
  (4916,'Kim Schofield','D','h',63,'Atlanta',null,null,null),
  (5030,'Kimberly New','R','h',64,'Villa Rica',null,null,null),
  (4996,'Mandisha A. Thomas','D','h',65,'South Fulton',null,null,null),
  (806,'Kimberly Alexander','D','h',66,'Hiram',null,null,null),
  (5031,'Lydia Glaize','D','h',67,'Fairburn',null,null,null),
  (4891,'Derrick Jackson','D','h',68,'Tyrone',null,null,null),
  (4890,'Debra Bazemore','D','h',69,'South Fulton',null,null,null),
  (212,'Lynn Smith','R','h',70,'Newnan',null,null,null),
  (4892,'J Collins','R','h',71,'Villa Rica',null,null,null),
  (5033,'David Huddleston','R','h',72,'Roopville',null,null,null),
  (4893,'Josh Bonner','R','h',73,'Fayetteville',null,null,null),
  (4894,'Karen Mathiak','R','h',74,'Griffin',null,null,null),
  (5061,'Eric Bell','D','h',75,'Jonesboro',null,null,null),
  (766,'Sandra Scott','D','h',76,'Rex',null,null,null),
  (4895,'Rhonda Burnough','D','h',77,'Riverdale',null,null,null),
  (817,'Demetrius Douglas','D','h',78,'Stockbridge',null,null,null),
  (765,'Yasmin Neal','D','h',79,'Jonesboro',null,null,null),
  (5034,'Long Tran','D','h',80,'Dunwoody','d23788f4-905e-4d06-a57f-8095173e7d3d'::uuid,'GTCFC contributor row: employer State of Georgia, occupation Legislator',null),
  (769,'Scott Holcomb','D','h',81,'Atlanta',null,null,null),
  (181,'Mary Margaret Oliver','D','h',82,'Decatur',null,null,null),
  (5035,'Karen Lupton','D','h',83,'Chamblee',null,null,null),
  (5036,'Omari Crawford','D','h',84,'Decatur',null,null,null),
  (95,'Karla Drenner','D','h',85,'Avondale Estates',null,null,null),
  (5037,'Imani Barnes','D','h',86,'Tucker',null,null,null),
  (4947,'Viola Davis','D','h',87,'Stone Mountain',null,null,null),
  (172,'Billy Mitchell','D','h',88,'Stone Mountain',null,null,null),
  (4946,'Becky Evans','D','h',89,'Atlanta',null,null,array['fd824179-2540-4ace-bb98-31757f83a434','b17fb3b7-cf37-403e-bc9a-b293ed38f752']),
  (5038,'Saira Draper','D','h',90,'Atlanta',null,null,array['0bb7445a-abb5-4402-a876-9c20295115e6']),
  (5008,'Angela Moore','D','h',91,'Stonecrest',null,null,null),
  (4998,'Rhonda Taylor','D','h',92,'Conyers',null,null,null),
  (3877,'Doreen Carter','D','h',93,'Lithonia',null,null,null),
  (810,'Karen Bennett','D','h',94,'Stone Mountain',null,null,null),
  (770,'Dar''shun Kendrick','D','h',95,'Lithonia',null,null,null),
  (163,'Pedro "Pete" Marin','D','h',96,'Duluth',null,null,null),
  (5039,'Ruwa Romman','D','h',97,'Duluth',null,null,null),
  (4999,'Marvin Lim','D','h',98,'Norcross',null,null,null),
  (5040,'Matt Reeves','R','h',99,'Duluth',null,null,null),
  (867,'David Clark','R','h',100,'Buford',null,null,null),
  (4950,'Gregg Kennard','D','h',101,'Lawrenceville',null,null,null),
  (5041,'Gabe Okoye','D','h',102,'Lawrenceville',null,null,null),
  (5042,'Soo Hong','R','h',103,'Lawrenceville',null,null,null),
  (846,'Chuck Efstration','R','h',104,'Mulberry',null,null,null),
  (5043,'Farooq Mughal','D','h',105,'Dacula',null,null,null),
  (4952,'Shelly Hutchinson','D','h',106,'Snellville',null,null,null),
  (4901,'Sam Park','D','h',107,'Lawrenceville','35e85e98-c644-4ba4-bdb7-2445642125b9'::uuid,'GTCFC contributor row: employer Georgia General Assembly, occupation State Representative',null),
  (4953,'Jasmine Clark','D','h',108,'Lilburn',null,null,null),
  (845,'Dewey McClain','D','h',109,'Lawrenceville',null,null,null),
  (5044,'Segun Adeyina','D','h',110,'Grayson',null,null,null),
  (5045,'Reynaldo "Rey" Martinez','R','h',111,'Loganville',null,null,null),
  (778,'Bruce Williamson','R','h',112,'Monroe',null,null,null),
  (5003,'Sharon Henderson','D','h',113,'Covington',null,null,null),
  (5046,'Tim Fleming','R','h',114,'Covington',null,null,null),
  (5001,'Regina Lewis-Ward','D','h',115,'McDonough','1a0584a8-5c92-48a8-ab31-9b27b22e232b'::uuid,'GTCFC contributor row: employer State of Georgia, occupation Legislator',null),
  (4954,'El-Mahdi Holly','D','h',116,'Stockbridge',null,null,null),
  (5047,'Lauren Daniel','R','h',117,'Locust Grove',null,null,null),
  (5002,'Clint Crowe','R','h',118,'Jackson',null,null,null),
  (5060,'Holt Persinger','R','h',119,'Winder',null,null,null),
  (4955,'Houston Gaines','R','h',120,'Athens','6fd78db1-e106-4c60-8b73-236f3819ede1'::uuid,'FEC contributor row: GA, employer GA, occupation HOUSE',null),
  (4956,'Marcus Wiedower','R','h',121,'Watkinsville',null,null,null),
  (819,'Spencer Frye','D','h',122,'Athens','aa4c0472-545a-4bb5-8181-a6f6bc5ac9cf'::uuid,'GTCFC contributor row: employer Georgia General Assembly, occupation State Representative',array['7bcb9118-99d4-47ff-893d-e89bef423ae3']),
  (4993,'Rob Leverett','R','h',123,'Elberton',null,null,null),
  (876,'Trey Rhodes','R','h',124,'Greensboro',null,null,null),
  (107,'Gloria Frazier','D','h',126,'Hephzibah',null,null,null),
  (4902,'Mark Newton','R','h',127,'Augusta',null,null,null),
  (738,'Mack Jackson','D','h',128,'Sandersville',null,null,null),
  (5056,'Karlton Howard','D','h',129,'Augusta',null,null,null),
  (5048,'Lynn Heffner','D','h',130,'Augusta',null,null,null),
  (4879,'Jodi Lott','R','h',131,'Evans',null,null,null),
  (847,'Brian Prince','D','h',132,'Augusta',null,null,null),
  (5049,'Ken Vance','R','h',133,'Milledgeville',null,null,null),
  (148,'David Knight','R','h',134,'Griffin',null,null,null),
  (5004,'Beth Camp','R','h',135,'Concord',null,null,null),
  (5005,'David Jenkins','R','h',136,'Grantville',null,null,null),
  (71,'Debbie Buckner','D','h',137,'Junction City',null,null,null),
  (215,'Vance Smith','R','h',138,'Pine Mountain',null,null,null),
  (5050,'Tremaine Teddy Reese','D','h',140,'Columbus',null,null,null),
  (133,'Carolyn Hugley','D','h',141,'Columbus',null,null,null),
  (794,'Miriam Paris','D','h',142,'Macon',null,null,null),
  (793,'James Beverly','D','h',143,'Macon',null,null,array['af54ed0c-c138-4c90-82c1-c9f2d7512a49']),
  (4958,'Dale Washburn','R','h',144,'Macon',null,null,null),
  (791,'Robert Dickey','R','h',145,'Musella',null,null,null),
  (1878,'Shaw Blackmon','R','h',146,'Bonaire','baa90538-cb5b-492f-bf6a-3c120d61ce9f'::uuid,'ga_gtcfc_candidate:shaw-blackmon (migration 177)',null),
  (5051,'Bethany Ballard','R','h',147,'Warner Robins',null,null,null),
  (4960,'Noel Williams Jr.','R','h',148,'Cordele',null,null,null),
  (4959,'Danny Mathis','R','h',149,'Cochran',null,null,null),
  (811,'Patty Marie Stinson','D','h',150,'Butler',null,null,null),
  (81,'Mike Cheokas','R','h',151,'Americus',null,null,array['315481d6-13a7-4005-959e-144bc16f6bcf']),
  (4969,'Bill Yearta','R','h',152,'Sylvester',null,null,null),
  (5052,'David Sampson','D','h',153,'Albany',null,null,null),
  (115,'Gerald Greene','R','h',154,'Cuthbert',null,null,null),
  (781,'Matt Hatchett','R','h',155,'Dublin',null,null,null),
  (5010,'Leesa Hagan','R','h',156,'Lyons',null,null,null),
  (863,'Bill Werkheiser','R','h',157,'Glennville',null,null,null),
  (183,'Butch Parrish','R','h',158,'Swainsboro',null,null,null),
  (73,'Jon Burns','R','h',159,'Newington',null,null,null),
  (5053,'Lehman Franklin','R','h',160,'Statesboro',null,null,null),
  (823,'Bill Hitchens','R','h',161,'Rincon',null,null,null),
  (4881,'Carl Gilliard','D','h',162,'Savannah',null,null,null),
  (5054,'Anne Allen Westbrook','D','h',163,'Savannah',null,null,null),
  (219,'Ron Stephens','R','h',164,'Savannah',null,null,null),
  (5011,'Edna Jackson','D','h',165,'Savannah',null,null,null),
  (862,'Jesse Petrea','R','h',166,'Savannah',null,null,null),
  (303,'Buddy DeLoach','R','h',167,'Townsend',null,null,null),
  (230,'Al Williams','D','h',168,'Midway',null,null,null),
  (1877,'Clay Pirkle','R','h',169,'Ashburn',null,null,array['025011f4-5a00-4efd-98da-f1f56f356649']),
  (130,'Penny Houston','R','h',170,'Nashville',null,null,null),
  (4970,'Joe Campbell','R','h',171,'Camilla',null,null,null),
  (5058,'Chas Cannon','R','h',172,'Moultrie',null,null,null),
  (786,'Darlene Taylor','R','h',173,'Thomasville',null,null,null),
  (859,'John Corbett','R','h',174,'Lake Park',null,null,null),
  (4923,'John LaHood','R','h',175,'Valdosta',null,null,null),
  (4967,'James Burchett','R','h',176,'Waycross',null,null,null),
  (831,'Dexter Sharper','D','h',177,'Valdosta',null,null,null),
  (4961,'Steven Meeks','R','h',178,'Screven',null,null,null),
  (5055,'Rick Townsend','R','h',179,'Brunswick',null,null,null),
  (4962,'Steven Sainz','R','h',180,'St. Marys',null,null,null),
  (784,'Ben Watson','R','s',1,'Savannah',null,null,null),
  (5007,'Derek Mallow','D','s',2,'Savannah','9a2574f3-f37c-4cdc-9c19-cd9094404500'::uuid,'FEC contributor row: GA, employer STATE OF GEORGIA, occupation STATE SENATOR',null),
  (5013,'Mike Hodges','R','s',3,'Brunswick',null,null,null),
  (4972,'Billy Hickman','R','s',4,'Statesboro',null,null,null),
  (4924,'Sheikh Rahman','D','s',5,'Lawrenceville',null,null,null),
  (5014,'Jason Esteves','D','s',6,'Atlanta',null,null,array['a763bac1-6f68-4a60-a812-ae5d7703c7dc']),
  (5015,'Nabilah Parkes','D','s',7,'Duluth',null,null,null),
  (4977,'Russ Goodman','R','s',8,'Cogdell',null,null,null),
  (4978,'Nikki Merritt','D','s',9,'Grayson',null,null,null),
  (28,'Emanuel Jones','D','s',10,'Decatur',null,null,null),
  (837,'Sam Watson','R','s',11,'Moultrie',null,null,null),
  (209,'Freddie Powell Sims','D','s',12,'Dawson',null,null,null),
  (4971,'Carden Summers','R','s',13,'Cordele',null,null,null),
  (4942,'Josh McLaurin','D','s',14,'Sandy Springs',null,null,array['4f1377c4-ba1c-44f5-b895-23be47d646d5']),
  (17,'Ed Harbison','D','s',15,'Columbus',null,null,null),
  (850,'Marty Harbin','R','s',16,'Tyrone',null,null,null),
  (835,'Brian Strickland','R','s',17,'McDonough',null,null,null),
  (852,'John F. Kennedy','R','s',18,'Macon',null,null,null),
  (4908,'Blake Tillery','R','s',19,'Vidalia',null,null,null),
  (4878,'Larry Walker III','R','s',20,'Perry',null,null,null),
  (840,'Brandon Beach','R','s',21,'Alpharetta','5a1cfbce-61c8-40b4-bc02-4f01b2149130'::uuid,'plum_individual:160328 (Brandon Beach, Treasurer of the United States from 2025)',null),
  (851,'Harold Jones II','D','s',22,'Augusta',null,null,null),
  (4979,'Max Burns','R','s',23,'Sylvania',null,null,null),
  (723,'Lee Anderson','R','s',24,'Grovetown',null,null,null),
  (4905,'Rick Williams','R','s',25,'Milledgeville',null,null,null),
  (157,'David Lucas','D','s',26,'Macon',null,null,null),
  (4925,'Greg Dolezal','R','s',27,'Cumming',null,null,null),
  (4907,'Matt Brass','R','s',28,'Newnan',null,null,null),
  (4926,'Randy Robertson','R','s',29,'Cataula',null,null,null),
  (62,'Timothy Bearden','R','s',30,'Carrollton',null,null,null),
  (4980,'Jason Anavitarte','R','s',31,'Dallas',null,null,null),
  (4910,'Kay Kirkpatrick','R','s',32,'Marietta','8447a5c9-4916-405b-9f60-5e60c802d358'::uuid,'FEC contributor row: GA, employer GA GENERAL ASSEMBLY, occupation SENATOR',array['d39d6d90-bff2-4539-a024-eaa6e9bd91e7']),
  (855,'Michael ''Doc'' Rhett','D','s',33,'Marietta',null,null,null),
  (41,'Valencia Seay','D','s',34,'Riverdale',null,null,null),
  (372,'Donzella James','D','s',35,'Atlanta',null,null,null),
  (33,'Nan Orrock','D','s',36,'Atlanta','b58671e3-c95a-423a-9fac-c20a84c5793e'::uuid,'GTCFC contributor row: employer Georgia General Assembly, occupation Elected official',array['beee8985-29d2-433e-a43e-cd33c02e5f62']),
  (203,'Ed Setzler','R','s',37,'Acworth',null,null,null),
  (47,'Horacena Tate','D','s',38,'Atlanta',null,null,null),
  (4985,'Sonya Halpern','D','s',39,'Atlanta','2cf38a42-7f94-4081-abf1-b745b294a0b0'::uuid,'FEC contributor row: GA, employer STATE OF GA, occupation STATE SENATOR',null),
  (311,'Sally Harrell','D','s',40,'Atlanta',null,null,null),
  (4981,'Kim Jackson','D','s',41,'Stone Mountain',null,null,null),
  (768,'Elena Parent','D','s',42,'Atlanta',null,null,array['99d1816d-5a0f-421e-9201-9e03c16c9301']),
  (807,'Tonya Anderson','D','s',43,'Lithonia',null,null,null),
  (10,'Gail Davenport','D','s',44,'Jonesboro',null,null,null),
  (4982,'Clint Dixon','R','s',45,'Gwinnett',null,null,null),
  (9,'Bill Cowsert','R','s',46,'Athens',null,null,null),
  (751,'Frank Ginn','R','s',47,'Danielsville',null,null,null),
  (5016,'Shawn Still','R','s',48,'Suwanee',null,null,array['0d19d19c-da3f-4209-896c-c76920be4d6e']),
  (5017,'Shelly Echols','R','s',49,'Gainesville',null,null,null),
  (4984,'Bo Hatchett','R','s',50,'Cornelia',null,null,null),
  (752,'Steve Gooch','R','s',51,'Dahlonega',null,null,null),
  (838,'Chuck Hufstetler','R','s',52,'Rome','6d6f7860-882e-47ad-a39e-e24a38e3a2a8'::uuid,'ga_gtcfc_candidate:chuck-hufstetler (migration 177)',null),
  (4933,'Colton Moore','R','s',53,'Trenton','e42a62d3-3e9c-4301-80f1-ce3f48a6aa14'::uuid,'fec_candidate:H6GA14193 (Colton Moore, Georgia, U.S. House 2026)',null),
  (4909,'Chuck Payne','R','s',54,'Dalton',null,null,null),
  (5,'Gloria Butler','D','s',55,'Stone Mountain',null,null,null),
  (754,'John Albers','R','s',56,'Roswell','dfcb7f18-39cf-4c9f-9caf-9f970c4146c4'::uuid,'ga_gtcfc_candidate:john-albers (migration 177)',null);

create temp table ga_members_x on commit drop as
select m.*,
       case m.ch when 'h' then 'house' else 'senate' end as chamber,
       case m.ch when 'h' then 'House' else 'Senate' end as chamber_label,
       'ga_legis_member:' || m.legis_id as internal_key,
       jsonb_strip_nulls(jsonb_build_object(
         'state','GA',
         'role', format('Georgia %s (%s), District %s, 157th General Assembly (2023-2024)', case m.ch when 'h' then 'House' else 'Senate' end, m.party, m.district),
         'ga_legis_member_id', m.legis_id, 'ga_legis_chamber', case m.ch when 'h' then 'house' else 'senate' end,
         'ga_legis_district', m.district, 'ga_legis_party', m.party, 'ga_legis_city', m.city,
         'ga_legis_profile', format('https://www.legis.ga.gov/members/%s/%s?session=1031', case m.ch when 'h' then 'house' else 'senate' end, m.legis_id),
         'ga_legis_identity_evidence', m.evidence,
         'possible_twin_ids', to_jsonb(m.twins))) as md
from ga_members m;

insert into entities (name, type, description, external_ids, metadata, sectors)
-- Name tiers: bare name; "(Georgia)" when the bare name is taken; "(Georgia House|Senate)" when both are taken
-- (Teri Anulewicz and Becky Evans already have bare and "(Georgia)" contributor rows from the GTCFC loader).
select case
         when not exists (select 1 from entities e2 where lower(e2.name) = lower(x.name) and e2.type = 'person') then x.name
         when not exists (select 1 from entities e2 where lower(e2.name) = lower(x.name || ' (Georgia)') and e2.type = 'person') then x.name || ' (Georgia)'
         else x.name || ' (Georgia ' || x.chamber_label || ')' end,
       'person',
       format('Georgia %s member (%s, District %s, %s), 157th General Assembly (2023-2024); legis.ga.gov member ID %s.',
              x.chamber_label, case x.party when 'D' then 'Democrat' else 'Republican' end, x.district, x.city, x.legis_id),
       jsonb_build_object('internal_key', x.internal_key),
       x.md || '{"source":"migration_230"}'::jsonb, array[]::text[]
from ga_members_x x
where x.reuse_id is null
  and not exists (select 1 from entities e where e.external_ids->>'internal_key' = x.internal_key);

-- Reused rows: add the seat identity (no key or name changes).
update entities e set metadata = e.metadata || x.md
from ga_members_x x where x.reuse_id = e.id;

create temp table ga_member_ids on commit drop as
select x.legis_id, x.chamber, x.district, coalesce(x.reuse_id, e.id) as member_id
from ga_members_x x
left join entities e on x.reuse_id is null and e.external_ids->>'internal_key' = x.internal_key;

-- 2. Roll calls: member id, vote number, position as printed (Y/N/NV/E).
create temp table ga_roll (legis_id integer, roll_number integer, position_raw text) on commit drop;
insert into ga_roll values
(5025,580,'N'), (5044,580,'N'), (806,580,'N'), (4989,580,'Y'), (4915,580,'N'), (4983,580,'N'), (5051,580,'Y'), (808,580,'Y'),
(5037,580,'N'), (5020,580,'Y'), (4966,580,'Y'), (4890,580,'E'), (5061,580,'N'), (810,580,'E'), (793,580,'N'), (1878,580,'Y'),
(4893,580,'N'), (69,580,'N'), (71,580,'Y'), (4967,580,'Y'), (4895,580,'N'), (73,580,'NV'), (75,580,'Y'), (4986,580,'Y'),
(5004,580,'Y'), (5023,580,'Y'), (4970,580,'Y'), (4880,580,'NV'), (5058,580,'Y'), (4911,580,'N'), (795,580,'Y'), (3877,580,'N'),
(5057,580,'Y'), (81,580,'Y'), (867,580,'Y'), (4953,580,'N'), (4892,580,'Y'), (86,580,'Y'), (859,580,'Y'), (5021,580,'Y'),
(5036,580,'N'), (5002,580,'Y'), (5024,580,'N'), (5047,580,'Y'), (4947,580,'N'), (303,580,'Y'), (92,580,'Y'), (791,580,'Y'),
(817,580,'N'), (5038,580,'N'), (95,580,'Y'), (4886,580,'Y'), (797,580,'N'), (846,580,'Y'), (4937,580,'Y'), (4965,580,'Y'),
(762,580,'E'), (4946,580,'Y'), (5046,580,'Y'), (5053,580,'Y'), (107,580,'E'), (819,580,'N'), (4955,580,'Y'), (4934,580,'N'),
(4881,580,'N'), (5031,580,'N'), (115,580,'Y'), (4936,580,'N'), (4987,580,'Y'), (5010,580,'Y'), (781,580,'Y'), (19,580,'Y'),
(5048,580,'NV'), (5003,580,'N'), (4899,580,'Y'), (823,580,'N'), (769,580,'Y'), (4943,580,'N'), (4954,580,'N'), (5042,580,'Y'),
(5018,580,'Y'), (130,580,'Y'), (5056,580,'N'), (5033,580,'Y'), (133,580,'N'), (4952,580,'N'), (4891,580,'N'), (738,580,'E'),
(5011,580,'N'), (755,580,'Y'), (5005,580,'Y'), (4885,580,'Y'), (142,580,'Y'), (143,580,'N'), (825,580,'N'), (770,580,'Y'),
(4950,580,'N'), (148,580,'Y'), (4923,580,'Y'), (4993,580,'Y'), (5001,580,'N'), (4999,580,'N'), (4879,580,'Y'), (826,580,'Y'),
(5035,580,'N'), (4995,580,'N'), (163,580,'E'), (164,580,'Y'), (5045,580,'Y'), (4894,580,'N'), (4959,580,'Y'), (845,580,'N'),
(5022,580,'Y'), (4992,580,'Y'), (4961,580,'Y'), (5029,580,'N'), (172,580,'N'), (4935,580,'N'), (5008,580,'NV'), (5043,580,'N'),
(765,580,'N'), (5030,580,'N'), (4902,580,'Y'), (5041,580,'N'), (5028,580,'N'), (181,580,'Y'), (5026,580,'N'), (794,580,'E'),
(4901,580,'N'), (183,580,'Y'), (184,580,'Y'), (5060,580,'Y'), (862,580,'Y'), (1877,580,'Y'), (187,580,'Y'), (847,580,'N'),
(5050,580,'N'), (5040,580,'Y'), (876,580,'Y'), (4883,580,'Y'), (5019,580,'Y'), (4994,580,'N'), (5039,580,'N'), (4962,580,'Y'),
(5052,580,'N'), (4916,580,'N'), (4964,580,'N'), (766,580,'N'), (5009,580,'Y'), (831,580,'N'), (4887,580,'Y'), (4990,580,'Y'),
(832,580,'Y'), (212,580,'Y'), (215,580,'Y'), (219,580,'Y'), (811,580,'Y'), (45,580,'N'), (849,580,'Y'), (4998,580,'N'),
(786,580,'Y'), (4991,580,'Y'), (4996,580,'N'), (5055,580,'Y'), (5034,580,'N'), (5049,580,'Y'), (4988,580,'Y'), (4958,580,'Y'),
(863,580,'N'), (5054,580,'Y'), (4956,580,'Y'), (760,580,'N'), (4938,580,'N'), (230,580,'N'), (4960,580,'Y'), (778,580,'Y'),
(5027,580,'N'), (4969,580,'Y'), (754,667,'Y'), (4980,667,'Y'), (723,667,'Y'), (807,667,'N'), (840,667,'Y'), (62,667,'N'),
(4907,667,'Y'), (4979,667,'Y'), (5,667,'N'), (9,667,'Y'), (10,667,'N'), (4982,667,'Y'), (4925,667,'Y'), (5017,667,'Y'),
(5014,667,'N'), (751,667,'N'), (752,667,'Y'), (4977,667,'Y'), (4985,667,'N'), (850,667,'E'), (17,667,'N'), (311,667,'N'),
(4984,667,'Y'), (4972,667,'Y'), (5013,667,'Y'), (838,667,'Y'), (4981,667,'N'), (372,667,'N'), (28,667,'N'), (851,667,'N'),
(852,667,'Y'), (4910,667,'Y'), (157,667,'Y'), (5007,667,'N'), (4942,667,'N'), (4978,667,'N'), (4933,667,'Y'), (33,667,'N'),
(768,667,'N'), (5015,667,'N'), (4909,667,'Y'), (4924,667,'N'), (855,667,'N'), (4926,667,'Y'), (41,667,'N'), (203,667,'Y'),
(209,667,'E'), (5016,667,'Y'), (835,667,'E'), (4971,667,'Y'), (47,667,'E'), (4908,667,'Y'), (4878,667,'E'), (784,667,'Y'),
(837,667,'Y'), (4905,667,'Y');

create temp table ga_roll_resolved on commit drop as
select r.legis_id, r.roll_number, r.position_raw, i.chamber, i.district, i.member_id,
       case r.position_raw when 'Y' then 'yea' when 'N' then 'nay' else 'not_voting' end as vote_position
from ga_roll r join ga_member_ids i on i.legis_id = r.legis_id;

do $$
declare missing int; n int;
begin
  select count(*) into n from ga_roll_resolved;
  select count(*) into missing from ga_roll_resolved where member_id is null;
  if n <> 234 or missing > 0 then raise exception 'roll rows % (expected 234), % without a member entity', n, missing; end if;
end $$;

-- 3. votes rows
insert into votes (member_entity_id, outcome_id, chamber, congress, session, roll_number, vote_position, vote_date, source_url, metadata)
select r.member_id, o.id, r.chamber, 157, 2, r.roll_number, r.vote_position,
       case r.roll_number when 580 then date '2024-02-27' else date '2024-03-14' end,
       'https://www.legis.ga.gov/legislation/66812',
       jsonb_build_object('source','migration_230','state','GA','motion','PASSAGE','position_raw',r.position_raw,
                          'excused', r.position_raw = 'E','ga_legis_member_id',r.legis_id,'district',r.district,
                          'vote_detail_url', case r.roll_number when 580 then 'https://www.legis.ga.gov/api/Vote/detail/23050' else 'https://www.legis.ga.gov/api/Vote/detail/24277' end,
                          'data_center_study',true)
from ga_roll_resolved r
join policy_outcomes o on o.metadata->>'bill_slug' = 'ga-hb1192-2023-2024'
on conflict (member_entity_id, outcome_id, roll_number) do nothing;

-- 4. voted_on edges (one per member per roll call; the House and Senate
--    memberships do not overlap, so one edge per member).
insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select r.member_id, o.id, 'voted_on',
       case r.position_raw when 'Y' then 'Voted yea' when 'N' then 'Voted nay' when 'E' then 'Excused (did not vote)' else 'Did not vote' end
       || ' on ' || case r.chamber when 'house' then 'House passage of HB 1192, Vote #580, Feb 27, 2024 (96-71)' else 'Senate passage of HB 1192, Vote #667, Mar 14, 2024 (29-22)' end || '.',
       case r.roll_number when 580 then date '2024-02-27' else date '2024-03-14' end,
       case r.roll_number when 580 then 'https://www.legis.ga.gov/api/Vote/detail/23050' else 'https://www.legis.ga.gov/api/Vote/detail/24277' end,
       'vote_record',
       jsonb_build_object('source','migration_230','vote_position',r.vote_position,'position_raw',r.position_raw,'chamber',r.chamber,
                          'roll_number',r.roll_number,'data_center_study',true)
from ga_roll_resolved r
join policy_outcomes o on o.metadata->>'bill_slug' = 'ga-hb1192-2023-2024'
where not exists (select 1 from relationships x
  where x.source_entity_id = r.member_id and x.target_outcome_id = o.id and x.relationship_type = 'voted_on');

-- 5. Outcome metadata: every roll call on the bill, with the motion.
update policy_outcomes
set description = replace(description, 'Senate passed 32-22 (Vote #659, March 14, 2024)', 'Senate passed 29-22 (Vote #667, March 14, 2024)'),
    metadata = metadata || jsonb_build_object(
  'roll_calls', jsonb_build_array(
    jsonb_build_object('chamber','house','vote','#580','motion','PASSAGE','date','2024-02-27','yea',96,'nay',71,'not_voting',6,'excused',7,'detail_url','https://www.legis.ga.gov/api/Vote/detail/23050','members_loaded',true),
    jsonb_build_object('chamber','senate','vote','#658','motion','MOTION TO ENGROSS: HB 1192, HB 1339','date','2024-03-14','yea',27,'nay',22,'not_voting',3,'excused',4,'detail_url','https://www.legis.ga.gov/api/Vote/detail/24268','members_loaded',false),
    jsonb_build_object('chamber','senate','vote','#659','motion','MOTION TO RECONSIDER','date','2024-03-14','yea',32,'nay',22,'not_voting',0,'excused',2,'detail_url','https://www.legis.ga.gov/api/Vote/detail/24269','members_loaded',false),
    jsonb_build_object('chamber','senate','vote','#660','motion','MOTION TO ENGROSS: HB 1192, HB 1339','date','2024-03-14','yea',32,'nay',22,'not_voting',0,'excused',2,'detail_url','https://www.legis.ga.gov/api/Vote/detail/24270','members_loaded',false),
    jsonb_build_object('chamber','senate','vote','#666','motion','MOTION TO TABLE','date','2024-03-14','yea',21,'nay',30,'not_voting',0,'excused',5,'detail_url','https://www.legis.ga.gov/api/Vote/detail/24276','members_loaded',false),
    jsonb_build_object('chamber','senate','vote','#667','motion','PASSAGE','date','2024-03-14','yea',29,'nay',22,'not_voting',0,'excused',5,'detail_url','https://www.legis.ga.gov/api/Vote/detail/24277','members_loaded',true)),
  'chamber_votes', ((metadata->'chamber_votes') - 'senate_vote_659') || jsonb_build_object('senate_vote_667', jsonb_build_object('date','2024-03-14','yea',29,'nay',22,'exc',5,'motion','PASSAGE')),
  'roll_call_source','migration_230')
where metadata->>'bill_slug' = 'ga-hb1192-2023-2024';

-- 6. Checks against the official tallies.
do $$
declare hy int; hn int; hx int; sy int; sn int; sx int; edges int;
begin
  select count(*) filter (where v.chamber='house' and v.vote_position='yea'),
         count(*) filter (where v.chamber='house' and v.vote_position='nay'),
         count(*) filter (where v.chamber='house' and v.vote_position='not_voting'),
         count(*) filter (where v.chamber='senate' and v.vote_position='yea'),
         count(*) filter (where v.chamber='senate' and v.vote_position='nay'),
         count(*) filter (where v.chamber='senate' and v.vote_position='not_voting')
    into hy, hn, hx, sy, sn, sx
  from votes v join policy_outcomes o on o.id = v.outcome_id
  where o.metadata->>'bill_slug' = 'ga-hb1192-2023-2024';
  if (hy, hn, hx, sy, sn, sx) is distinct from (96, 71, 11, 29, 22, 5) then
    raise exception 'HB 1192 votes % % % / % % % do not match 96-71-11 / 29-22-5', hy, hn, hx, sy, sn, sx;
  end if;
  select count(*) into edges from relationships r join policy_outcomes o on o.id = r.target_outcome_id
  where o.metadata->>'bill_slug' = 'ga-hb1192-2023-2024' and r.relationship_type = 'voted_on';
  if edges < 234 then raise exception 'expected 234 voted_on edges, found %', edges; end if;
  if exists (select 1 from policy_outcomes where metadata->>'bill_slug' = 'ga-hb1192-2023-2024' and description like '%Vote #659%') then
    raise exception 'HB 1192 description still cites Vote #659';
  end if;
end $$;

commit;
