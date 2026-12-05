-- 378_money_flow_gifts_and_spending_apart.sql
--
-- STATUS: APPLIED 2026-12-05 through apply_migration.
--
-- get_sankey_graph() feeds the money flow page and the network graph. It
-- added a donor's gifts to a recipient and the same donor's independent
-- expenditures in support of that recipient into one flow, marked "S". A
-- gift is money the recipient received. An independent expenditure in
-- support is money paid to vendors; the candidate named never receives it.
-- The tracker holds 7,177 counted rows of spending in support ($517,358,947)
-- and 6,112 of spending against ($1,258,625,195). Spending against was
-- already a flow of its own; spending in support was not.
--
-- This migration gives every flow a "kind": gift or independent_expenditure.
-- A pair with both now has two flows. The marker support_oppose keeps its
-- values, so a page built before this change reads the data as it did, with
-- the two flows drawn side by side instead of merged. The change is made to
-- the live text of the function and fails without changing anything if any
-- of the places named below is not found the expected number of times.

do $do$
declare
  def text;
  n int;
  pairs text[][] := array[
    -- all sectors: the flow list
    [E'             coalesce(d.metadata->>''support_oppose'', ''S'') as support_oppose,\n',
     E'             coalesce(d.metadata->>''support_oppose'', case when d.type = ''independent_expenditure'' then ''U'' else ''S'' end) as support_oppose,\n             case when d.type = ''independent_expenditure'' or d.metadata ? ''support_oppose'' then ''independent_expenditure'' else ''gift'' end as kind,\n', '1'],
    [E'      group by d.donor_id, d.recipient_id, coalesce(d.metadata->>''support_oppose'', ''S'')\n',
     E'      group by 1, 2, 3, 4\n', '1'],
    -- one sector: the rows read, then the flow list
    [E'      select d.donor_id, d.recipient_id, d.amount, d.date, d.metadata\n',
     E'      select d.donor_id, d.recipient_id, d.amount, d.date, d.metadata, d.type\n', '2'],
    [E'             coalesce(cd.metadata->>''support_oppose'', ''S'') as support_oppose,\n',
     E'             coalesce(cd.metadata->>''support_oppose'', case when cd.type = ''independent_expenditure'' then ''U'' else ''S'' end) as support_oppose,\n             case when cd.type = ''independent_expenditure'' or cd.metadata ? ''support_oppose'' then ''independent_expenditure'' else ''gift'' end as kind,\n', '1'],
    [E'      group by cd.donor_id, cd.recipient_id, coalesce(cd.metadata->>''support_oppose'', ''S'')\n',
     E'      group by 1, 2, 3, 4\n', '1'],
    -- both: the edges returned
    [E'        ''support_oppose'', support_oppose\n      )) as arr',
     E'        ''support_oppose'', support_oppose, ''kind'', kind\n      )) as arr', '2'],
    [E'               support_oppose\n        from top_flows',
     E'               support_oppose, kind\n        from top_flows', '2'],
    [E'               null::text as support_oppose\n        from vote_edges',
     E'               null::text as support_oppose, null::text as kind\n        from vote_edges', '2'],
    [E'''v293_countable_sector_outcomes''',
     E'''v378_gifts_and_spending_apart''', '2']
  ];
  i int;
begin
  select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'public' and p.proname = 'get_sankey_graph';
  if def is null then raise exception 'get_sankey_graph not found'; end if;
  if position('v378_gifts_and_spending_apart' in def) > 0 then
    raise notice 'already applied';
    return;
  end if;
  for i in 1 .. array_length(pairs, 1) loop
    n := (length(def) - length(replace(def, pairs[i][1], ''))) / length(pairs[i][1]);
    if n <> pairs[i][3]::int then
      raise exception 'get_sankey_graph: place % found % times, expected %, nothing changed', i, n, pairs[i][3];
    end if;
    def := replace(def, pairs[i][1], pairs[i][2]);
  end loop;
  execute def;
end $do$;
