import json,collections,math
from analyze import *
from math import comb
rows,_=build()
RK={r['key']:r for r in R}
def fisher(a,b,c,d):
    n1,n0,k=a+b,c+d,a+c; N=n1+n0
    def p(x): return comb(n1,x)*comb(n0,k-x)/comb(N,k)
    p0=p(a); return min(1,sum(p(x) for x in range(max(0,k-n0),min(k,n1)+1) if p(x)<=p0*(1+1e-9)))
S=collections.defaultdict(lambda:[0,0,0,0])
for x in rows: S[(x['c'],x['roll'],x['party'])][(0 if x['f'] else 2)+(0 if x['y'] else 1)]+=1
out=[]
for (c,roll,pa),(a,b,cc,d) in S.items():
    if a+b>=10 and cc+d>=10:
        out.append(dict(client=cname[c],c=c,roll=roll,party=pa,fy=a,fn=b,uy=cc,un=d,rf=a/(a+b),ru=cc/(cc+d),gap=a/(a+b)-cc/(cc+d),p=fisher(a,b,cc,d),bill=RK[roll]['bill'],title=RK[roll]['title'][:45],date=RK[roll]['date'],q=RK[roll]['q']))
out.sort(key=lambda o:o['p'])
m=len(out)
for i,o in enumerate(out): o['bh']=min(1,o['p']*m/(i+1))
print('cells with >=10 each side',m,'BH<0.05:',sum(1 for o in out if o['bh']<.05),'pos',sum(1 for o in out if o['gap']>0),'neg',sum(1 for o in out if o['gap']<0),'zero',sum(1 for o in out if o['gap']==0))
print('BH<.05 by sign',collections.Counter((o['gap']>0) for o in out if o['bh']<.05))
print('BH<.05 by bill',collections.Counter(o['bill'] for o in out if o['bh']<.05).most_common(20))
for o in out[:45]:
    print(f"{o['client'][:34]:34} {o['bill']} {o['roll'][0][0]}{o['roll'][3]} {o['date']} {o['party']} funded {o['fy']}/{o['fy']+o['fn']} ({100*o['rf']:.0f}%) vs unfunded {o['uy']}/{o['uy']+o['un']} ({100*o['ru']:.0f}%) gap {100*o['gap']:+.0f} p={o['p']:.1e} bh={o['bh']:.1e}")
print('--- most negative')
for o in sorted(out,key=lambda o:o['gap'])[:10]:
    print(f"{o['client'][:34]:34} {o['bill']} {o['roll'][0][0]}{o['roll'][3]} {o['date']} {o['party']} funded {o['fy']}/{o['fy']+o['fn']} ({100*o['rf']:.0f}%) vs unfunded {o['uy']}/{o['uy']+o['un']} ({100*o['ru']:.0f}%) gap {100*o['gap']:+.0f} p={o['p']:.1e} bh={o['bh']:.1e}")
json.dump(out,open('data/cells.json','w'),default=str)
# roll table for the rolls used
used=sorted(set(x['roll'] for x in rows),key=lambda k:RK[k]['date'])
print(len(used))
for k in used:
    r=RK[k]; print(r['date'],k[0],k[3],r['bill'],r['kind'],'|',r['q'],'|',r['title'][:50],r['yea'],r['nay'],'PL' if r['partyline'] else '', 'UN' if r['share']>.9 else '', len(set(x['c'] for x in rows if x['roll']==k)))
