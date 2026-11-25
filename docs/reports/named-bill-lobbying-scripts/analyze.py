import json,re,collections,math,random,sys
from prep import *
random.seed(20261125)
def yq(d): y,m=int(d[:4]),int(d[5:7]); return (y,(m-1)//3+1)
def win_start(d):
    y=int(d[:4]); cyc=y if y%2==0 else y+1
    return f"{cyc-3}-01-01"
# --- decisive rolls keyed
R=[]
for x in rolls:
    k=(x['chamber'],x['congress'],x['session'],x['roll_number'])
    if k not in V: continue
    v=V[k]['v']; y=sum(1 for p in v.values() if p=='y'); n=sum(1 for p in v.values() if p=='n')
    byp={}
    for b,p in v.items():
        pa=M.get(b,{}).get('party')
        if pa and p in 'yn': byp.setdefault(pa,[0,0])[0 if p=='y' else 1]+=1
    def maj(pa): a=byp.get(pa,[0,0]); return ('y' if a[0]>=a[1] else 'n', max(a)/max(1,sum(a)))
    md,mr=maj('D'),maj('R')
    R.append(dict(key=k,bill=tuple(x['bill']),chamber=x['chamber'],kind=x['kind'],date=x['d'],q=x['q'],url=x['url'],title=x['title'],yea=y,nay=n,
        share=max(y,n)/(y+n), partyline=(md[0]!=mr[0] and md[1]>=.9 and mr[1]>=.9), byp=byp))
# pick rolls per (bill,chamber)
def pick(mode):
    out=[]
    g=collections.defaultdict(list)
    for r in R: g[(r['bill'],r['chamber'])].append(r)
    for k,rs in g.items():
        rs=sorted(rs,key=lambda r:(r['date'],r['key'][3]))
        main=[r for r in rs if r['kind'] in ('passage','conference','concur')]
        if mode=='final': out+= main[-1:] if main else rs[-1:]
        elif mode=='first': out+= main[:1] if main else rs[:1]
        else: out+=rs
    return out
# --- client-bill mentions
MEN=collections.defaultdict(list) # (client,bill)->[(y,q,u,verified)]
for r in ctx:
    k=(r['t'],int(r['n']),r['g']); txt=((r['x1'] or '')+' '+(r['x2'] or '')).lower()
    ver=verified(r) and not re.search(r'tax cuts and jobs|115-97',txt)
    MEN[(r['c'],k)].append((r['y'],int(r['q']),r['u'],ver))
# PAC coverage threshold
pac_members=collections.Counter(p for (p,b) in DON)
OKPAC={p for p,n in pac_members.items() if n>=20}
CP={c:[p for p in ps if p in OKPAC] for c,ps in client_pacs.items()}
CP={c:ps for c,ps in CP.items() if ps}
def funded(c,b,date):
    ws=win_start(date); tot=0;n=0;first=None;last=None
    for p in CP[c]:
        for (d,a) in DON.get((p,b),()):
            if ws<=d<date and a>0:
                tot+=a;n+=1; first=min(first or d,d); last=max(last or d,d)
    return (n,tot,first,last) if n else None
# baseline yea rate per member per congress,chamber, excluding a bill
allmain=pick('all')
def baseline(excl_bill,chamber,congress):
    acc=collections.defaultdict(lambda:[0,0])
    for r in allmain:
        if r['bill']==excl_bill or r['chamber']!=chamber or r['key'][1]!=congress: continue
        for b,p in V[r['key']]['v'].items():
            if p in 'yn': acc[b][0 if p=='y' else 1]+=1
    return {b:a[0]/(a[0]+a[1]) for b,a in acc.items() if a[0]+a[1]>=5}
LEAD={'J000299','M001165','S001176','E000294','S001196','M001136','J000294','C001101','A000371','S000148','D000563','M000355','T000250','B001261'}
def build(mode='final',timing='before',ver_only=True,named=True):
    """rows: one per (client,roll,member) for pairs; named=False builds the placebo: same clients on rolls for bills they did NOT name"""
    rows=[]; pairs=set()
    rs=pick(mode)
    for r in rs:
        vq=yq(r['date']); base=None
        for c in CP:
            ms=MEN.get((c,r['bill']),[])
            if ver_only: ms=[m for m in ms if m[3]]
            if timing=='before': ms=[m for m in ms if (m[0],m[1])<=vq]
            isnamed=bool(ms)
            if isnamed!=named: continue
            if not named:
                # placebo only for clients that named at least one bill somewhere, same congress
                if not any(k[0]==c and k[1][2]==r['bill'][2] for k in MEN): continue
            if base is None: base=baseline(r['bill'],r['chamber'],r['key'][1])
            pairs.add((c,r['bill']))
            for b,p in V[r['key']]['v'].items():
                if p not in 'yn': continue
                pa=M.get(b,{}).get('party')
                if not pa: continue
                f=funded(c,b,r['date'])
                rows.append(dict(c=c,roll=r['key'],bill=r['bill'],b=b,party=pa,y=1 if p=='y' else 0,f=1 if f else 0,amt=f[1] if f else 0,base=base.get(b),share=r['share'],pl=r['partyline'],ch=r['chamber']))
    return rows,pairs
def mh(rows,strat):
    S=collections.defaultdict(lambda:[0,0,0,0]) # a=f&y b=f&n c=u&y d=u&n
    for x in rows: S[strat(x)][(0 if x['f'] else 2)+(0 if x['y'] else 1)]+=1
    num=den=0; R_=S_=0; P=Q=PQ=0; vnum=0; info=0; n1t=n0t=y1=y0=0
    for a,b,c,d in S.values():
        n1,n0=a+b,c+d; N=n1+n0
        n1t+=n1;n0t+=n0;y1+=a;y0+=c
        if n1==0 or n0==0: continue
        info+=1
        w=n1*n0/N; num+=w*(a/n1-c/n0); den+=w
        vnum+=(w**2)*((a*b/(n1**3) if n1>1 else 0)+(c*d/(n0**3) if n0>1 else 0))  # Sato-like approx (binomial var per stratum)
        r_=a*d/N; s_=b*c/N; R_+=r_; S_+=s_
        P+=(a+d)/N*r_; Q+=(b+c)/N*s_; PQ+=(a+d)/N*s_+(b+c)/N*r_
    if den==0: return None
    rd=num/den; se=math.sqrt(vnum)/den
    out=dict(rd=rd,lo=rd-1.96*se,hi=rd+1.96*se,strata=info,n_f=n1t,n_u=n0t,raw_f=y1/max(1,n1t),raw_u=y0/max(1,n0t))
    if R_>0 and S_>0:
        orr=R_/S_; v=P/(2*R_*R_)+PQ/(2*R_*S_)+Q/(2*S_*S_); out.update(orr=orr,orlo=orr*math.exp(-1.96*math.sqrt(v)),orhi=orr*math.exp(1.96*math.sqrt(v)))
    return out
import numpy as np
def boot(rows,strat,cluster,B=1000,sep=True):
    sid={}; cid={}
    si=np.fromiter((sid.setdefault(strat(x),len(sid)) for x in rows),dtype=np.int64,count=len(rows))
    ci=np.fromiter((cid.setdefault(cluster(x),len(cid)) for x in rows),dtype=np.int64,count=len(rows))
    f=np.fromiter((x['f'] for x in rows),dtype=np.float64,count=len(rows)); y=np.fromiter((x['y'] for x in rows),dtype=np.float64,count=len(rows))
    ns=len(sid); nc=len(cid); rng=np.random.default_rng(20261125); est=[]
    def rd(w):
        a=np.bincount(si,w*f*y,ns); n1=np.bincount(si,w*f,ns); c=np.bincount(si,w*(1-f)*y,ns); n0=np.bincount(si,w*(1-f),ns)
        ok=(n1>0)&(n0>0)
        if not ok.any(): return None
        ww=n1[ok]*n0[ok]/(n1[ok]+n0[ok]); return float((ww*(a[ok]/n1[ok]-c[ok]/n0[ok])).sum()/ww.sum())
    for _ in range(B):
        cw=np.bincount(rng.integers(0,nc,nc),minlength=nc).astype(float)
        e=rd(cw[ci])
        if e is not None: est.append(e)
    est.sort()
    if not est: return float('nan'),float('nan'),nc
    return est[int(.025*len(est))],est[int(.975*len(est))-1],nc
S_main=lambda x:(x['c'],x['roll'],x['party'])
def terc(x):
    if x['base'] is None: return 'na'
    return int(min(4,x['base']*5))  # quintile bands of baseline yea rate
S_base=lambda x:(x['c'],x['roll'],x['party'],terc(x))
def report(name,rows,strat=S_main,bootit=True):
    m=mh(rows,strat)
    if not m: print(name,'no informative strata'); return None
    s=f"{name}: RD={100*m['rd']:+.1f}pp (model CI {100*m['lo']:+.1f},{100*m['hi']:+.1f})"
    if bootit:
        lo,hi,k=boot(rows,strat,lambda x:x['bill']); lo2,hi2,k2=boot(rows,strat,lambda x:x['b'],B=1000,sep=False)
        s+=f" | bill-cluster CI ({100*lo:+.1f},{100*hi:+.1f}) k={k} | member-cluster CI ({100*lo2:+.1f},{100*hi2:+.1f}) k={k2}"
        m.update(blo=lo,bhi=hi,bk=k,mlo=lo2,mhi=hi2)
    if 'orr' in m: s+=f" | MH OR={m['orr']:.2f} ({m['orlo']:.2f},{m['orhi']:.2f})"
    s+=f" | funded n={m['n_f']} yea {100*m['raw_f']:.1f}% ; unfunded n={m['n_u']} yea {100*m['raw_u']:.1f}% ; informative strata={m['strata']}; bills={len(set(x['bill'] for x in rows))} clients={len(set(x['c'] for x in rows))} pairs={len(set((x['c'],x['bill']) for x in rows))} rolls={len(set(x['roll'] for x in rows))}"
    print(s); return m
if __name__=='__main__':
    print('rolls decisive',len(R),'bills',len(set(r['bill'] for r in R)),'final-per-chamber',len(pick('final')))
    print('clients with usable PAC',len(CP),'dropped PACs',[(pname[p][0],n) for p,n in pac_members.items() if n<20])
    rows,pairs=build()
    json.dump(rows,open('data/rows_main.json','w'))
    res={}
    res['main']=report('MAIN final decisive, filed on/before vote quarter, verified',rows)
    res['base']=report('  + baseline yea-rate bands',rows,S_base)
    res['no_unanimous']=report('  excl near-unanimous (>90%)',[x for x in rows if x['share']<=.9])
    res['no_unan_base']=report('  excl near-unanimous + baseline',[x for x in rows if x['share']<=.9],S_base)
    res['no_partyline']=report('  excl party-line',[x for x in rows if not x['pl']])
    res['only_partyline']=report('  only party-line',[x for x in rows if x['pl']])
    res['contested']=report('  contested only (not unanimous, not party-line)',[x for x in rows if x['share']<=.9 and not x['pl']])
    res['no_lead']=report('  excl leadership',[x for x in rows if x['b'] not in LEAD])
    for ch in ('house','senate'): res[ch]=report('  '+ch,[x for x in rows if x['ch']==ch])
    for pa in 'DR': res[pa]=report('  party '+pa,[x for x in rows if x['party']==pa])
    r2,_=build(mode='first'); res['first']=report('ALT first passage vote',r2)
    r3,_=build(mode='all'); res['all']=report('ALT all decisive incl override',r3)
    r4,_=build(timing='any'); res['anytime']=report('ALT filing any time in Congress',r4)
    r5,_=build(ver_only=False); res['unverified']=report('ALT number-only matches included',r5)
    pl,_=build(named=False); res['placebo']=report('PLACEBO same clients, bills they did not name',pl)
    res['placebo_base']=report('PLACEBO + baseline',pl,S_base,bootit=False)
    res['placebo_contested']=report('PLACEBO contested only',[x for x in pl if x['share']<=.9 and not x['pl']])
    # collapsed member-level
    col={}
    for x in rows:
        k=(x['roll'],x['b']); e=col.setdefault(k,dict(x)); e['f']=max(e['f'],x['f']); e['c']='any'
    crow=list(col.values()); res['collapsed']=report('COLLAPSED member-level: funded by any client that named the bill',crow,lambda x:(x['roll'],x['party']))
    res['collapsed_base']=report('COLLAPSED + baseline',crow,lambda x:(x['roll'],x['party'],terc(x)))
    res['collapsed_contested']=report('COLLAPSED contested',[x for x in crow if x['share']<=.9 and not x['pl']],lambda x:(x['roll'],x['party']))
    json.dump(res,open('data/results.json','w'),indent=1)
