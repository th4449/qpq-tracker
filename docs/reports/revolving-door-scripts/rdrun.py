import sys, json, re, collections, unicodedata
sys.path.insert(0, ".")
import rdparse
rows=json.load(open('data/positions.json'))
pairs={}
people={}
for r in rows:
    pk=r['lobbyist_name'].strip().lower()
    people.setdefault(pk, {'name': r['lobbyist_name'].strip(), 'texts': set(), 'first_year': 9999, 'filings': []})
    p=people[pk]
    p['texts'].add(r['covered_position'].strip())
    p['first_year']=min(p['first_year'], r['filing_year'])
    p['filings'].append(r)
out={}
nlinks=0
for pk,p in people.items():
    links=[]
    for t in p['texts']:
        for l in rdparse.parse(t, p['name']):
            l['text']=t
            links.append(l)
    # dedupe across texts by (role, otype, key-last)
    best={}
    for l in links:
        k=(l['role'], l['otype'], rdparse._last(l['key']) if l['otype']=='member' and l['key'] else l['key'])
        if k not in best or len(l['key'] or '')>len(best[k]['key'] or ''): best[k]=l
    out[pk]={'name': p['name'], 'first_year': p['first_year'], 'links': list(best.values())}
    nlinks+=len(best)
json.dump(out, open('data/parsed_people.json','w'))
c=collections.Counter()
for pk,v in out.items():
    kinds=set((l['otype']) for l in v['links'])
    c['people']+=1
    if 'member' in kinds or 'committee' in kinds: c['people_with_congressional_link']+=1
    if 'exec' in kinds: c['people_with_exec']+=1
    if not v['links']: c['people_no_link']+=1
    for l in v['links']:
        c['links_'+l['otype']]+=1
        if l['otype'] in ('member','committee'): c['role_'+l['role']]+=1
print(sorted(c.items()))
