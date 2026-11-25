import json,re,collections,datetime
D=lambda f: json.load(open(f'data/{f}.json'))
members=D('members'); links=D('links'); don=D('don'); ctx=D('ctx'); ment=D('ment')
dec=D('decisive'); rolls=dec['rolls']
def normp(p,name):
    if p in ('D','Democratic'): return 'D'
    if p in ('R','REP','Republican'): return 'R'
    if p=='I' or name=='Dianne Feinstein': return 'D'
    return None
M={}
for m in members:
    key=m['b'] or m['id']; M[key]={'name':m['name'],'party':normp(m['p'],m['name']),'state':m['s'],'id':m['id']}
# votes
V={}
for f in ('v118','v119'):
    for r in D(f):
        V[(r['c'],r['g'],r['s'],r['r'])]={'d':r['d'],'v':dict(x.split(':') for x in r['v'].split(','))}
EXCL_PAC={'11ce57b6-db16-4fbe-a929-cda4b552bfcc':'Heartland Coca-Cola Bottling is a separate company from the client',
          'd5532e7a-f019-4b5e-853d-b2344493f62f':'United Democracy Project is a super PAC and makes no direct contributions'}
client_pacs=collections.defaultdict(list); cname={}; pname={}
for l in links:
    cname[l['client']]=l['client_name']; pname[l['pac']]=(l['pac_name'],l['cmte'])
    if l['pac'] in EXCL_PAC: continue
    client_pacs[l['client']].append(l['pac'])
DON=collections.defaultdict(list)  # (pac,bioguide)->[(date,amt)]
for r in don:
    DON[(r['pac'],r['b'])]=[(a.split(':')[0],float(a.split(':')[1])) for a in r['x'].split(';')]
STOP=set('act acts bill bills fiscal year making providing provide congressional disapproval under chapter title united states code rule submitted relating other purposes amend amendment house senate motion concur with from that this further additional for the and of to 2023 2024 2025 2026 2027 federal national certain resolution joint'.split())
EXTRA={('hr',2670,118):['ndaa','defense authorization'],('hr',5009,118):['ndaa','defense authorization','fy25','fy 2025','fiscal year 2025'],('s',1071,119):['ndaa','defense authorization'],('hr',8800,119):['ndaa','defense authorization'],
 ('hr',1,119):['reconciliation','obbb','big beautiful'],('hr',1,118):['energy','permitting'],('hr',3935,118):['faa','aviation'],('hr',4366,118):['appropriations','milcon','military construction','va)','minibus'],('hr',2882,118):['appropriations'],
 ('hr',815,118):['supplemental','vehicle'],('hr',2872,118):['appropriations','continuing'],('hr',3746,118):['debt','fiscal responsibility'],('hr',4763,118):['fit21','fit 21','digital asset'],('s',1582,119):['genius','stablecoin'],('hr',3633,119):['clarity','digital asset','market structure'],
 ('hr',6644,119):['housing'],('hr',7147,119):['homeland security','appropriations'],('hr',6544,118):['price anderson','price-anderson','nuclear']}
title={}
for x in rolls:
    k=tuple(x['bill']); title.setdefault(k,set())
    for s in (x['title'],x['desc'] or ''):
        for w in re.findall(r"[a-z0-9']+",s.lower()):
            if len(w)>=5 and w not in STOP: title[k].add(w)
def verified(r):
    k=(r['t'],int(r['n']),r['g']); txt=((r['x1'] or '')+' '+(r['x2'] or '')).lower()
    if r['t'] in ('hjres','sjres') and re.search(r'cra|disapprov|resolution|rule|waiver',txt): return True
    if any(e in txt for e in EXTRA.get(k,[])): return True
    return any(w in txt for w in title.get(k,()))
if __name__=='__main__':
    for c,ps in sorted(client_pacs.items(), key=lambda kv: cname[kv[0]]):
        for p in ps:
            n=sum(len(v) for (pp,b),v in DON.items() if pp==p); mm=len([1 for (pp,b) in DON if pp==p])
            print(f"{cname[c][:45]:45} | {pname[p][0][:60]:60} {pname[p][1]} rows={n} members={mm}")
    ok=collections.Counter(); bad=[]
    for r in ctx:
        v=verified(r); ok[v]+=1
        if not v: bad.append(r)
    print(ok)
    cb=collections.Counter((r['t'],r['n'],r['g']) for r in bad); print(cb.most_common(40))
    import random; random.seed(3)
    for r in random.sample(bad,25): print((r['t'],r['n'],r['g']),r['y'],r['q'],'|',re.sub(r'\s+',' ',r['x1'])[30:220])
