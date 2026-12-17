-- 205_va_scc_biennial_review_and_cerc_orders.sql
--
-- Ticket DC-6, Virginia (docs/reports/WORK-PLAN.md, "Study — Data center
-- money and policy"). The two State Corporation Commission orders of
-- November 25, 2025 that the study's Virginia chapter hangs on: the
-- final order in Dominion's 2025 biennial review, which created the GS-5
-- large-load rate class, and the final order granting the certificate
-- for the Chesterfield Energy Reliability Center gas plant. Each is an
-- upsert keyed on metadata.bill_slug. Idempotent.
--
-- Verified 2026-10-14 against scc.virginia.gov (news release, docket
-- search API, order PDFs):
--
--   PUR-2025-00058 (matter 146025)  Final Order, Nov 25, 2025 (DocID 385494)
--     Base rates 2026-2027: $565.7M increase for 2026 and $209.9M for
--     2027 against $822M / $345M requested; ROE 9.8% (from 9.7%, 10.4%
--     requested); typical residential bill +$11.24/month in 2026 and
--     +$2.36 in 2027. New GS-5 rate class for customers demanding 25 MW
--     or more, effective Jan 1, 2027, with minimum billing of 85% of
--     contracted distribution and transmission demand and 60% of
--     generation demand. Respondents include the Office of the Attorney
--     General's Division of Consumer Counsel (post-hearing brief; ROE
--     recommendation 9.25%/9.50% in an 8.75-9.75% range), Amazon Data
--     Services, Google LLC, CloudHQ LLC, Data Center Coalition (8.90%
--     ROE recommendation), Microsoft, Iron Mountain Data Centers, STACK
--     Infrastructure and Clean Virginia (6.01%). Docket status "Under
--     Appeal" (Retail Energy Advancement League notice of appeal,
--     Dec 22, 2025).
--
--   PUR-2025-00037 (matter 145916)  Final Order, Nov 25, 2025 (DocID 385493)
--     Certificate of public convenience and necessity for the CERC, an
--     approximately 944 MW nominal flexible-fuel plant (four GE Vernova
--     7F gas turbines at the Chesterfield Power Station), projected cost
--     $1.47 billion excluding financing, with Rider CERC ($35.7M rate
--     year 2026, +$0.60/month residential). Suspended by the Order
--     Granting Reconsideration of Dec 16, 2025; clarified and reinstated
--     by the Order on Reconsideration of Feb 12, 2026 (docket disposition
--     "Approved", 02/12/2026); appealed to the Supreme Court of Virginia
--     (notice of appeal by Appalachian Voices, Mothers Out Front and the
--     NAACP Chesterfield County Branch, Feb 17, 2026). The Attorney
--     General's Division of Consumer Counsel filed testimony, took part
--     in the hearing and briefed.
--
-- Edges: issued_rule from the SCC on both orders; benefited for Dominion
-- (the applicant) on both; commented_on for the Attorney General (the
-- statutory consumer counsel, whose office is a respondent in both
-- dockets) and for the data center respondents in the rate case that
-- already exist as entities. "Clean Virginia" the respondent is the
-- advocacy organization, not the Clean Virginia Fund committee row, so it
-- gets no edge. Every edge cites the docket participants list or the
-- order itself; none is an inference.

begin;

insert into sources (title, url, publication, date, type) values
  ('In Biennial Review Ruling, SCC Creates New Class for Large-Scale Energy Users (Case PUR-2025-00058)', 'https://www.scc.virginia.gov/about-the-scc/newsreleases/release/scc-issues-order-on-dev-biennial-review-2025/scc-rules-in-dev-biennial-review-case.html', 'Virginia State Corporation Commission', '2025-11-25', 'press_release'),
  ('Final Order, Case No. PUR-2025-00058, Virginia Electric and Power Company 2025 biennial review (Nov. 25, 2025)', 'https://www.scc.virginia.gov/docketsearch/DOCS/89g601!.PDF', 'Virginia State Corporation Commission', '2025-11-25', 'government_record'),
  ('Final Order, Case No. PUR-2025-00037, Chesterfield Energy Reliability Center CPCN and Rider CERC (Nov. 25, 2025)', 'https://www.scc.virginia.gov/docketsearch/DOCS/89g501!.PDF', 'Virginia State Corporation Commission', '2025-11-25', 'government_record'),
  ('Order Granting Reconsideration, Case No. PUR-2025-00037 (Dec. 16, 2025)', 'https://www.scc.virginia.gov/docketsearch/DOCS/89_c01!.PDF', 'Virginia State Corporation Commission', '2025-12-16', 'government_record'),
  ('Order on Reconsideration, Case No. PUR-2025-00037 (Feb. 12, 2026)', 'https://www.scc.virginia.gov/docketsearch/DOCS/8%40kb01!.PDF', 'Virginia State Corporation Commission', '2026-02-12', 'government_record')
on conflict (url) do nothing;

create temp table scc_rows (
  bill_slug text primary key, title text, description text, type text, date date, status text, official_url text, sectors text[], metadata jsonb
) on commit drop;

insert into scc_rows values
  ('va-scc-pur-2025-00058-final-order',
   'SCC final order in Dominion''s 2025 biennial review: $565.7M rate increase and the GS-5 large-load (data center) rate class (Case PUR-2025-00058)',
   'On November 25, 2025 the Virginia State Corporation Commission set Dominion Energy Virginia''s base rates for 2026-2027, approving increases of $565.7 million for 2026 and $209.9 million for 2027 against the $822 million and $345 million Dominion requested, and raising the authorized return on equity from 9.7% to 9.8% (10.4% requested); a typical residential bill rises $11.24 a month in 2026 and $2.36 in 2027. The same order created the GS-5 rate class for customers demanding 25 MW or more, effective January 1, 2027, with minimum billing of 85% of contracted distribution and transmission demand and 60% of generation demand, to keep the cost of the data center build-out off other customers. Respondents included the Attorney General''s Division of Consumer Counsel, Amazon Data Services, Google, CloudHQ, the Data Center Coalition, Microsoft, Iron Mountain Data Centers, STACK Infrastructure, Clean Virginia and others. The order is under appeal (Retail Energy Advancement League, notice of appeal December 22, 2025).',
   'regulation', '2025-11-25', 'challenged',
   'https://www.scc.virginia.gov/docketsearch#/caseDetails/146025',
   array['tech_ai','utilities'],
   jsonb_build_object('level','state','state','VA','agency','Virginia State Corporation Commission',
     'docket','PUR-2025-00058','matter_no',146025,'order_doc_id',385494,
     'order_url','https://www.scc.virginia.gov/docketsearch/DOCS/89g601!.PDF',
     'news_release','https://www.scc.virginia.gov/about-the-scc/newsreleases/release/scc-issues-order-on-dev-biennial-review-2025/scc-rules-in-dev-biennial-review-case.html',
     'participants_url','https://www.scc.virginia.gov/docketsearch#caseParticipants/146025',
     'figures', jsonb_build_object('increase_2026_usd',565700000,'increase_2027_usd',209900000,'requested_2026_usd',822000000,'requested_2027_usd',345000000,'roe_pct',9.8,'roe_prior_pct',9.7,'roe_requested_pct',10.4,'residential_monthly_2026_usd',11.24,'residential_monthly_2027_usd',2.36),
     'gs5_class', jsonb_build_object('threshold_mw',25,'effective','2027-01-01','min_distribution_transmission_demand_pct',85,'min_generation_demand_pct',60),
     'consumer_counsel', jsonb_build_object('participant','Office of the Attorney General, Division of Consumer Counsel','role','Respondent','roe_recommendation','9.25%/9.50% (range 8.75%-9.75%)','source','Final Order (DocID 385494), post-hearing brief list and ROE table'),
     'appeal', jsonb_build_object('status','Under Appeal','notice_of_appeal','2025-12-22','appellant','Retail Energy Advancement League'),
     'data_center_study', true, 'study_role','va_scc_biennial_review')),
  ('va-scc-pur-2025-00037-cerc-final-order',
   'SCC final order granting the certificate for Dominion''s 944 MW Chesterfield Energy Reliability Center gas plant (Case PUR-2025-00037)',
   'On November 25, 2025 the Virginia State Corporation Commission granted Dominion Energy Virginia a certificate of public convenience and necessity to build and operate the Chesterfield Energy Reliability Center, an approximately 944 MW nominal flexible-fuel plant of four GE Vernova 7F gas turbines on the site of the retired coal unit at the Chesterfield Power Station, at a projected cost of $1.47 billion excluding financing, with cost recovery through Rider CERC ($35.7 million for rate year 2026, about $0.60 a month for a typical residential customer). Dominion justified the plant as the only dispatchable resource able to meet projected demand growth by 2030 under the Clean Economy Act''s reliability exception. The order was suspended on December 16, 2025 to consider a petition for reconsideration by Appalachian Voices, the NAACP and Mothers Out Front, then clarified and reinstated by the Order on Reconsideration of February 12, 2026; those respondents noticed an appeal to the Supreme Court of Virginia on February 17, 2026. The Attorney General''s Division of Consumer Counsel filed testimony and briefed.',
   'regulation', '2025-11-25', 'challenged',
   'https://www.scc.virginia.gov/docketsearch#/caseDetails/145916',
   array['tech_ai','utilities','energy'],
   jsonb_build_object('level','state','state','VA','agency','Virginia State Corporation Commission',
     'docket','PUR-2025-00037','matter_no',145916,'order_doc_id',385493,
     'order_url','https://www.scc.virginia.gov/docketsearch/DOCS/89g501!.PDF',
     'reconsideration', jsonb_build_object('suspended','2025-12-16','suspension_order_url','https://www.scc.virginia.gov/docketsearch/DOCS/89_c01!.PDF','order_on_reconsideration','2026-02-12','order_on_reconsideration_url','https://www.scc.virginia.gov/docketsearch/DOCS/8%40kb01!.PDF','docket_disposition','Approved 02/12/2026'),
     'participants_url','https://www.scc.virginia.gov/docketsearch#caseParticipants/145916',
     'figures', jsonb_build_object('capacity_mw_nominal',944,'projected_cost_usd',1470000000,'rider_cerc_revenue_requirement_2026_usd',35739807,'residential_monthly_usd',0.60,'commercial_operation_target','2029-06-01'),
     'appeal', jsonb_build_object('status','Under Appeal','court','Supreme Court of Virginia','notice_of_appeal','2026-02-17','appellants','Appalachian Voices; Mothers Out Front; NAACP Chesterfield County Branch'),
     'data_center_study', true, 'study_role','va_scc_cerc_certificate'));

update policy_outcomes p
set title = f.title, description = f.description, type = f.type, date = f.date, status = f.status, official_url = f.official_url,
    sectors = (select array(select distinct unnest(coalesce(p.sectors, '{}') || f.sectors))),
    metadata = coalesce(p.metadata, '{}'::jsonb) || f.metadata
from scc_rows f where p.metadata->>'bill_slug' = f.bill_slug;

insert into policy_outcomes (title, description, type, date, status, official_url, sectors, metadata)
select f.title, f.description, f.type, f.date, f.status, f.official_url, f.sectors, f.metadata || jsonb_build_object('bill_slug', f.bill_slug)
from scc_rows f where not exists (select 1 from policy_outcomes p where p.metadata->>'bill_slug' = f.bill_slug);

-- Edges. Entities are looked up by internal_key, never by id.
create temp table scc_edges (
  internal_key text, bill_slug text, relationship_type text, description text, source_url text
) on commit drop;

insert into scc_edges values
  ('agency:virginia-scc', 'va-scc-pur-2025-00058-final-order', 'issued_rule',
   'Issued the Final Order of November 25, 2025 in Case PUR-2025-00058 (Dominion 2025 biennial review): $565.7M / $209.9M base-rate increases, ROE 9.8%, and the GS-5 rate class for loads of 25 MW or more.',
   'https://www.scc.virginia.gov/docketsearch/DOCS/89g601!.PDF'),
  ('agency:virginia-scc', 'va-scc-pur-2025-00037-cerc-final-order', 'issued_rule',
   'Issued the Final Order of November 25, 2025 in Case PUR-2025-00037 granting the certificate for the 944 MW Chesterfield Energy Reliability Center and approving Rider CERC; suspended December 16, 2025 and reinstated February 12, 2026.',
   'https://www.scc.virginia.gov/docketsearch/DOCS/89g501!.PDF'),
  ('org_dominion', 'va-scc-pur-2025-00058-final-order', 'benefited',
   'Applicant (Virginia Electric and Power Company d/b/a Dominion Energy Virginia). The order granted base-rate increases of $565.7M for 2026 and $209.9M for 2027 and a 9.8% return on equity, less than the $822M / $345M and 10.4% requested.',
   'https://www.scc.virginia.gov/docketsearch/DOCS/89g601!.PDF'),
  ('org_dominion', 'va-scc-pur-2025-00037-cerc-final-order', 'benefited',
   'Applicant. The order granted Dominion the certificate to build the $1.47 billion, 944 MW Chesterfield Energy Reliability Center and approved Rider CERC for cost recovery.',
   'https://www.scc.virginia.gov/docketsearch/DOCS/89g501!.PDF'),
  ('vpap_candidate:35057', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'As Attorney General, the statutory consumer counsel: the Office of the Attorney General''s Division of Consumer Counsel is a respondent in Case PUR-2025-00058, filed a post-hearing brief and recommended a 9.25%/9.50% return on equity (range 8.75%-9.75%); the Commission set 9.8%.',
   'https://www.scc.virginia.gov/docketsearch/DOCS/89g601!.PDF'),
  ('vpap_candidate:35057', 'va-scc-pur-2025-00037-cerc-final-order', 'commented_on',
   'As Attorney General, the statutory consumer counsel: the Office of the Attorney General''s Division of Consumer Counsel is a respondent in Case PUR-2025-00037 and filed testimony, participated in the September 23, 2025 hearing and filed a post-hearing brief.',
   'https://www.scc.virginia.gov/docketsearch/DOCS/89g501!.PDF'),
  ('company_ticker_AMZN', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'Respondent in Case PUR-2025-00058 as Amazon Data Services, Inc. (filed a post-hearing brief).',
   'https://www.scc.virginia.gov/docketsearch#caseParticipants/146025'),
  ('org_google', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'Respondent in Case PUR-2025-00058 as Google, LLC (filed a post-hearing brief).',
   'https://www.scc.virginia.gov/docketsearch#caseParticipants/146025'),
  ('vpap_donor:323392', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'Respondent in Case PUR-2025-00058 as CloudHQ LLC (filed a post-hearing brief).',
   'https://www.scc.virginia.gov/docketsearch#caseParticipants/146025'),
  ('lda_client:DATA_CENTER_COALITION', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'Respondent in Case PUR-2025-00058; filed a post-hearing brief and recommended an 8.90% return on equity (range 7.50%-8.90%).',
   'https://www.scc.virginia.gov/docketsearch/DOCS/89g601!.PDF'),
  ('company_ticker_MSFT', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'Respondent in Case PUR-2025-00058 as Microsoft Corporation (filed a post-hearing brief).',
   'https://www.scc.virginia.gov/docketsearch#caseParticipants/146025'),
  ('lda_client:IRON_MOUNTAIN_INCORPORATED', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'Respondent in Case PUR-2025-00058 as Iron Mountain Data Centers, LLC (filed a post-hearing brief).',
   'https://www.scc.virginia.gov/docketsearch#caseParticipants/146025'),
  ('vpap_donor:514125', 'va-scc-pur-2025-00058-final-order', 'commented_on',
   'Respondent in Case PUR-2025-00058 as STACK Infrastructure, Inc.',
   'https://www.scc.virginia.gov/docketsearch#caseParticipants/146025');

insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, date, source_url, evidence_type, metadata)
select e.id, o.id, x.relationship_type, x.description, '2025-11-25', x.source_url, 'government_record',
       jsonb_build_object('source', 'scc_docket', 'docket', o.metadata->>'docket', 'data_center_study', true)
from scc_edges x
join entities e on e.external_ids->>'internal_key' = x.internal_key
join policy_outcomes o on o.metadata->>'bill_slug' = x.bill_slug
where not exists (
  select 1 from relationships r
  where r.source_entity_id = e.id and r.target_outcome_id = o.id and r.relationship_type = x.relationship_type);

do $$
declare n integer;
begin
  select count(*) into n from relationships r
  join policy_outcomes o on o.id = r.target_outcome_id
  where o.metadata->>'bill_slug' in ('va-scc-pur-2025-00058-final-order', 'va-scc-pur-2025-00037-cerc-final-order');
  if n < 12 then
    raise exception 'expected at least 12 SCC edges (SCC, Dominion, Attorney General x2 each plus respondents), found %', n;
  end if;
end $$;

commit;
