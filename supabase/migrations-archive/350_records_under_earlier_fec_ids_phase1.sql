-- 350: 145 more records that held 2024 money under an earlier or unrelated
-- FEC committee id (full FEC check of 2026-11-24, phase 1 of the remaining
-- 482). Applied 2026-11-25.
--
-- For each record a sample of its own rows was looked up on the other filer's
-- schedule at the FEC: who itemized a payment the payer reported, or which
-- committee the recipient named for a gift. A record is in this list when
-- that evidence names one committee, active in 2024, with a like name or the
-- same FEC candidate, and nothing points elsewhere.
--
-- qpq_apply_fec_id_plan(tag) works through qpq_fec_id_plan for a tag. Each
-- record goes through qpq_move_committee_rows (migration 348): rows outside
-- the earlier id's own cycles move to the record that carries the current
-- id, and the two records are merged when nothing stays. Where no record
-- existed under the current id, the record takes that id. Every step is
-- logged in qpq_fec_id_corrections under the tag.
--
--   keep    the cycles in which the earlier id itself filed (2024 left out:
--           the FEC has no 2024 totals for it)
--   same_f  the record's name is the FEC name of the earlier id, i.e. an
--           earlier committee of the same name; otherwise the id belonged to
--           an unrelated committee and is dropped as a lookup key
--
-- The work runs longer than the API's statement limit, so the last statement
-- was run through pg_cron (SET statement_timeout = 0) and the ledger row for
-- this migration was written when the function was created.

create table if not exists public.qpq_fec_id_plan (
  tag text not null,
  dup uuid not null,
  f_id text not null,
  t_id text not null,
  keep int[] not null default '{}',
  same_f boolean not null default true,
  primary key (tag, dup)
);
alter table public.qpq_fec_id_plan enable row level security;

insert into public.qpq_fec_id_plan (tag, dup, f_id, t_id, keep, same_f)
select '350', x.dup, x.f_id, x.t_id, x.keep, x.same_f
from jsonb_to_recordset($plan$[{"dup":"80c81cc7-b3ac-4e2d-a608-9050fb7bd742","f_id":"C00791475","t_id":"C00844993","keep":[2022],"same_f":true},{"dup":"5eb9f4a6-57ed-40e3-8d20-973b80b7d055","f_id":"C00460162","t_id":"C00554709","keep":[2010,2012,2014,2016],"same_f":true},{"dup":"3a3fdd0a-6ecf-4874-a9bf-848d18edde5f","f_id":"C00678870","t_id":"C00880294","keep":[2018,2020,2022],"same_f":true},{"dup":"a80890ef-134c-4d1e-ae38-381c53c83415","f_id":"C00671859","t_id":"C00714261","keep":[2018,2020,2022],"same_f":true},{"dup":"455a232a-f3bf-41d5-8415-22c108d4a76f","f_id":"C00679381","t_id":"C00837518","keep":[2018,2020],"same_f":true},{"dup":"871947c1-67c7-4bef-aafc-d529551a9159","f_id":"C00921544","t_id":"C00856401","keep":[2026],"same_f":true},{"dup":"75ca6865-4604-4331-8441-a2ca275e3a11","f_id":"C00626507","t_id":"C00696088","keep":[2016,2018,2020],"same_f":true},{"dup":"e336e60e-22e0-47c8-b3ef-ca3eecac7199","f_id":"C00723072","t_id":"C00765719","keep":[2020,2022],"same_f":true},{"dup":"d3983800-1507-4744-829b-ee49c4dad37b","f_id":"C00350520","t_id":"C00721332","keep":[2000,2002,2004,2006,2008,2010,2012,2014,2016,2018,2020],"same_f":true},{"dup":"af1bc36b-5d32-467d-be67-968e7e54e92d","f_id":"C00553297","t_id":"C00866749","keep":[2014,2016],"same_f":true},{"dup":"6e90e255-263f-4c6b-921d-0475bd208010","f_id":"C00661405","t_id":"C00431056","keep":[],"same_f":false},{"dup":"a7d4b7aa-93ee-40e7-a28a-b8a111d96627","f_id":"C00025163","t_id":"C00186288","keep":[1976,1978,1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002],"same_f":true},{"dup":"4bd0ead0-1119-4cb0-85b2-d673b9200751","f_id":"C00550871","t_id":"C00778159","keep":[2014,2016,2018,2020],"same_f":true},{"dup":"bbf300b6-04cc-4175-bca3-f545ae0dd64a","f_id":"C00366781","t_id":"C00693796","keep":[2002,2004,2006,2008,2010,2012,2014,2016],"same_f":true},{"dup":"73b3f314-7fa0-43f5-8ddc-15cf9a3cb3a5","f_id":"C00586982","t_id":"C00744946","keep":[2016,2018],"same_f":true},{"dup":"d326e760-80bd-483e-ac50-b81a7bbb2e23","f_id":"C00822627","t_id":"C00855973","keep":[2022],"same_f":true},{"dup":"39eeeeca-f1a5-440f-822f-81635bd7f09a","f_id":"C00632950","t_id":"C00755074","keep":[2018,2020],"same_f":true},{"dup":"b370d47b-b9cb-47a7-8239-4942fbe43acf","f_id":"C00449173","t_id":"C00016683","keep":[],"same_f":false},{"dup":"d56dec9e-3c70-41cb-840b-784d27514a37","f_id":"C00480384","t_id":"C00570960","keep":[2010,2012,2014,2016,2018],"same_f":true},{"dup":"26ef98e7-ec44-4a90-85cb-022704ee6713","f_id":"C00027623","t_id":"C00011114","keep":[1976,1978,1980,1982,1984,1986],"same_f":true},{"dup":"907a8867-e543-4621-8f8c-ec88d1807cd2","f_id":"C00189126","t_id":"C00384354","keep":[1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006],"same_f":true},{"dup":"f526501b-9aa9-4613-89ed-9e13005d17f2","f_id":"C00273755","t_id":"C00538975","keep":[1992,1994,1996,1998,2000,2002,2004,2010,2012],"same_f":true},{"dup":"7bc719c5-c3f9-451a-9b14-2136fac8bbf7","f_id":"C00579896","t_id":"C00632257","keep":[2016,2018],"same_f":true},{"dup":"bb1c116c-9be9-4751-acb4-1b0d420b951f","f_id":"C00039016","t_id":"C00290973","keep":[1976,1978,1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006,2008,2010,2012,2014,2016,2018,2020,2022],"same_f":true},{"dup":"49c573b9-761c-49dc-883b-365c4c41652b","f_id":"C00356808","t_id":"C00426775","keep":[2000,2002,2004],"same_f":true},{"dup":"c5299fe1-ec88-4143-b931-fc7142d1d279","f_id":"C00326868","t_id":"C00326389","keep":[1998,2000,2002,2004,2006,2008,2010,2012,2014,2016,2018,2020,2022],"same_f":true},{"dup":"a30dafe8-36ab-489a-b540-2a963eeb5b61","f_id":"C00486837","t_id":"C00540187","keep":[2010,2012,2014,2016],"same_f":true},{"dup":"f31cb11d-d6b3-4945-bda9-8713e9a3e5df","f_id":"C00410191","t_id":"C00431353","keep":[2006,2008,2010,2012,2014,2016],"same_f":true},{"dup":"0358f45a-eaa6-47ea-b470-08099edaf50b","f_id":"C00505578","t_id":"C00770255","keep":[2012,2014,2016,2018],"same_f":true},{"dup":"aaeba17f-0fed-4a1e-9fef-fc31eec60a8c","f_id":"C00506733","t_id":"C00183962","keep":[2012,2014,2016,2018,2020,2022],"same_f":true},{"dup":"37f48d98-f9c0-4056-810b-a08f322261a1","f_id":"C00204669","t_id":"C00256925","keep":[1986,1988,1990],"same_f":true},{"dup":"458898c5-59d0-492c-ba04-cd25aefff2d2","f_id":"C00474569","t_id":"C00504704","keep":[],"same_f":false},{"dup":"fe76bc47-97e1-4f03-b9fa-5ca4af6e5a0d","f_id":"C00551838","t_id":"C00712695","keep":[2014,2016,2018,2020],"same_f":true},{"dup":"a1e770d8-42cd-4106-a613-2f87f7a166db","f_id":"C00396028","t_id":"C00578567","keep":[2004,2006,2008,2010,2012,2014,2016],"same_f":true},{"dup":"3186e263-88c6-483e-adf1-fa8af10909cd","f_id":"C00166512","t_id":"C00411694","keep":[],"same_f":false},{"dup":"643404f5-bbcd-4e66-af54-76aecfa984f0","f_id":"C00583278","t_id":"C00525600","keep":[2016],"same_f":true},{"dup":"cfd45824-bfee-4fa4-852f-b3159da9c69e","f_id":"C00657932","t_id":"C00460972","keep":[2018,2020],"same_f":true},{"dup":"2496893b-b2ed-4fc7-98b4-b773e0abaeb5","f_id":"C00428276","t_id":"C00763649","keep":[],"same_f":false},{"dup":"2c5b6f24-8797-4596-bc24-a926f658008c","f_id":"C00389163","t_id":"C00348607","keep":[2004,2006],"same_f":true},{"dup":"531725ec-d6de-4ec9-9316-ed866a62c887","f_id":"C00470021","t_id":"C00545830","keep":[2010,2012,2014],"same_f":true},{"dup":"f485ad96-635f-4e04-b78e-ba0d0c6917d6","f_id":"C00293704","t_id":"C00477745","keep":[1994,1996,1998,2000],"same_f":true},{"dup":"66ddc152-bf6b-41a9-890c-a2d902670e22","f_id":"C00163816","t_id":"C00345306","keep":[1982,1984,1986,1988,1990,1992,1994,1996],"same_f":true},{"dup":"90f0e37a-1fc4-44be-8e9f-d84efbafcd21","f_id":"C00505065","t_id":"C00792283","keep":[2012,2014,2016,2018],"same_f":true},{"dup":"43d5e82b-bbde-441c-8be3-e3a0d2acb115","f_id":"C00702688","t_id":"C00717959","keep":[],"same_f":false},{"dup":"1cdb9024-3cae-4368-b979-460b8f83ea27","f_id":"C00130815","t_id":"C00235853","keep":[1980,1982,1984,1986,1988,1990],"same_f":true},{"dup":"1fe6c393-32f7-424c-bb7d-9fd7d4f24d61","f_id":"C00467365","t_id":"C00496760","keep":[2010,2012],"same_f":true},{"dup":"f467d804-7b07-429d-bbfb-5ca910eb59e7","f_id":"C00607432","t_id":"C00798322","keep":[2016,2018,2020],"same_f":true},{"dup":"b232954e-37d4-4099-93a9-7d2fd871f3fa","f_id":"C00076133","t_id":"C00104802","keep":[1978,1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006,2008,2010],"same_f":true},{"dup":"4040c380-d42f-4c34-a53b-9b4bfb568272","f_id":"C00429944","t_id":"C00300707","keep":[],"same_f":false},{"dup":"92325b47-070f-4f6b-b902-0f309367352a","f_id":"C00281816","t_id":"C00512673","keep":[1994,1996],"same_f":true},{"dup":"3011173a-69a0-469b-b7cf-795a7a3b7635","f_id":"C00650648","t_id":"C00850420","keep":[2018,2020,2022],"same_f":true},{"dup":"9d2bb8e2-a365-4090-bf58-b3b380595e0f","f_id":"C00566240","t_id":"C00820548","keep":[2014,2016,2018],"same_f":true},{"dup":"8889c04c-c212-4181-a0a9-8b1821be09b9","f_id":"C00293837","t_id":"C00680561","keep":[1994,1996,1998,2000,2002,2004],"same_f":true},{"dup":"2d614e3d-6ea6-4b58-9d38-8fe469c0d2f1","f_id":"C00547224","t_id":"C00629063","keep":[2014,2016],"same_f":true},{"dup":"5f165d9a-886d-44af-9e6d-99e8acc03f42","f_id":"C00371732","t_id":"C00540518","keep":[],"same_f":false},{"dup":"62d9e6df-75d9-4c42-95e7-3f206043525b","f_id":"C00393520","t_id":"C00343459","keep":[],"same_f":false},{"dup":"63b2ded6-a925-4f6a-bd47-3ab1c2508801","f_id":"C00030783","t_id":"C00303024","keep":[1976,1978,1980,1982,1984,1986,1988,1990,1992,1994,1996],"same_f":true},{"dup":"b1c83afd-0b2a-4135-b6a2-cd4940d498b4","f_id":"C00492223","t_id":"C00024869","keep":[],"same_f":false},{"dup":"b7eee520-9b92-4236-a3f0-a2079165a3b2","f_id":"C00349035","t_id":"C00000885","keep":[],"same_f":false},{"dup":"c7f92f07-c505-4ce2-8c86-120cc1a1dd17","f_id":"C00282210","t_id":"C00432856","keep":[],"same_f":false},{"dup":"dec82092-b697-4f65-a234-18df2e8d7059","f_id":"C00518654","t_id":"C00788968","keep":[2012,2014,2016,2018,2020,2022],"same_f":true},{"dup":"ede297b2-c446-4057-8e4e-f577387a9a96","f_id":"C00361634","t_id":"C00364455","keep":[2000],"same_f":true},{"dup":"0695b98e-816c-4efb-9ff1-619ef6426bf6","f_id":"C00692335","t_id":"C00692327","keep":[2018,2020],"same_f":true},{"dup":"0a49d7c2-7034-42c6-80e3-b34d9b97fc36","f_id":"C00829911","t_id":"C00305318","keep":[2022],"same_f":true},{"dup":"0f6d7291-73e3-4938-a35f-d73aa83eeace","f_id":"C00515114","t_id":"C00701102","keep":[2012,2014,2016,2018],"same_f":true},{"dup":"1617d729-db19-424f-9c5e-3829dbc51352","f_id":"C00140970","t_id":"C00491365","keep":[1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006],"same_f":true},{"dup":"32cdba57-ce9a-40e8-bd15-590eb4d9e49e","f_id":"C00441774","t_id":"C00558825","keep":[2008,2010,2014],"same_f":true},{"dup":"526fced1-ed22-43d5-9589-cc0874ed74a4","f_id":"C00436147","t_id":"C00779603","keep":[2008],"same_f":true},{"dup":"56c6394b-00c3-41d8-8a9f-b80668742b41","f_id":"C00026740","t_id":"C00784934","keep":[1976,1978,1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006],"same_f":true},{"dup":"579deab2-c64a-46e3-9f30-d9f12f3faa04","f_id":"C00498139","t_id":"C00771246","keep":[],"same_f":false},{"dup":"67b0be0a-b200-4fa9-826e-9f67c8bcd367","f_id":"C00491621","t_id":"C00348607","keep":[2010,2012],"same_f":true},{"dup":"9ee1eb29-0602-4f82-9f1d-1acc521cf1ab","f_id":"C00608968","t_id":"C00379735","keep":[2016,2018],"same_f":true},{"dup":"aa1853d9-d71a-49d7-8dc2-f5e2bbdb8701","f_id":"C00366617","t_id":"C00793976","keep":[2002,2004,2006,2008,2010,2012],"same_f":true},{"dup":"f872c1a9-93d6-47e6-978b-5a5f3777142e","f_id":"C00807271","t_id":"C00793760","keep":[2022],"same_f":true},{"dup":"050dfd1b-c985-4323-96cc-1fccb4720beb","f_id":"C00395970","t_id":"C00213173","keep":[2004,2006,2008],"same_f":true},{"dup":"deb2f1af-9796-4ffc-a1e9-09a8a31209b1","f_id":"C00259705","t_id":"C00497321","keep":[1992],"same_f":true},{"dup":"64fff18b-21cf-4d4c-9d89-bc34c34b030f","f_id":"C00439448","t_id":"C00654723","keep":[2008],"same_f":true},{"dup":"00dad4c0-3924-4fe6-bdde-ea611f53a31a","f_id":"C00742767","t_id":"C00847756","keep":[2020,2022],"same_f":true},{"dup":"0b7a4f03-4805-4787-a429-0b14b321c06f","f_id":"C00122614","t_id":"C00236414","keep":[1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002],"same_f":true},{"dup":"1ed6faf8-0e7f-4e9a-8df4-c64d0f2c3424","f_id":"C00573501","t_id":"C00359661","keep":[2016,2018,2020],"same_f":true},{"dup":"b31d636e-cab9-4df2-b106-7024699b1e61","f_id":"C00146084","t_id":"C00040394","keep":[1982,1984,1986,1988,1990,1992],"same_f":true},{"dup":"af2f1533-fdcb-4376-b0c4-6120c90cbc4a","f_id":"C00368480","t_id":"C00194746","keep":[],"same_f":false},{"dup":"21282f4e-33f9-497e-9b02-1afbf28087ff","f_id":"C00331066","t_id":"C00397505","keep":[1998,2000,2002,2004,2006,2008,2010,2012],"same_f":true},{"dup":"6d2ca168-871a-4e29-99a8-b4e7610bbe65","f_id":"C00422121","t_id":"C00765719","keep":[2006,2008],"same_f":true},{"dup":"979f3833-5d30-4f8d-8c57-b553427db0c2","f_id":"C00421776","t_id":"C00865592","keep":[2006,2008,2010,2012],"same_f":true},{"dup":"de6646d8-e4e1-4f2d-86b7-2435ca17c337","f_id":"C00564120","t_id":"C00864124","keep":[2014,2016,2018],"same_f":true},{"dup":"84dfef27-5fcc-467f-839f-c5f4d3b0b07e","f_id":"C00342311","t_id":"C00239947","keep":[2000,2002,2004,2006],"same_f":true},{"dup":"6691e516-24b6-440f-ab7e-4f9b6a489ea5","f_id":"C00655175","t_id":"C00846501","keep":[2018,2020,2022],"same_f":true},{"dup":"42175b97-7548-4b92-9d5b-4806c2ff7f67","f_id":"C00368811","t_id":"C00109017","keep":[],"same_f":false},{"dup":"cea0f135-c568-4727-aea4-f43ed762225e","f_id":"C00179473","t_id":"C00432252","keep":[1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006,2008],"same_f":true},{"dup":"80edba7a-643a-4f81-a84f-d2ed31e53375","f_id":"C00356105","t_id":"C00257337","keep":[2000,2002,2004],"same_f":true},{"dup":"d65e2437-3d28-4be8-beae-d14db03c4c08","f_id":"C00501957","t_id":"C00592659","keep":[2012],"same_f":true},{"dup":"1fa84b5e-04c5-405c-9080-1107a198ca39","f_id":"C00327528","t_id":"C00200139","keep":[],"same_f":false},{"dup":"2329a0f0-7414-4ad4-820c-7737d34eba8e","f_id":"C00343095","t_id":"C00113753","keep":[2000,2002,2004,2006,2008,2010,2012,2014,2016,2018],"same_f":true},{"dup":"d0f94c90-65d3-4b1e-b63f-f25ab786e9f2","f_id":"C00384099","t_id":"C00211318","keep":[2000,2002,2004],"same_f":true},{"dup":"0085a1ff-5178-4dbe-b37f-cabe441be5b1","f_id":"C00373282","t_id":"C00714865","keep":[2002,2004],"same_f":true},{"dup":"70e19085-4472-4ef1-b2da-cb71d3889778","f_id":"C00286104","t_id":"C00303305","keep":[1994,1996],"same_f":true},{"dup":"7fb9d9fb-ad6d-4808-8bbe-31309f3cc0b3","f_id":"C00254094","t_id":"C00330886","keep":[],"same_f":false},{"dup":"868cba04-f7ef-42d7-9b48-94bdda95f8fc","f_id":"C00357228","t_id":"C00551374","keep":[2000,2002],"same_f":true},{"dup":"c38966de-0145-48a0-a55c-c2787f7bb31c","f_id":"C00344671","t_id":"C00172619","keep":[2000,2002,2004,2006,2008,2010,2012,2014,2016,2018,2020,2022],"same_f":true},{"dup":"c4b6331f-a59e-4c8a-b046-fed00f1bee4e","f_id":"C00493908","t_id":"C00541011","keep":[2012,2014],"same_f":true},{"dup":"f57aee3f-78a1-4479-b9b7-d153cea4c9cb","f_id":"C00469007","t_id":"C00422980","keep":[2010],"same_f":true},{"dup":"9fd0a4b4-b5fb-41fe-b338-5f65f0989650","f_id":"C00544296","t_id":"C00849026","keep":[2014,2016,2018],"same_f":true},{"dup":"6aa69c96-69b8-4cc1-9252-d6ff04584757","f_id":"C00059683","t_id":"C00197095","keep":[1976,1978,1980,1982,1984,1986,1988,1990],"same_f":true},{"dup":"6acf8d05-b958-4773-9b6f-552b49f02702","f_id":"C00059329","t_id":"C00635706","keep":[1976,1978,1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006,2008,2010,2012,2014],"same_f":true},{"dup":"70d491ce-13b0-4ddf-8d17-ca69b9294286","f_id":"C00200196","t_id":"C00408468","keep":[1986,1988,1990,1992,1994],"same_f":true},{"dup":"f3a36ed8-6b71-454f-9948-a7490a2f8263","f_id":"C00144477","t_id":"C00001727","keep":[1982],"same_f":true},{"dup":"098fea9b-711a-40f5-9d41-8ebc26b70ee5","f_id":"C00200808","t_id":"C00726372","keep":[1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006],"same_f":true},{"dup":"84dc3b9b-0881-425a-9111-01004fbbbb51","f_id":"C00368506","t_id":"C00457325","keep":[2002,2004,2006],"same_f":true},{"dup":"98e8a3a8-8323-4cc0-932f-27b69b8381c0","f_id":"C00389080","t_id":"C00462374","keep":[2004,2006,2008],"same_f":true},{"dup":"9baebea0-9bc0-4dc8-9167-193d3c5dbdb5","f_id":"C00451807","t_id":"C00543983","keep":[],"same_f":false},{"dup":"d571b1c4-f4bc-4ee1-9ff7-5341edbfd22a","f_id":"C00581298","t_id":"C00800649","keep":[2016],"same_f":true},{"dup":"f5b717d2-97ec-4132-a125-8ee368dd99a0","f_id":"C00506790","t_id":"C00504019","keep":[2012],"same_f":true},{"dup":"c3137653-18bf-41a0-a0ce-9b7d4e34833e","f_id":"C00737353","t_id":"C00188177","keep":[2020,2022],"same_f":true},{"dup":"d7aa3faa-2a6d-490c-8b1a-dd61fc80bc5f","f_id":"C00300491","t_id":"C00342972","keep":[1996,1998],"same_f":true},{"dup":"684f79c7-327b-4c5a-b9d0-6a77440212af","f_id":"C00304220","t_id":"C00553859","keep":[1996,1998,2000,2002,2004,2006],"same_f":true},{"dup":"be498ebc-ada9-4c86-a814-12c3eee3891e","f_id":"C00728766","t_id":"C00826362","keep":[2020],"same_f":true},{"dup":"fcec7769-86fc-4436-9cf4-4be958e1628d","f_id":"C00775965","t_id":"C00326363","keep":[],"same_f":false},{"dup":"77e22680-1e07-4d79-91e4-8d593006c5bb","f_id":"C00405175","t_id":"C00776393","keep":[],"same_f":false},{"dup":"43a1559c-7793-4948-b085-997e46ab4427","f_id":"C00130161","t_id":"C00486498","keep":[1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006],"same_f":true},{"dup":"4b233153-3e2a-498f-ac23-94736403cf7f","f_id":"C00435206","t_id":"C00207969","keep":[2008],"same_f":true},{"dup":"52dda0d5-972f-4c00-b0c5-a0eb4020c15d","f_id":"C00087478","t_id":"C00866483","keep":[1978,1980,1982,1984,1986,1988,1990,1992,1994,1996,1998,2000,2002,2004,2006,2008,2010,2012,2014,2016,2018,2020,2022],"same_f":true},{"dup":"79265977-a904-477c-a791-34b0c4b39599","f_id":"C00265124","t_id":"C00350744","keep":[1992,1994,1996,1998,2000],"same_f":true},{"dup":"81c9e06f-8241-46d6-9cc4-48a6856ab597","f_id":"C00367789","t_id":"C00339499","keep":[2002,2004,2006,2008],"same_f":true},{"dup":"82485eef-0bf2-455e-9d6b-3a83a09206d7","f_id":"C00379263","t_id":"C00035451","keep":[],"same_f":false},{"dup":"8bacdaec-0114-4214-bb32-8d0ad69f6e35","f_id":"C00327056","t_id":"C00578880","keep":[],"same_f":false},{"dup":"ad4b9d9a-d4cf-4b90-bbc5-d7abcd0aabcd","f_id":"C00107029","t_id":"C00244863","keep":[1980,1982,1984,1986,1988],"same_f":true},{"dup":"f90cee7d-6e9b-48d2-9749-6a1de30829b8","f_id":"C00572651","t_id":"C00831214","keep":[2016,2018],"same_f":true},{"dup":"132eec82-a0f2-4c3a-a870-55c3fd23b2c6","f_id":"C00718387","t_id":"C00502575","keep":[2020,2022],"same_f":true},{"dup":"6c885981-995c-4422-ab0f-99db5c5dfb51","f_id":"C00796342","t_id":"C00697649","keep":[2022],"same_f":true},{"dup":"77f4fa07-c58d-487d-b937-b1e9af6b6aed","f_id":"C00472092","t_id":"C00558825","keep":[2010,2012],"same_f":true},{"dup":"a2d33e61-fdd4-4eeb-9e07-d3bf9002792c","f_id":"C00119263","t_id":"C00851972","keep":[1980,1982],"same_f":true},{"dup":"a65a2d5e-4470-47fb-bb29-97178b8b2527","f_id":"C00232090","t_id":"C00839704","keep":[1988,1990,1992,1994,1996],"same_f":true},{"dup":"b8a4a317-a6a7-4681-9d52-5d422a48c369","f_id":"C00652081","t_id":"C00504704","keep":[],"same_f":false},{"dup":"d5179865-7429-463f-9819-016f08b82eb5","f_id":"C00568485","t_id":"C00609255","keep":[2014],"same_f":true},{"dup":"3b6c50e8-fcba-48df-ad30-c7f9b94235a5","f_id":"C00538769","t_id":"C00627489","keep":[],"same_f":false},{"dup":"922961cc-92d1-49ae-83ae-7330af6067e8","f_id":"C00095406","t_id":"C00121368","keep":[],"same_f":false},{"dup":"f288be0c-6c9d-4a21-a110-9902e7594fa1","f_id":"C00229203","t_id":"C00348938","keep":[],"same_f":false},{"dup":"22392fed-b6e0-4ea0-aeb3-97dc78d8db20","f_id":"C00664821","t_id":"C00575167","keep":[],"same_f":false},{"dup":"98a0b423-6a37-41db-a243-60e366874d19","f_id":"C00779041","t_id":"C00865790","keep":[],"same_f":false},{"dup":"b319781f-0f72-42ce-b737-944c9402a79c","f_id":"C00416461","t_id":"C00633610","keep":[],"same_f":false},{"dup":"a78d9bbd-b313-4712-890e-37bad9f42570","f_id":"C00370171","t_id":"C00425975","keep":[],"same_f":false},{"dup":"1952f787-965a-4707-b169-417f3dc08ade","f_id":"C00121301","t_id":"C00488882","keep":[],"same_f":false},{"dup":"27f447b0-2753-4848-a000-f206d0c04dae","f_id":"C00003293","t_id":"C00527663","keep":[],"same_f":false},{"dup":"54e13a35-7506-44d6-9381-733c3b851ee6","f_id":"C00337675","t_id":"C00607838","keep":[1998,2000,2002,2004],"same_f":true}]$plan$::jsonb) as x(dup uuid, f_id text, t_id text, keep int[], same_f boolean)
on conflict (tag, dup) do nothing;

create or replace function public.qpq_apply_fec_id_plan(p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
declare
  p record;
  tgt uuid;
  res jsonb;
  dupname text;
  n_keep int;
  act text;
  why text;
  n_done int := 0;
begin
  if exists (select 1 from qpq_fec_id_corrections where tag = p_tag) then
    raise exception 'qpq_apply_fec_id_plan: tag % has already been applied', p_tag;
  end if;
  for p in
    select dup, f_id, t_id, keep, same_f from qpq_fec_id_plan where tag = p_tag order by dup
  loop
    n_done := n_done + 1;
    select name into dupname from entities where id = p.dup and external_ids->>'fec_committee_id' = p.f_id;
    if dupname is null then
      insert into qpq_fec_id_corrections (tag, duplicate_id, earlier_fec_id, current_fec_id, action)
      values (p_tag, p.dup, p.f_id, p.t_id, 'skipped: no record under the earlier id');
      continue;
    end if;
    why := 'FEC check 2026-11-24: the record carried ' || p.f_id
        || case when p.same_f then ', an earlier committee of the same name' else ', another committee''s id' end
        || '; its rows are on the schedules of ' || p.t_id || ' (migration ' || p_tag || ')';
    select id into tgt from entities
     where external_ids->>'fec_committee_id' = p.t_id and id <> p.dup
     order by (type = 'pac') desc, id limit 1;

    if tgt is null then
      select count(*) into n_keep from donations d
       where p.dup in (d.donor_id, d.recipient_id) and d.cycle = any(coalesce(p.keep, '{}'::int[]));
      if n_keep = 0 then
        update entities set
          external_ids = external_ids
            || jsonb_build_object('fec_committee_id', p.t_id)
            || case when external_ids->>'internal_key' like '%:' || p.f_id
                    then jsonb_build_object('internal_key', replace(external_ids->>'internal_key', p.f_id, p.t_id))
                    else '{}'::jsonb end
            || case when p.same_f and external_ids->>'internal_key' like '%:' || p.f_id
                    then jsonb_build_object('internal_key_aliases',
                           coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || to_jsonb(external_ids->>'internal_key'))
                    else '{}'::jsonb end,
          metadata = (metadata - 'fec_verified' - 'fec_divergence_pct' - 'fec_cycle_totals' - 'fec_committee_type' - 'fec_committee_designation')
            || jsonb_build_object('fec_id_previous', p.f_id, 'fec_id_corrected_on', current_date, 'fec_id_note', why)
        where id = p.dup;
        act := 're-identified: no record existed under the current id';
      else
        act := 'left: no record under the current id, and rows in the earlier id''s cycles';
      end if;
      insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, action, detail)
      values (p_tag, p.dup, dupname, p.f_id, p.t_id, act, jsonb_build_object('rows_in_earlier_cycles', n_keep));
      continue;
    end if;

    res := qpq_move_committee_rows(p.dup, tgt, p.keep, why, p_tag);
    if not p.same_f then
      update entities set external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
        coalesce((select jsonb_agg(x) from jsonb_array_elements_text(coalesce(external_ids->'internal_key_aliases', '[]'::jsonb)) x
                  where x not like '%:' || p.f_id), '[]'::jsonb))
      where id = tgt;
    end if;
    insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
    values (p_tag, p.dup, dupname, p.f_id, p.t_id, tgt,
            case when (res->>'merged')::boolean then 'merged into the record with the current id' else 'rows moved to the record with the current id' end, res);
  end loop;

  -- A plain name where the loader had added the id to tell two records apart.
  update entities e set
    name = regexp_replace(e.name, '\s*\(C[0-9]{8}\)$', ''),
    metadata = e.metadata || jsonb_build_object('name_previous', e.name, 'name_corrected_on', current_date)
  where e.id in (select target_id from qpq_fec_id_corrections where tag = p_tag and target_id is not null
                 union select duplicate_id from qpq_fec_id_corrections where tag = p_tag and action like 're-identified%')
    and e.name ~ '\s\(C[0-9]{8}\)$'
    and not exists (select 1 from entities x
                     where lower(x.name) = lower(regexp_replace(e.name, '\s*\(C[0-9]{8}\)$', '')) and x.type = e.type and x.id <> e.id)
    and not exists (select 1 from entities y
                     where y.id <> e.id and y.type = e.type and y.name ~ '\s\(C[0-9]{8}\)$'
                       and lower(regexp_replace(y.name, '\s*\(C[0-9]{8}\)$', '')) = lower(regexp_replace(e.name, '\s*\(C[0-9]{8}\)$', '')));

  -- Industry tags do not carry over to candidate, party, leadership or joint
  -- fundraising committees (migrations 342 and 344).
  update entities e set
    sectors = coalesce((select array_agg(t order by ord) from unnest(e.sectors) with ordinality as u(t, ord)
                        where t <> all(array['pharmaceuticals', 'tech_ai', 'energy_fossil_fuels', 'utilities', 'finance_banking', 'insurance', 'defense', 'corn', 'sugar'])), '{}'::text[]),
    metadata = e.metadata || jsonb_build_object('sectors_previous', to_jsonb(e.sectors), 'sectors_removed_in', p_tag)
  where e.id in (select target_id from qpq_fec_id_corrections where tag = p_tag and target_id is not null)
    and e.sectors && array['pharmaceuticals', 'tech_ai', 'energy_fossil_fuels', 'utilities', 'finance_banking', 'insurance', 'defense', 'corn', 'sugar']
    and (coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P', 'X', 'Y', 'Z')
         or coalesce(e.metadata->>'fec_committee_designation', '') in ('P', 'A', 'D', 'J')
         or e.metadata->>'fec_candidate_id' is not null);

  return jsonb_build_object('tag', p_tag, 'records', n_done);
end;
$fn$;

revoke all on function public.qpq_apply_fec_id_plan(text) from public, anon, authenticated;

select public.qpq_apply_fec_id_plan('350');

-- Migration 345 dropped two earlier ids as lookup keys although they are
-- earlier committees of the same name; filers still write them.
update entities set external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
  coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["fec_committee:C00446799"]'::jsonb)
where id = 'ae5a72da-5cdd-4a6b-a37f-83b8766e1560' and not coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) ? 'fec_committee:C00446799';
update entities set external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
  coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["fec_committee:C00580399"]'::jsonb)
where id = '9aeffc1d-09e8-433b-944d-e846367e0acb' and not coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) ? 'fec_committee:C00580399';
