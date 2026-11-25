import json,collections,math
import numpy as np
from analyze import *
rows,_=build(); pl,_=build(named=False)
named_rolls=set(x['roll'] for x in rows)
pls=[x for x in pl if x['roll'] in named_rolls]
print('same-roll placebo rows',len(pls),'clients',len(set(x['c'] for x in pls)))
res={}
res['placebo_same']=report('PLACEBO same rolls, clients that did not name the bill',pls)
res['placebo_same_base']=report('PLACEBO same rolls + baseline',pls,S_base)
def strata_tab(rs,strat):
    S=collections.defaultdict(lambda:[0,0,0,0])
    for x in rs: S[(x['bill'],strat(x))][(0 if x['f'] else 2)+(0 if x['y'] else 1)]+=1
    per=collections.defaultdict(lambda:[0.0,0.0])
    for (bill,_),(a,b,c,d) in S.items():
        n1,n0=a+b,c+d
        if n1 and n0:
            w=n1*n0/(n1+n0); per[bill][0]+=w*(a/n1-c/n0); per[bill][1]+=w
    return per
def did(A,Bq,strat,label,B=2000):
    pa,pb=strata_tab(A,strat),strata_tab(Bq,strat)
    bills=sorted(set(pa)|set(pb)); rng=np.random.default_rng(7)
    na=np.array([pa[b][0] if b in pa else 0 for b in bills]); da=np.array([pa[b][1] if b in pa else 0 for b in bills])
    nb=np.array([pb[b][0] if b in pb else 0 for b in bills]); db=np.array([pb[b][1] if b in pb else 0 for b in bills])
    est=na.sum()/da.sum()-nb.sum()/db.sum(); bs=[]
    for _ in range(B):
        i=rng.integers(0,len(bills),len(bills))
        if da[i].sum()>0 and db[i].sum()>0: bs.append(na[i].sum()/da[i].sum()-nb[i].sum()/db[i].sum())
    bs.sort(); lo,hi=bs[int(.025*len(bs))],bs[int(.975*len(bs))-1]
    print(f"DiD {label}: named {100*na.sum()/da.sum():+.1f} minus not-named {100*nb.sum()/db.sum():+.1f} = {100*est:+.1f}pp (bill-cluster CI {100*lo:+.1f},{100*hi:+.1f}) bills={len(bills)}")
    return dict(named=na.sum()/da.sum(),placebo=nb.sum()/db.sum(),did=est,lo=lo,hi=hi,bills=len(bills))
res['did']=did(rows,pls,S_main,'all same rolls')
res['did_base']=did(rows,pls,S_base,'baseline bands')
c=lambda x:x['share']<=.9 and not x['pl']
res['did_contested']=did([x for x in rows if c(x)],[x for x in pls if c(x)],S_main,'contested')
res['did_contested_base']=did([x for x in rows if c(x)],[x for x in pls if c(x)],S_base,'contested + baseline')
res['did_nolead']=did([x for x in rows if x['b'] not in LEAD],[x for x in pls if x['b'] not in LEAD],S_main,'excl leadership')
res['did_nounan']=did([x for x in rows if x['share']<=.9],[x for x in pls if x['share']<=.9],S_main,'excl near-unanimous')
res['did_pl']=did([x for x in rows if x['pl']],[x for x in pls if x['pl']],S_main,'party-line only')
# pooled over all placebo rolls
res['did_allrolls']=did(rows,pl,S_main,'named vs all not-named rolls')
# leave-one-bill-out on main and did
per=strata_tab(rows,S_main); tot=[sum(v[0] for v in per.values()),sum(v[1] for v in per.values())]
loo=sorted(((tot[0]-v[0])/(tot[1]-v[1]),b,v[1]/tot[1]) for b,v in per.items())
print('LOO main min/max',[(round(100*e,1),b) for e,b,_ in (loo[0],loo[-1])])
print('weights top',sorted(((round(100*w,1),b,round(100*per[b][0]/per[b][1],1)) for _,b,w in loo),reverse=True)[:12])
res['loo']=[loo[0][0],loo[-1][0]]; res['weights']=sorted(((w,list(b),per[b][0]/per[b][1]) for _,b,w in loo),reverse=True)
# per bill table
bt=[]
for b,v in sorted(per.items(), key=lambda kv:-kv[1][1]):
    rs=[x for x in rows if x['bill']==b]
    bt.append(dict(bill=list(b),rd=v[0]/v[1],w=v[1]/tot[1],clients=len(set(x['c'] for x in rs)),rolls=sorted(set(x['roll'] for x in rs)),n=len(rs)))
res['bills']=bt
json.dump(res,open('data/results_did.json','w'),indent=1,default=str)
