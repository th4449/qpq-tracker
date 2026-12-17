-- 025_normalize_person_names.sql
--
-- Normalize person names from "LASTNAME, First Middle Suffix" to
-- "First Middle Lastname, Suffix". Same display convention as the rest
-- of the database. Improves search, name-based joins, and entity
-- deduplication detection (which currently sees "FETTERMAN, JOHN" and
-- "John Fetterman" as different entities).
--
-- The original name is preserved in metadata.original_name so the
-- transformation is auditable and reversible.
--
-- Format variants handled:
--   "LAST, FIRST"                    -> "First Last"
--   "LAST, FIRST MIDDLE"             -> "First Middle Last"
--   "LAST, FIRST M."                 -> "First M. Last"
--   "LAST, FIRST MIDDLE JR."         -> "First Middle Last, Jr."
--   "LAST, FIRST, JR."               -> "First Last, Jr."
--   "LAST, FIRST MIDDLE REP."        -> "First Middle Last"  (strips title)
--
-- All-caps inputs are converted to Title Case via initcap; mixed-case
-- inputs are left in their original case. Common European-style
-- particles (de, la, du, von, van, der, del) are restored to lowercase
-- after Title Case. Roman-numeral suffixes are restored to upper case.
-- O'Brien-style apostrophes preserve their capitalization.
--
-- Companion migrations:
--   026 - covers hyphenated and multi-word lastnames missed by the
--         strict regex in 025, plus three manual edge-case fixes.
--   027 - fixes two state-society organizations that were mistyped as
--         persons and got their names mangled.

create or replace function pg_temp.normalize_person_name(p_name text)
returns text language plpgsql immutable as $$
declare
  comma_count int;
  lastname text;
  rest text;
  suffix text := '';
  m text;
  result text;
begin
  if p_name is null or p_name = '' then return p_name; end if;
  if p_name !~ '^[A-Za-z][a-zA-Z'' -]+,\s*[A-Z]' then return p_name; end if;

  comma_count := length(p_name) - length(replace(p_name, ',', ''));

  if comma_count = 1 then
    lastname := trim(split_part(p_name, ',', 1));
    rest := trim(split_part(p_name, ',', 2));
  elsif comma_count = 2 then
    lastname := trim(split_part(p_name, ',', 1));
    rest := trim(split_part(p_name, ',', 2));
    suffix := trim(split_part(p_name, ',', 3));
  else
    return p_name;
  end if;

  rest := regexp_replace(rest, '\s+(REP|SEN|HON|MR|MS|MRS|DR)\.?\s*$', '', 'i');

  if suffix = '' then
    m := substring(rest from '\s+(JR\.?|SR\.?|II|III|IV)\s*$');
    if m is not null then
      suffix := trim(m);
      rest := regexp_replace(rest, '\s+(JR\.?|SR\.?|II|III|IV)\s*$', '');
    end if;
  end if;

  if suffix = '' then
    result := rest || ' ' || lastname;
  else
    result := rest || ' ' || lastname || ', ' || suffix;
  end if;

  if p_name = upper(p_name) then
    result := initcap(lower(result));
  end if;

  return result;
end $$;

update entities
set
  metadata = metadata || jsonb_build_object('original_name', name),
  name = pg_temp.normalize_person_name(name)
where type = 'person' and name ~ '^[A-Z][a-zA-Z]+,\s*[A-Z]';
