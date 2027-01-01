-- Migration 371: the SEC v. Coinbase dismissal text follows the stipulation
-- filed with the court. 2026-12-04.
--
-- Migration 370 rewrote this outcome from the SEC's press release, which does
-- not say whether the dismissal is with prejudice. The joint stipulation
-- itself (S.D.N.Y. 23 Civ. 4738, document 176, filed February 27, 2025) does:
-- the parties "stipulate that this Litigation be dismissed with prejudice as
-- to the conduct alleged in the Complaint through the date of the filing of
-- this Stipulation, and without costs or fees to either party". The tracker's
-- earlier words "with prejudice" were right; the text below restores them
-- with the limit the stipulation states.

do $rec$
declare
  u_stip  constant text := 'https://www.sec.gov/files/litigation/complaints/2025/stipulation-pr2025-47.pdf';
  u_secpr constant text := 'https://www.sec.gov/newsroom/press-releases/2025-47';
  o_dism  constant uuid := 'fce04555-36a2-4b60-b304-62a57bf95716';
  e_sec   constant uuid := 'ad5285e0-f04e-4337-9ed1-7a96c688dde1';
  e_cbg   uuid;
  mb      constant jsonb := jsonb_build_object('record_set', 'coinbase_occ_trump_media_tae_2026', 'added_by', '370',
                                               'rewritten_by', '371', 'read_on', '2026-12-04', 'evidence_status', 'primary_document',
                                               'sources', jsonb_build_array(u_stip, u_secpr));
begin
  select id into e_cbg from entities where lower(name) = lower('Coinbase Global, Inc.') and type = 'organization';

  update policy_outcomes
     set description = 'On February 27, 2025 the SEC and the defendants, Coinbase, Inc. and Coinbase Global, Inc., filed a joint stipulation in the SEC''s civil enforcement action, which the SEC had filed on June 6, 2023. They stipulated that the case "be dismissed with prejudice as to the conduct alleged in the Complaint through the date of the filing of this Stipulation, and without costs or fees to either party". The defendants withdrew their request for an interlocutory appeal and released claims for fees and claims against the Commission arising from the case. The SEC''s release says the decision rests on its judgment that dismissal will help its effort to reform its regulatory approach to the crypto industry, "not on any assessment of the merits of the claims alleged in the action".',
         metadata = metadata || jsonb_build_object('description_rewritten_by', '371', 'stipulation_url', u_stip,
                      'court_case', 'S.D.N.Y. 23 Civ. 4738 (KPF), document 176', 'read_on', '2026-12-04')
   where id = o_dism;

  update relationships
     set description = 'Named defendant in the SEC''s civil enforcement action. By joint stipulation filed February 27, 2025 the case was dismissed with prejudice as to the conduct alleged in the complaint.',
         source_url = u_stip,
         metadata = metadata || jsonb_build_object('rewritten_by', '371', 'sources', jsonb_build_array(u_stip, u_secpr))
   where id = 'f3ccfb07-a307-48dc-82c7-caaf8b85bdee';

  perform qpq_record_relationship('370:reg:sec_enabled_dismiss_coinbase', e_sec, null, o_dism, 'enabled',
    'The Commission and the defendants filed a joint stipulation on February 27, 2025 dismissing this enforcement action with prejudice as to the conduct alleged in the complaint. The stipulation says the Commission believes dismissal is appropriate "in the exercise of its discretion and as a policy matter".',
    date '2025-02-27', u_stip, 'government_record', mb);
  perform qpq_record_relationship('370:reg:cbg_benefited_dismiss_coinbase', e_cbg, null, o_dism, 'benefited',
    'Named with Coinbase, Inc. as a defendant in the SEC''s civil enforcement action. By joint stipulation filed February 27, 2025 the case was dismissed with prejudice as to the conduct alleged in the complaint.',
    date '2025-02-27', u_stip, 'government_record', mb);
end
$rec$;
