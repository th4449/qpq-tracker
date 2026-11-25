import json,collections,statistics
from analyze import *
RK={r['key']:r for r in R}
rows,_=build(); pl,_=build(named=False)
def cell(rs,c,roll):
    o={}
    for pa in 'DR':
        a=[x for x in rs if x['c']==c and x['roll']==roll and x['party']==pa]
        f=[x for x in a if x['f']]; u=[x for x in a if not x['f']]
        o[pa]=(sum(x['y'] for x in f),len(f),sum(x['y'] for x in u),len(u))
    return o
def find(name): return [c for c in CP if cname[c].lower().startswith(name.lower())][0]
cases=[('General Dynamics',('house',118,1,723)),('General Dynamics',('senate',118,1,343)),('AMERICAN ISRAEL',('house',118,2,38)),("NATIONAL RURAL LETTER",('house',118,2,456)),('AMERICAN MEDICAL',('house',118,1,708))]
for nm,roll in cases:
    c=find(nm); r=RK[roll]; print('\n==',cname[c],c,'|',r['title'],r['bill'],roll,r['date'],r['q'],r['yea'],r['nay'],r['url'])
    print(' PAC',[(pname[p],p) for p in CP[c]])
    ms=sorted(m for m in MEN[(c,r['bill'])] if m[3]); print(' filings naming',len(ms),'first',ms[0][:3],'before-vote',[m[:3] for m in ms if (m[0],m[1])<=yq(r['date'])][:4])
    print(' cell',cell(rows,c,roll))
    fd=[(b,funded(c,b,r['date'])) for b,p in V[roll]['v'].items() if p in 'yn']; fd=[(b,f) for b,f in fd if f]
    print(' funded voters',len(fd),'contribs',sum(f[0] for _,f in fd),'total',sum(f[1] for _,f in fd),'first',min(f[2] for _,f in fd),'last',max(f[3] for _,f in fd),'median per member',statistics.median(f[1] for _,f in fd))
    # same-roll placebo
    for pa in 'DR':
        gaps=[]
        for c2 in set(x['c'] for x in pl if x['roll']==roll):
            cc=cell(pl,c2,roll)[pa]
            if cc[1]>=10 and cc[3]>=10: gaps.append(cc[0]/cc[1]-cc[2]/cc[3])
        if gaps: print('  placebo',pa,'n pacs',len(gaps),'median gap',round(100*statistics.median(gaps),1),'max',round(100*max(gaps),1),'share>=named', )
# OBBBA
for roll in (('house',119,1,190),('senate',119,1,372)):
    rs=[x for x in rows if x['roll']==roll]; print('\nOBBBA',roll,RK[roll]['date'],RK[roll]['yea'],RK[roll]['nay'],'clients',len(set(x['c'] for x in rs)))
    for pa in 'DR':
        f=[x for x in rs if x['party']==pa and x['f']]; u=[x for x in rs if x['party']==pa and not x['f']]
        print(pa,'funded yea',sum(x['y'] for x in f),len(f),'unfunded',sum(x['y'] for x in u),len(u))
# NDAA all clients
rs=[x for x in rows if x['roll']==('house',118,1,723)]
print('NDAA clients',sorted(set(cname[x['c']] for x in rs)))
for pa in 'DR':
    f=[x for x in rs if x['party']==pa and x['f']]; u=[x for x in rs if x['party']==pa and not x['f']]
    print(pa,'pair-level funded yea',sum(x['y'] for x in f),len(f),'unfunded',sum(x['y'] for x in u),len(u), RK[('house',118,1,723)]['byp'])
print('clients in main',sorted(set(cname[x['c']] for x in rows)))
print('pairs',len(set((x['c'],x['bill']) for x in rows)),'member-votes',len(rows),'funded',sum(x['f'] for x in rows))
print('CP',len(CP),'links',len(links),'clients linked',len(set(l['client'] for l in links)))
print('mentions linked ctx rows',len(ctx),'verified',sum(1 for k,v in MEN.items() for m in v if m[3]),'pairs any',len(MEN))
