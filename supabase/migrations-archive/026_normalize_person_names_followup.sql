-- 026_normalize_person_names_followup.sql
--
-- Follow-up to migration 025. The first-pass regex was too strict and
-- missed three categories:
--   1. Hyphenated lastnames: CHAVEZ-DEREMER, Hyde-Smith, King-Hinds
--   2. Apostrophe lastnames: O'CONNOR, O'NEIL
--   3. Multi-word lastnames: DE LA CRUZ HERNANDEZ, Cortez Masto, M WARM
--
-- Plus three known edge cases fixed in place:
--   "Robert J. Rep. Menendez, Jr."  -> "Robert J. Menendez, Jr."
--   "Jr. Symington, Stuart"          -> "Stuart Symington, Jr."
--   "Robert For Onder, Jr."          -> "Robert Onder, Jr."

create or replace function public._tmp_normalize_person_name(p_name text)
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
  if p_name !~ '^[A-Za-z][A-Za-z'' -]*,\s*[A-Z]' then return p_name; end if;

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

  rest := regexp_replace(rest, '\s+(REP|SEN|HON|MR|MS|MRS|DR)\.?\s*', ' ', 'gi');
  rest := regexp_replace(rest, '^(REP|SEN|HON|MR|MS|MRS|DR)\.?\s+', '', 'i');
  rest := regexp_replace(rest, '\s+(REP|SEN|HON|MR|MS|MRS|DR)\.?\s*$', '', 'i');
  rest := regexp_replace(rest, '\s+', ' ', 'g');
  rest := trim(rest);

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
    result := regexp_replace(result, ', Ii\.?$', ', II');
    result := regexp_replace(result, ', Iii\.?$', ', III');
    result := regexp_replace(result, ', Iv\.?$', ', IV');
    result := regexp_replace(result, '\mDe\M', 'de', 'g');
    result := regexp_replace(result, '\mLa\M', 'la', 'g');
    result := regexp_replace(result, '\mDu\M', 'du', 'g');
    result := regexp_replace(result, '\mVon\M', 'von', 'g');
    result := regexp_replace(result, '\mVan\M', 'van', 'g');
    result := regexp_replace(result, '\mDer\M', 'der', 'g');
    result := regexp_replace(result, '\mDel\M', 'del', 'g');
    result := regexp_replace(result, 'O''([a-z])', 'O''\1', 'g');
  end if;

  if result is null or trim(result) = '' then return p_name; end if;
  return result;
end $$;

update entities
set
  metadata = metadata || jsonb_build_object('original_name', coalesce(metadata->>'original_name', name)),
  name = public._tmp_normalize_person_name(name)
where type = 'person'
  and name ~ '^[A-Z][A-Za-z'' -]*,\s*[A-Z]'
  and name !~* ',\s*(jr|sr|ii|iii|iv)\.?\s*$';

update entities set
  metadata = metadata || jsonb_build_object('original_name_fixup', name),
  name = 'Robert J. Menendez, Jr.'
where type='person' and name = 'Robert J. Rep. Menendez, Jr.';

update entities set
  metadata = metadata || jsonb_build_object('original_name_fixup', name),
  name = 'Stuart Symington, Jr.'
where type='person' and name = 'Jr. Symington, Stuart';

update entities set
  metadata = metadata || jsonb_build_object('original_name_fixup', name),
  name = 'Robert Onder, Jr.'
where type='person' and name = 'Robert For Onder, Jr.';

drop function if exists public._tmp_normalize_person_name(text);
