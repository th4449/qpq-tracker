-- 110_fix_pac_attribution_path_encoding.sql
--
-- pac_attribution.path is a jsonb column meant to hold a JSON array of
-- hop entity ids. The ingest script (scripts/ingest/pac-chain-
-- attribution.js) passed JSON.stringify(...) into the insert, so every
-- one of the 39,142 rows stored a jsonb STRING containing JSON instead
-- of a JSON array. Consequences on entity profiles: iterating the
-- "array" walked characters ('[', '"', 'a', ...), flooding Postgres
-- with 'invalid input syntax for type uuid: "["' errors and rendering
-- PAC chain hops as per-character "Unknown" entries.
--
-- Decode one level: extract the inner text and parse it as jsonb.
-- Verified before applying: all 39,142 string-typed rows parse to a
-- JSON array. Idempotent — after this runs (or for rows written by the
-- fixed ingest script) jsonb_typeof(path) = 'array' and the WHERE
-- matches nothing.

update pac_attribution
set path = (path #>> '{}')::jsonb
where jsonb_typeof(path) = 'string';
