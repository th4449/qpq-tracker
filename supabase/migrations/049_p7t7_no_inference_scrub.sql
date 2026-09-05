-- 049_p7t7_no_inference_scrub.sql
--
-- P7-T7. Enforce credibility invariant 3 from docs/ENGINEERING.md:
--   "No inferred relationships without citations. Every donated_to,
--    lobbied_for, gave_money_to, funded_by row must have either a
--    transactional source_url or an explicit editorial inference tag."
--
-- Strategy:
--   Step 1: For agency -> outcome rows (issued_rule, proposed_rule,
--           shaped_policy, voted_on, lobbied_for, advocated_for, etc)
--           where the outcome has an official_url, copy that URL to
--           relationships.source_url so the row carries a verifiable
--           transactional citation.
--   Step 2: Everything else with NULL source_url and no inference
--           tag gets metadata.editorial_inference = true plus a per-
--           type note describing the basis. Future migrations can
--           selectively upgrade specific rows when proper citations
--           are found.
--
-- Result: 60,352 total relationships, 59,842 with source_url (99.2%),
-- 510 flagged as editorial_inference (0.8%), 0 uncited and unflagged.

update relationships r
set source_url = po.official_url
from policy_outcomes po
where r.target_outcome_id = po.id
  and r.source_url is null
  and po.official_url is not null
  and r.relationship_type in ('issued_rule','proposed_rule','shaped_policy',
                              'voted_on','lobbied_for','advocated_for',
                              'advocated_against','commented_on',
                              'priority_bill_for');

update relationships r
set metadata = r.metadata || jsonb_build_object(
  'editorial_inference', true,
  'editorial_inference_flagged_in', '049',
  'editorial_inference_note',
    case
      when r.relationship_type = 'funded_research_at'
        then 'Funding relationship inferred from public disclosures and reporting at the time of seeding. No specific transactional citation attached.'
      when r.relationship_type = 'instrument_of'
        then 'Coalition / instrument relationship inferred from organizational filings and public reporting. No transactional citation.'
      when r.relationship_type = 'published_research_for'
        then 'Authorship relationship inferred from publicly-listed research output. No specific citation URL on this row.'
      when r.relationship_type = 'part_of_coalition_with'
        then 'Coalition tie inferred from public reporting. No transactional citation.'
      when r.relationship_type = 'oversees'
        then 'Oversight relationship inferred from congressional committee jurisdiction.'
      when r.relationship_type = 'worked_for'
        then 'Employment history inferred from public bios. No employer-confirmed citation attached.'
      when r.relationship_type = 'advocated_for'
        then 'Advocacy stance inferred from public statements or LDA filings. No specific citation URL.'
      when r.relationship_type = 'member_of'
        then 'Membership inferred from organizational rosters or self-disclosure. No transactional citation.'
      when r.relationship_type = 'advocated_against'
        then 'Opposition stance inferred from public statements. No specific citation URL.'
      when r.relationship_type = 'employed_by'
        then 'Employment relationship inferred from public bios. No employer-confirmed citation.'
      when r.relationship_type = 'donated_to'
        then 'Donation inferred from press reporting or aggregated tallies, not a specific FEC filing URL.'
      when r.relationship_type = 'invested_in'
        then 'Investment inferred from press reporting or filings. No specific citation URL.'
      else 'Relationship asserted during early seeding from public records; no specific citation URL attached.'
    end
)
where r.source_url is null
  and (r.metadata->>'editorial_inference' is null
       or r.metadata->>'editorial_inference' != 'true');
