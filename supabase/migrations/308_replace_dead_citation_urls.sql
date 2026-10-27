-- 308: three relationship citations 404'd and have no Wayback copy.
-- Each is repointed to a live source for the same fact; the old URL is
-- kept in metadata.replaced_source_url.
--
--  * Ohio governor release: the portal dropped the /wps/portal/gov/governor
--    prefix. Same release, new path.
--  * Protect Progress v. Al Green: the Sludge article is gone; The Hill
--    reported the $1.5M opposition buy.
--  * Meta and AICOA: the cited page was Meta's generic policy-news index.
--    Meta's own Q4 2022 LD-2 lists S. 2992 as a lobbied issue. The filing
--    shows Meta lobbied on the bill; the "opposed" stance stays tagged
--    sector_inference.

update relationships r
set source_url = v.new_url,
    metadata = coalesce(r.metadata, '{}'::jsonb)
      || jsonb_build_object('replaced_source_url', r.source_url,
                            'source_replaced_on', '2026-10-27',
                            'source_replaced_in', '308_replace_dead_citation_urls')
from (values
  ('a6bdd0ab-1d31-4453-a932-5dc52a31f0c1'::uuid,
   'https://governor.ohio.gov/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption'),
  ('9d798dd2-615d-47eb-b017-302e21f4ce11'::uuid,
   'https://thehill.com/homenews/campaign/5736181-crypto-pac-targets-al-green/'),
  ('51c25c4a-6653-4cf6-a901-574b02b627a6'::uuid,
   'https://lda.gov/filings/public/filing/c393044f-5425-486a-9ef7-75844656ec3f/print/')
) as v(id, new_url)
where r.id = v.id and r.source_url is distinct from v.new_url;

update sources
set url = 'https://governor.ohio.gov/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption'
where url = 'https://governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption';

update policy_outcomes
set official_url = 'https://governor.ohio.gov/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption'
where official_url = 'https://governor.ohio.gov/wps/portal/gov/governor/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption';

-- LDA filing pages only resolve at .../filing/<uuid>/print/; the bare
-- .../filing/<uuid>/ form 404s on lda.gov and lda.senate.gov alike.
update relationships
set source_url = 'https://lda.gov/filings/public/filing/'
  || substring(source_url from '([0-9a-f-]{36})') || '/print/'
where source_url ~ '^https://lda(\.senate)?\.gov/filings/public/filing/[0-9a-f-]{36}/?$';
