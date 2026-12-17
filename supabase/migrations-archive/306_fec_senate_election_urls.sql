-- 306: Senate race links on /elections pointed at
-- https://www.fec.gov/data/elections/senate/MI//2024/ (an empty district
-- segment), which the FEC site 404s. The ingest builder in
-- scripts/ingest/election-results.js now omits the segment for Senate
-- races; this repairs the rows already stored.

update election_results
set source_url = regexp_replace(source_url, '/senate/([A-Z]{2})//', '/senate/\1/')
where source_url like 'https://www.fec.gov/data/elections/senate/%//%';
