-- scripts/dc-map/staging/export-schema.sql
--
-- Read-only. Rebuilds the public schema of the production project as DDL,
-- for the local staging stack of the data center money map (PLAN.md,
-- section 12, item 1). Run it through the Supabase SQL connector, or with
-- psql against any copy of production, and save the one-row result as JSON.
-- split-schema.py turns that into ordered files; load-schema.sh loads them.
--
-- Used because no database password or CLI login is on the working machine,
-- so pg_dump cannot reach production. No data rows are exported.

with
 tbl as (select c.oid, c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p')),
 ext_objs as (select objid from pg_depend where deptype='e'),
 tables_ddl as (
  select string_agg(ddl, E'\n' order by relname) s from (
   select t.relname, format('CREATE TABLE IF NOT EXISTS public.%I (%s);', t.relname,
     string_agg(format('%I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
       case when a.attidentity in ('a','d') then ' GENERATED '||case a.attidentity when 'a' then 'ALWAYS' else 'BY DEFAULT' end||' AS IDENTITY'
            when a.attgenerated='s' then ' GENERATED ALWAYS AS ('||pg_get_expr(ad.adbin, ad.adrelid)||') STORED'
            when ad.adbin is not null then ' DEFAULT '||pg_get_expr(ad.adbin, ad.adrelid) else '' end,
       case when a.attnotnull then ' NOT NULL' else '' end), ', ' order by a.attnum)) ddl
   from tbl t join pg_attribute a on a.attrelid=t.oid and a.attnum>0 and not a.attisdropped
   left join pg_attrdef ad on ad.adrelid=t.oid and ad.adnum=a.attnum
   group by t.relname) x),
 seq_ddl as (select string_agg(format('CREATE SEQUENCE IF NOT EXISTS public.%I;', c.relname), E'\n') s from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='S'),
 con_ddl as (select string_agg(format('ALTER TABLE public.%I ADD CONSTRAINT %I %s;', t.relname, con.conname, pg_get_constraintdef(con.oid)), E'\n' order by case con.contype when 'p' then 0 when 'u' then 1 when 'x' then 2 when 'c' then 3 else 4 end, t.relname, con.conname) s
   from pg_constraint con join tbl t on t.oid=con.conrelid where con.contype in ('p','u','c','f','x')),
 idx_ddl as (select string_agg(pg_get_indexdef(i.indexrelid)||';', E'\n') s from pg_index i join tbl t on t.oid=i.indrelid where not exists (select 1 from pg_constraint con where con.conindid=i.indexrelid)),
 view_ddl as (select string_agg(format('CREATE OR REPLACE VIEW public.%I%s AS %s', c.relname, coalesce(' WITH ('||array_to_string(c.reloptions, ', ')||')',''), pg_get_viewdef(c.oid)), E'\n' order by c.relname) s from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='v'),
 fn_ddl as (select string_agg(pg_get_functiondef(p.oid)||E';\n', E'\n' order by p.proname) s from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind in ('f','p') and p.oid not in (select objid from ext_objs)),
 trg_ddl as (select string_agg(pg_get_triggerdef(tg.oid)||';', E'\n') s from pg_trigger tg join tbl t on t.oid=tg.tgrelid where not tg.tgisinternal),
 rls_ddl as (select string_agg(format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', relname)||case when relforcerowsecurity then format(' ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', relname) else '' end, E'\n') s from tbl where relrowsecurity),
 pol_ddl as (select string_agg(format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s%s%s;', policyname, tablename, permissive, cmd, array_to_string(roles, ', '), coalesce(' USING ('||qual||')',''), coalesce(' WITH CHECK ('||with_check||')','')), E'\n') s from pg_policies where schemaname='public'),
 grant_ddl as (select string_agg(format('GRANT %s ON public.%I TO %I;', privs, table_name, grantee), E'\n') s from (select table_name, grantee, string_agg(privilege_type, ', ') privs from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated','service_role') group by 1,2) g),
 fgrant_ddl as (select string_agg(format('GRANT EXECUTE ON FUNCTION public.%I(%s) TO %s;', p.proname, pg_get_function_identity_arguments(p.oid), case when a.grantee = 0 then 'PUBLIC' else quote_ident(r.rolname) end), E'\n') s
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a left join pg_roles r on r.oid=a.grantee
   where n.nspname='public' and p.oid not in (select objid from ext_objs) and (a.grantee = 0 or r.rolname in ('anon','authenticated','service_role')) and a.privilege_type='EXECUTE')
select (select s from seq_ddl) seqs, (select s from tables_ddl) tables, (select s from con_ddl) cons, (select s from idx_ddl) idx, (select s from view_ddl) views, (select s from fn_ddl) fns, (select s from trg_ddl) trgs, (select s from rls_ddl) rls, (select s from pol_ddl) pols, (select s from grant_ddl) grants, (select s from fgrant_ddl) fgrants;
