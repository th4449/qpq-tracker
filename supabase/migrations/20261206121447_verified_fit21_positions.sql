-- FIT21 positions based on dated, first-party passages about H.R. 4763.
-- Roll-call votes, spending, sponsorship and neutral lobbying disclosures
-- do not populate this source-verified list.
create temporary table fit21_passage_positions (
  actor uuid, stance text, stated date, passage text, metadata jsonb
) on commit drop;

insert into fit21_passage_positions values
  ('a2b3f5a7-fb4e-4224-9e1c-67e217c0c165', 'support', '2024-05-22', 'https://www.govinfo.gov/content/pkg/CREC-2024-05-22/pdf/CREC-2024-05-22-pt1-PgH3419.pdf#page=2', '{"verified_passage":{"quote":"voting for FIT21","context":"He urged passage as a way to establish clear federal rules and consumer protections.","sourceTitle":"Congressional Record","locator":"H3420","format":"House floor remarks","signerUrl":null,"signerLabel":null},"actor_label":"Patrick T. McHenry","verified_on":"2026-12-06"}'),
  ('271d5d0d-ec06-410e-b782-a0095d8a74e7', 'support', '2024-05-22', 'https://www.govinfo.gov/content/pkg/CREC-2024-05-22/pdf/CREC-2024-05-22-pt1-PgH3419.pdf#page=2', '{"verified_passage":{"quote":"support of H.R. 4763","context":"The bill sponsor argued for CFTC oversight of the digital commodity spot market and rules for intermediaries that hold customer assets.","sourceTitle":"Congressional Record","locator":"H3420","format":"House floor remarks","signerUrl":null,"signerLabel":null},"actor_label":"Glenn Thompson","verified_on":"2026-12-06"}'),
  ('f9b27b62-d724-408f-9f2d-f818cc5bafbc', 'support', '2024-05-22', 'https://www.govinfo.gov/content/pkg/CREC-2024-05-22/pdf/CREC-2024-05-22-pt1-PgH3419.pdf#page=7', '{"verified_passage":{"quote":"I rise today in support","context":"She called for comprehensive oversight of digital asset cash markets and protections for retail investors.","sourceTitle":"Congressional Record","locator":"H3425","format":"House floor remarks","signerUrl":null,"signerLabel":null},"actor_label":"Yadira Caraveo","verified_on":"2026-12-06"}'),
  ('1971cc7a-0e9e-4a33-814f-614b795c2071', 'oppose', '2024-05-22', 'https://www.govinfo.gov/content/pkg/CREC-2024-05-22/pdf/CREC-2024-05-22-pt1-PgH3419.pdf#page=2', '{"verified_passage":{"quote":"strong opposition to H.R. 4763","context":"She argued that shifting part of the crypto market away from SEC oversight would weaken investor protections.","sourceTitle":"Congressional Record","locator":"H3420","format":"House floor remarks","signerUrl":null,"signerLabel":null},"actor_label":"Maxine Waters","verified_on":"2026-12-06"}'),
  ('ce7b06e8-3860-4088-95d1-dffbd40a92d8', 'oppose', '2024-05-22', 'https://www.govinfo.gov/content/pkg/CREC-2024-05-22/pdf/CREC-2024-05-22-pt1-PgH3419.pdf#page=6', '{"verified_passage":{"quote":"opposition to this bill","context":"He objected to the shift in oversight, the proposed registration safe harbor, and gaps around anonymous wallets.","sourceTitle":"Congressional Record","locator":"H3424","format":"House floor remarks","signerUrl":null,"signerLabel":null},"actor_label":"Bill Foster","verified_on":"2026-12-06"}'),
  ('ec020057-07d8-4fd1-9299-d0eb6851ce89', 'oppose', '2024-05-22', 'https://www.govinfo.gov/content/pkg/CREC-2024-05-22/pdf/CREC-2024-05-22-pt1-PgH3419.pdf#page=3', '{"verified_passage":{"quote":"vote against it","context":"He urged a no vote because he believed the bill would weaken the SEC’s authority and investor protections.","sourceTitle":"Congressional Record","locator":"H3421","format":"House floor remarks","signerUrl":null,"signerLabel":null},"actor_label":"Stephen F. Lynch","verified_on":"2026-12-06"}'),
  ('70e92255-099b-4a50-bdcb-fe6ba580af87', 'support', '2024-05-16', 'https://www.majoritywhip.gov/uploadedfiles/fit21coalitionsupportletterfinal.pdf#page=2', '{"verified_passage":{"quote":"in favor of H.R. 4763","context":"The signatories urged the House to pass FIT21 and cited regulatory clarity and protections for customer funds.","sourceTitle":"Industry coalition letter","locator":"p. 2","format":"Joint letter to the House","signerUrl":"https://www.majoritywhip.gov/uploadedfiles/fit21coalitionsupportletterfinal.pdf#page=2","signerLabel":"Signatories, p. 2"},"actor_label":"Coinbase, Inc.","verified_on":"2026-12-06"}'),
  ('f29b444f-ad40-4108-8516-27402dadf34f', 'support', '2024-05-16', 'https://www.majoritywhip.gov/uploadedfiles/fit21coalitionsupportletterfinal.pdf#page=2', '{"verified_passage":{"quote":"in favor of H.R. 4763","context":"The signatories urged the House to pass FIT21 and cited regulatory clarity and protections for customer funds.","sourceTitle":"Industry coalition letter","locator":"p. 2","format":"Joint letter to the House","signerUrl":"https://www.majoritywhip.gov/uploadedfiles/fit21coalitionsupportletterfinal.pdf#page=2","signerLabel":"Signatories, p. 2"},"actor_label":"Crypto Council for Innovation","verified_on":"2026-12-06"}'),
  ('4f15c8a9-aff4-4695-85a6-44a63d013842', 'support', '2024-05-16', 'https://www.majoritywhip.gov/uploadedfiles/fit21coalitionsupportletterfinal.pdf#page=2', '{"verified_passage":{"quote":"in favor of H.R. 4763","context":"The signatories urged the House to pass FIT21 and cited regulatory clarity and protections for customer funds.","sourceTitle":"Industry coalition letter","locator":"p. 2","format":"Joint letter to the House","signerUrl":"https://www.majoritywhip.gov/uploadedfiles/fit21coalitionsupportletterfinal.pdf#page=2","signerLabel":"Signatories, p. 2"},"actor_label":"The Digital Chamber","verified_on":"2026-12-06"}'),
  ('2d245a71-0d3e-4821-8ff9-8cd4816fb1f3', 'oppose', '2024-05-20', 'https://www.ourfinancialsecurity.org/wp-content/uploads/2024/05/2HR-4763-Crypto-Markets-Bill-Opposition-Sign-On-Letter.UPDATED.docx-1.pdf#page=1', '{"verified_passage":{"quote":"vote against this bill","context":"The signatories urged the House to vote no and raised concerns about investor protection and gaps in oversight.","sourceTitle":"Consumer and public-interest coalition letter","locator":"p. 1","format":"Joint letter to the House","signerUrl":"https://www.ourfinancialsecurity.org/wp-content/uploads/2024/05/2HR-4763-Crypto-Markets-Bill-Opposition-Sign-On-Letter.UPDATED.docx-1.pdf#page=5","signerLabel":"Signatories, p. 5"},"actor_label":"Americans for Financial Reform","verified_on":"2026-12-06"}'),
  ('54029017-e19a-49e0-915e-994674833bc8', 'oppose', '2024-05-20', 'https://www.ourfinancialsecurity.org/wp-content/uploads/2024/05/2HR-4763-Crypto-Markets-Bill-Opposition-Sign-On-Letter.UPDATED.docx-1.pdf#page=1', '{"verified_passage":{"quote":"vote against this bill","context":"The signatories urged the House to vote no and raised concerns about investor protection and gaps in oversight.","sourceTitle":"Consumer and public-interest coalition letter","locator":"p. 1","format":"Joint letter to the House","signerUrl":"https://www.ourfinancialsecurity.org/wp-content/uploads/2024/05/2HR-4763-Crypto-Markets-Bill-Opposition-Sign-On-Letter.UPDATED.docx-1.pdf#page=5","signerLabel":"Signatories, p. 5"},"actor_label":"Consumer Federation of America","verified_on":"2026-12-06"}'),
  ('9001193a-c340-43b6-8195-e6faf7ec671c', 'oppose', '2024-05-20', 'https://www.ourfinancialsecurity.org/wp-content/uploads/2024/05/2HR-4763-Crypto-Markets-Bill-Opposition-Sign-On-Letter.UPDATED.docx-1.pdf#page=1', '{"verified_passage":{"quote":"vote against this bill","context":"The signatories urged the House to vote no and raised concerns about investor protection and gaps in oversight.","sourceTitle":"Consumer and public-interest coalition letter","locator":"p. 1","format":"Joint letter to the House","signerUrl":"https://www.ourfinancialsecurity.org/wp-content/uploads/2024/05/2HR-4763-Crypto-Markets-Bill-Opposition-Sign-On-Letter.UPDATED.docx-1.pdf#page=6","signerLabel":"Signatories, p. 6"},"actor_label":"Public Citizen","verified_on":"2026-12-06"}');

do $$
declare
  bill constant uuid := '209284b2-41b2-473b-a8c8-30be59248797';
  event_id uuid;
begin
  -- Older seed-free deployments can replay this migration.
  if not exists(select from public.policy_outcomes where id=bill) then return; end if;
  if exists(select from fit21_passage_positions p left join public.entities e on e.id=p.actor where e.id is null) then
    raise exception 'Verified FIT21 speaker or signatory is missing in the entity catalog';
  end if;

  insert into public.policy_events(slug,event_type,regulator,title,event_date,docket_or_bill_id,official_url,
    plain_language_summary,taxonomy_slugs,outcome_id)
  values('fit21-house-passage-2024-05-22','vote','congress','FIT21 House passage',date '2024-05-22','H.R. 4763',
    'https://clerk.house.gov/Votes/2024226',
    'The House passed H.R. 4763, the Financial Innovation and Technology for the 21st Century Act, by 279 to 136. The bill addressed federal oversight of digital assets.',
    array['crypto'],bill)
  on conflict(slug) do nothing;

  select id into strict event_id from public.policy_events where slug='fit21-house-passage-2024-05-22' and outcome_id=bill;

  insert into public.policy_positions(policy_event_id,entity_id,position,evidence_type,evidence_url,evidence_date,taxonomy_slug,metadata)
  select event_id,actor,stance,'public_statement',passage,stated,'crypto',metadata
    from fit21_passage_positions
  on conflict(policy_event_id,entity_id,evidence_url) do update
  set position=excluded.position,evidence_type=excluded.evidence_type,evidence_date=excluded.evidence_date,
    taxonomy_slug=excluded.taxonomy_slug,metadata=policy_positions.metadata||excluded.metadata;
end $$;
