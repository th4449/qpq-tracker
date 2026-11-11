import json, collections, statistics, math, sys
people=json.load(open('data/resolved_people.json'))
rows=json.load(open('data/positions.json'))
cpacs=json.load(open('data/client_pacs.json'))
pas2=json.load(open('data/pas2.json'))
cm=json.load(open('data/cm.json'))
cur=json.load(open('legislators/legislators-current.json')); hist=json.load(open('legislators/legislators-historical.json'))
EXACT_ONLY = '--fuzzy' not in sys.argv
TIER={'cos':'senior','dcos':'senior','ld':'senior','sd':'senior','counsel':'senior','ps':'mid','la':'mid','other':'junior','member':'member'}
TIER_RANK={'member':0,'senior':1,'mid':2,'junior':3}
CYCLES={'24':(2023,2024),'26':(2025,2026),'22':(2021,2022)}
# legislators: cand ids, service by cycle, party, chamber, first term
leg={}
for p in cur+hist:
    b=p['id']['bioguide']; terms=p['terms']
    if terms[-1]['end']<'2019-01-01': continue
    leg[b]=dict(name=p['name'].get('official_full') or (p['name']['first']+' '+p['name']['last']), fec=set(p['id'].get('fec',[])), first=int(terms[0]['start'][:4]), terms=terms)
cand2bio={}
for b,l in leg.items():
    for f in l['fec']: cand2bio[f]=b
def in_cycle(b, cyc):
    y0,y1=CYCLES[cyc]
    for t in leg[b]['terms']:
        if int(t['start'][:4])<=y1 and int(t['end'][:4])>=y0 and int(t['end'][:4])>y0-1:
            # ensure the term actually covers part of the cycle window
            return t
    return None
def cham_party(b, cyc):
    t=in_cycle(b, cyc)
    if not t: return None
    return ('house' if t['type']=='rep' else 'senate', t['party'])
# PAC giving index: pac -> bioguide -> cycle -> list of (dt, amt, tp, sub, other)
give=collections.defaultdict(lambda: collections.defaultdict(lambda: collections.defaultdict(list)))
for pac, trs in pas2.items():
    for cyc,tp,dt,amt,cand,other,sub,amnd in trs:
        b=cand2bio.get(cand)
        if not b: continue
        give[pac][b][cyc].append((dt,amt,tp,sub,other))
active_cache={}
def active(pac,cyc):
    k=(pac,cyc)
    if k not in active_cache:
        active_cache[k]=any(x[0]==cyc and x[1] in ('24K','24Z') and x[3]>0 for x in pas2.get(pac,[]))
    return active_cache[k]
def direct(pac,b,cyc):
    # all direct-contribution rows including refunds/voids (negative amounts); callers sum them
    rows=[x for x in give.get(pac,{}).get(b,{}).get(cyc,[]) if x[2] in ('24K','24Z')]
    return rows if sum(x[1] for x in rows)>0 else []
# lobbyist -> filings
filings_by_person=collections.defaultdict(list)
for r in rows:
    filings_by_person[r['lobbyist_name'].strip().lower()].append(r)
# exposure: (pac, member) -> info
exposure={}
pac_sponsor_clients=collections.defaultdict(set)
exposed_members_by_pac=collections.defaultdict(set)
n_people_with_pacclient=0; n_links=0
for pk,p in people.items():
    mlinks=[l for l in p['links'] if l['otype']=='member' and l.get('bioguide') and l['key']!='self']
    if not mlinks: continue
    pacs_here=set()
    for r in filings_by_person[pk]:
        if r['filing_year']<2023: continue
        cp=cpacs.get(str(r['client_id']))
        if not cp: continue
        if EXACT_ONLY and not cp['method'].startswith('exact'): continue
        for pac in cp['pacs']:
            if pac not in pas2 and pac not in cm: continue
            pacs_here.add(pac)
            for l in mlinks:
                b=l['bioguide']
                if b not in leg: continue
                key=(pac,b)
                e=exposure.setdefault(key, dict(pac=pac, member=b, first_year=9999, lobbyists=set(), roles=set(), clients=set(), registrants=set(), filings=[]))
                e['first_year']=min(e['first_year'], r['filing_year'])
                e['lobbyists'].add(p['name']); e['roles'].add(l['role']); e['clients'].add(r['client_name'].strip()); e['registrants'].add(r['registrant_name'].strip())
                e['filings'].append((r['filing_year'], r['filing_period'], r['filing_type'], r['filing_uuid'], r['filing_document_url'], r['client_name'].strip(), r['registrant_name'].strip(), p['name'], l['role'], l['seg'][:160]))
                exposed_members_by_pac[pac].add(b)
                n_links+=1
    if pacs_here: n_people_with_pacclient+=1
print('people with resolved member link and a PAC-matched client:', n_people_with_pacclient, file=sys.stderr)
print('exposed (PAC, member) pairs:', len(exposure), 'PACs:', len(exposed_members_by_pac), file=sys.stderr)
def tier_of(roles):
    return min((TIER[r] for r in roles), key=lambda t: TIER_RANK[t])
def ztest(g1,n1,g2,n2):
    if min(n1,n2)==0: return None
    p1,p2=g1/n1,g2/n2; p=(g1+g2)/(n1+n2)
    se=math.sqrt(p*(1-p)*(1/n1+1/n2)) if 0<p<1 else 0
    return (p1-p2)/se if se else None
results={}
def run(cyc, filt=lambda e,t: True, label='all', members_for_baseline=None):
    exp_pairs=[]; base_pairs=set()
    for (pac,b),e in exposure.items():
        t=tier_of(e['roles'])
        if not filt(e,t): continue
        cp=cham_party(b,cyc)
        if not cp: continue
        if e['first_year']>CYCLES[cyc][1]: continue   # hire after the cycle: not exposed yet
        if not active(pac,cyc): continue
        d=direct(pac,b,cyc); amt=sum(x[1] for x in d)
        exp_pairs.append((pac,b,amt,len(d)>0,t))
        # comparison set: same chamber & party, first-term within +-6 years, in Congress, not exposed to this PAC
        ch,pa=cp; f0=leg[b]['first']
        for b2 in leg:
            if b2==b or b2 in exposed_members_by_pac[pac]: continue
            cp2=cham_party(b2,cyc)
            if not cp2 or cp2!=(ch,pa): continue
            if abs(leg[b2]['first']-f0)>6: continue
            base_pairs.add((pac,b2))
    bp=[]
    for pac,b2 in base_pairs:
        d=direct(pac,b2,cyc); bp.append((pac,b2,sum(x[1] for x in d),len(d)>0))
    ne=len(exp_pairs); ge=sum(1 for x in exp_pairs if x[3]); nb=len(bp); gb=sum(1 for x in bp if x[3])
    ea=[x[2] for x in exp_pairs if x[3]]; ba=[x[2] for x in bp if x[3]]
    r=dict(cycle=cyc,label=label,exposed_pairs=ne,exposed_gave=ge,exposed_rate=ge/ne if ne else None,exposed_total=sum(x[2] for x in exp_pairs),exposed_median_given=statistics.median(ea) if ea else None,exposed_mean_per_pair=(sum(x[2] for x in exp_pairs)/ne) if ne else None,
           baseline_pairs=nb,baseline_gave=gb,baseline_rate=gb/nb if nb else None,baseline_total=sum(x[2] for x in bp),baseline_median_given=statistics.median(ba) if ba else None,baseline_mean_per_pair=(sum(x[2] for x in bp)/nb) if nb else None,
           z=ztest(ge,ne,gb,nb), pacs=len({x[0] for x in exp_pairs}), members=len({x[1] for x in exp_pairs}))
    results[(cyc,label)]=r
    print(f"{cyc} {label:22s} exposed {ge}/{ne} = {r['exposed_rate'] and round(r['exposed_rate']*100,1)}%  mean ${r['exposed_mean_per_pair'] and round(r['exposed_mean_per_pair'])}  med-given ${r['exposed_median_given']} | baseline {gb}/{nb} = {r['baseline_rate'] and round(r['baseline_rate']*100,1)}% mean ${r['baseline_mean_per_pair'] and round(r['baseline_mean_per_pair'])} med-given ${r['baseline_median_given']} | z={r['z'] and round(r['z'],2)}")
    return exp_pairs, bp
for cyc in ('24','26','22'):
    run(cyc)
    for tier in ('senior','mid','junior'):
        run(cyc, lambda e,t,tier=tier: t==tier, label='tier='+tier)
    for ch in ('house','senate'):
        run(cyc, lambda e,t,ch=ch: cham_party(e['member'],cyc) and cham_party(e['member'],cyc)[0]==ch, label='chamber='+ch)
    run(cyc, lambda e,t: 'cos' in e['roles'] or 'dcos' in e['roles'], label='role=chief of staff')
    run(cyc, lambda e,t: 'ld' in e['roles'], label='role=leg director')
# pre-hire continuity: of exposed pairs (first exposure 2023-2024) that gave in 2024, how many also gave in 2022?
cont=collections.Counter()
for (pac,b),e in exposure.items():
    if e['first_year']>2024: continue
    if not in_cycle(b,'24') or not in_cycle(b,'22'): continue
    if not (active(pac,'24') and active(pac,'22')): continue
    g24=bool(direct(pac,b,'24')); g22=bool(direct(pac,b,'22'))
    cont[(g22,g24)]+=1
print('continuity (gave22, gave24):', dict(cont), file=sys.stderr)
# save
json.dump({'results':[{**{'key':f'{k[0]}|{k[1]}'}, **v} for k,v in results.items()], 'continuity':{f'{a}|{b}':n for (a,b),n in cont.items()},
           'n_pairs':len(exposure),'n_pacs':len(exposed_members_by_pac),'n_people':n_people_with_pacclient},
          open('data/compare_%s.json' % ('exact' if EXACT_ONLY else 'fuzzy'),'w'))
# cases: top pairs by 2024+2026 direct giving
cases=[]
for (pac,b),e in exposure.items():
    amt=sum(x[1] for x in direct(pac,b,'24')+direct(pac,b,'26'))
    pre=sum(x[1] for x in direct(pac,b,'22'))
    if amt>0:
        cases.append(dict(pac=pac, pac_name=cm.get(pac,{}).get('name'), member=b, member_name=leg[b]['name'], amount_24_26=amt, amount_22=pre, first_exposure=e['first_year'], tier=tier_of(e['roles']), roles=sorted(e['roles']), lobbyists=sorted(e['lobbyists']), clients=sorted(e['clients']), registrants=sorted(e['registrants']),
            gifts=sorted([dict(cycle=c,date=x[0],amount=x[1],type=x[2],sub_id=x[3],recipient_cmte=x[4]) for c in ('22','24','26') for x in direct(pac,b,c)], key=lambda g:(g['date'][4:]+g['date'][:4])),
            filings=sorted(set(e['filings']))))
cases.sort(key=lambda c:-c['amount_24_26'])
json.dump(cases[:150], open('data/cases_%s.json' % ('exact' if EXACT_ONLY else 'fuzzy'),'w'), indent=1)
print('cases with giving:', len(cases), 'of', len(exposure), file=sys.stderr)
for c in cases[:25]:
    print(c['amount_24_26'], c['amount_22'], c['pac'], c['pac_name'][:40], '->', c['member_name'], '|', c['tier'], c['roles'], c['lobbyists'][:2], c['first_exposure'])

# ---- committee-matched baseline (current rosters; 119th Congress) ----
cmem=json.load(open('legislators/committee-membership-current.json'))
member_coms=collections.defaultdict(set)
for code,lst in cmem.items():
    parent=code[:4]
    for m in lst: member_coms[m['bioguide']].add(parent)
def run_cm(cyc, filt=lambda e,t: True, label='all'):
    exp_pairs=[]; base_pairs=set()
    for (pac,b),e in exposure.items():
        t=tier_of(e['roles'])
        if not filt(e,t): continue
        cp=cham_party(b,cyc)
        if not cp or e['first_year']>CYCLES[cyc][1]: continue
        if not member_coms.get(b) or not active(pac,cyc): continue
        d=direct(pac,b,cyc); exp_pairs.append((pac,b,sum(x[1] for x in d),len(d)>0,t))
        ch,pa=cp; f0=leg[b]['first']
        for b2 in leg:
            if b2==b or b2 in exposed_members_by_pac[pac]: continue
            cp2=cham_party(b2,cyc)
            if not cp2 or cp2!=(ch,pa) or abs(leg[b2]['first']-f0)>6: continue
            if not (member_coms.get(b2,set()) & member_coms[b]): continue
            base_pairs.add((pac,b2))
    bp=[(pac,b2,sum(x[1] for x in direct(pac,b2,cyc)),bool(direct(pac,b2,cyc))) for pac,b2 in base_pairs]
    ne=len(exp_pairs); ge=sum(1 for x in exp_pairs if x[3]); nb=len(bp); gb=sum(1 for x in bp if x[3])
    ea=[x[2] for x in exp_pairs if x[3]]; ba=[x[2] for x in bp if x[3]]
    r=dict(cycle=cyc,label='cm:'+label,exposed_pairs=ne,exposed_gave=ge,exposed_rate=ge/ne if ne else None,exposed_mean_per_pair=sum(x[2] for x in exp_pairs)/ne if ne else None,exposed_median_given=statistics.median(ea) if ea else None,
           baseline_pairs=nb,baseline_gave=gb,baseline_rate=gb/nb if nb else None,baseline_mean_per_pair=sum(x[2] for x in bp)/nb if nb else None,baseline_median_given=statistics.median(ba) if ba else None,z=ztest(ge,ne,gb,nb))
    results[(cyc,'cm:'+label)]=r
    print(f"{cyc} cm:{label:19s} exposed {ge}/{ne} = {round(r['exposed_rate']*100,1) if ne else None}% mean ${round(r['exposed_mean_per_pair']) if ne else None} | committee-matched baseline {gb}/{nb} = {round(r['baseline_rate']*100,1) if nb else None}% mean ${round(r['baseline_mean_per_pair']) if nb else None} | z={r['z'] and round(r['z'],2)}")
for cyc in ('26','24'):
    run_cm(cyc)
    for tier in ('senior','mid','junior'): run_cm(cyc, lambda e,t,tier=tier: t==tier, label='tier='+tier)
    for ch in ('house','senate'): run_cm(cyc, lambda e,t,ch=ch: (cham_party(e['member'],cyc) or ('',''))[0]==ch, label='chamber='+ch)

# ---- committee-staffer variant: former committee staff -> PAC giving to that committee's current members ----
code_of={}  # committee key -> thomas id
for pk,p in people.items():
    for l in p['links']:
        if l['otype']=='committee' and l.get('committee_code'): code_of[l['committee_code']]=l['committee_code'][:4].upper()
com_exposure={}   # (pac, THOMAS) -> info
for pk,p in people.items():
    clinks=[l for l in p['links'] if l['otype']=='committee' and l.get('committee_code')]
    if not clinks: continue
    for r in filings_by_person[pk]:
        if r['filing_year']<2023: continue
        cp=cpacs.get(str(r['client_id']))
        if not cp or (EXACT_ONLY and not cp['method'].startswith('exact')): continue
        for pac in cp['pacs']:
            if pac not in pas2 and pac not in cm: continue
            for l in clinks:
                code=l['committee_code'][:4].upper()
                if code not in cmem: continue
                e=com_exposure.setdefault((pac,code), dict(first_year=9999, roles=set(), lobbyists=set(), clients=set()))
                e['first_year']=min(e['first_year'], r['filing_year']); e['roles'].add(l['role']); e['lobbyists'].add(p['name']); e['clients'].add(r['client_name'].strip())
print('committee exposures (PAC, committee):', len(com_exposure), file=sys.stderr)
all_client_pacs=set()
for k,v in cpacs.items():
    if EXACT_ONLY and not v['method'].startswith('exact'): continue
    all_client_pacs|=set(v['pacs'])
def run_com(cyc):
    # exposed: PAC with a former staffer of committee K -> giving to K's members (current roster); baseline: other client PACs (no former-K staffer) -> K's members
    ge=ne=gb=nb=0; ea=0; ba=0
    percom=collections.defaultdict(lambda: [0,0,0,0])
    exposed_by_com=collections.defaultdict(set)
    for (pac,code),e in com_exposure.items():
        if e['first_year']>CYCLES[cyc][1] or not active(pac,cyc): continue
        exposed_by_com[code].add(pac)
    for code,lst in cmem.items():
        if len(code)!=4: continue
        members=[m['bioguide'] for m in lst if m['bioguide'] in leg and in_cycle(m['bioguide'],cyc)]
        if not members: continue
        exp=exposed_by_com.get(code,set())
        for pac in exp:
            for b in members:
                d=direct(pac,b,cyc); ne+=1; ge+=bool(d); ea+=sum(x[1] for x in d); percom[code][0]+=1; percom[code][1]+=bool(d)
        # baseline: client PACs that gave to anyone in this cycle and have no former-K staffer; cap to keep comparable: all such PACs
        for pac in all_client_pacs:
            if pac in exp or not active(pac,cyc): continue
            for b in members:
                d=direct(pac,b,cyc); nb+=1; gb+=bool(d); ba+=sum(x[1] for x in d); percom[code][2]+=1; percom[code][3]+=bool(d)
    r=dict(cycle=cyc,label='committee-staff',exposed_pairs=ne,exposed_gave=ge,exposed_rate=ge/ne if ne else None,exposed_mean_per_pair=ea/ne if ne else None,baseline_pairs=nb,baseline_gave=gb,baseline_rate=gb/nb if nb else None,baseline_mean_per_pair=ba/nb if nb else None,z=ztest(ge,ne,gb,nb),
           per_committee={c:dict(exposed_pairs=v[0],exposed_gave=v[1],baseline_pairs=v[2],baseline_gave=v[3]) for c,v in percom.items() if v[0]>=50})
    results[(cyc,'committee-staff')]=r
    print(f"{cyc} committee-staff: exposed {ge}/{ne} = {round(100*ge/ne,1) if ne else None}% mean ${round(ea/ne) if ne else None} | other client PACs {gb}/{nb} = {round(100*gb/nb,1) if nb else None}% mean ${round(ba/nb) if nb else None} | z={r['z'] and round(r['z'],2)}")
    top=sorted(((c,v) for c,v in percom.items() if v[0]>=50), key=lambda cv: -(cv[1][1]/cv[1][0]))
    for c,v in top[:12]: print('   ', c, f"exposed {v[1]}/{v[0]}={round(100*v[1]/v[0],1)}%  others {v[3]}/{v[2]}={round(100*v[3]/v[2],1) if v[2] else None}%")
for cyc in ('26','24'): run_com(cyc)
json.dump({'results':[{**{'key':f'{k[0]}|{k[1]}'}, **v} for k,v in results.items()], 'continuity':{f'{a}|{b}':n for (a,b),n in cont.items()},
           'n_pairs':len(exposure),'n_pacs':len(exposed_members_by_pac),'n_people':n_people_with_pacclient,'n_com_pairs':len(com_exposure)},
          open('data/compare_%s.json' % ('exact' if EXACT_ONLY else 'fuzzy'),'w'))
