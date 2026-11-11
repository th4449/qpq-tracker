import sys, json, re, collections, unicodedata
sys.path.insert(0, ".")
import rdparse
def na(s): return unicodedata.normalize('NFKD', s or '').encode('ascii','ignore').decode().lower()
cur=json.load(open('legislators/legislators-current.json')); hist=json.load(open('legislators/legislators-historical.json'))
legs=[]
for p in cur+hist:
    terms=p['terms']
    if terms[-1]['end'] < '1990-01-01': continue
    last=na(p['name']['last']).replace('-', ' ').replace("'", '')
    first=na(p['name'].get('first','')); nick=na(p['name'].get('nickname','')); middle=na(p['name'].get('middle',''))
    off=na(p['name'].get('official_full','')).split()
    firsts={first, nick, (off[0] if off else ''), middle}
    firsts={f for f in firsts if f}
    legs.append(dict(bioguide=p['id']['bioguide'], fec=p['id'].get('fec',[]), last=last, firsts=firsts, full=p['name'].get('official_full') or (p['name']['first']+' '+p['name']['last']),
        terms=[(t['type'], int(t['start'][:4]), int(t['end'][:4]), t.get('state'), t.get('party')) for t in terms]))
by_last=collections.defaultdict(list)
for l in legs:
    by_last[l['last']].append(l)
    toks=l['last'].split()
    if len(toks)>1:
        for t in toks: by_last[t].append(l)
def served(l, y0, y1, chamber=None):
    for typ,s,e,st,pa in l['terms']:
        if chamber and ((chamber=='house' and typ!='rep') or (chamber=='senate' and typ!='sen')): continue
        if s<=y1 and e>=y0: return True
    return False
def resolve_member(name, chamber, y0, y1, first_filing_year, state=None):
    n=na(name).replace('-', ' ').replace("'", '').replace('.', ' ')
    toks=[t for t in n.split() if t]
    if not toks: return None, 'empty'
    # compound last names
    cands=[]
    for k in (2,1):
        if len(toks)>=k:
            key=' '.join(toks[-k:])
            if key in by_last: cands=list(by_last[key]); break
    if not cands: return None, 'no_such_name'
    given=[t for t in toks[:-1] if t not in ('de','la','van','von','del','jr','sr','ii','iii')]
    # chamber filter
    if chamber:
        c2=[l for l in cands if any((t[0]=='rep' and chamber=='house') or (t[0]=='sen' and chamber=='senate') for t in l['terms'])]
        if c2: cands=c2
    # first name / initial filter
    if given:
        g=given[0]
        c2=[l for l in cands if any(f==g or (len(g)==1 and f.startswith(g)) or (len(g)>1 and f.startswith(g)) for f in l['firsts'])]
        if c2: cands=c2
        elif len(cands)>1: return None, 'first_name_mismatch'
    if state and len(cands)>1:
        c2=[l for l in cands if any(t[3]==state for t in l['terms'])]
        if c2: cands=c2
    # service window
    lo,hi=(y0,y1) if y0 else (first_filing_year-25, first_filing_year)
    c2=[l for l in cands if served(l, lo, hi, chamber)]
    if not c2:
        c2=[l for l in cands if served(l, first_filing_year-35, first_filing_year, chamber)]
        if not c2: return None, 'no_service_in_window'
    cands=c2
    if len(cands)==1: return cands[0], 'ok'
    # prefer most recent service
    cands.sort(key=lambda l: max(t[2] for t in l['terms']), reverse=True)
    if max(t[2] for t in cands[0]['terms']) - max(t[2] for t in cands[1]['terms']) >= 12 and not given:
        return cands[0], 'ok_recent'
    return None, 'ambiguous:'+','.join(l['bioguide'] for l in cands[:4])

coms=json.load(open('data/committees.json'))
code2ent={e['external_ids'].get('congress_committee_system_code'): e for e in coms if e['external_ids'].get('congress_committee_system_code')}
name2ent={e['name']: e for e in coms}
CMAP={
 ('house','appropriations'):'hsap00',('house','armed_services'):'hsas00',('house','agriculture'):'hsag00',('house','budget'):'hsbu00',('house','judiciary'):'hsju00',('house','rules'):'hsru00',('house','small_business'):'hssm00',('house','veterans'):'hsvr00',('house','intelligence'):'hlig00',('house','ethics'):'hsso00',('house','homeland_security'):'hshm00',('house','ways_means'):'hswm00',('house','energy_commerce'):'hsif00',('house','financial_services'):'hsba00',('house','natural_resources'):'hsii00',('house','transportation'):'hspw00',('house','oversight'):'hsgo00',('house','foreign_affairs'):'hsfa00',('house','education_workforce'):'hsed00',('house','science'):'hssy00',('house','house_administration'):'hsha00',
 ('senate','appropriations'):'ssap00',('senate','armed_services'):'ssas00',('senate','agriculture'):'ssaf00',('senate','budget'):'ssbu00',('senate','judiciary'):'ssju00',('senate','rules'):'ssra00',('senate','small_business'):'sssb00',('senate','veterans'):'ssva00',('senate','intelligence'):'slin00',('senate','ethics'):'slet00',('senate','homeland_security'):'ssga00',('senate','hsgac'):'ssga00',('senate','finance'):'ssfi00',('senate','help'):'sshr00',('senate','banking'):'ssbk00',('senate','commerce'):'sscm00',('senate','energy_natural_resources'):'sseg00',('senate','epw'):'ssev00',('senate','foreign_relations'):'ssfr00',('senate','indian_affairs'):'slia00',('senate','aging'):'spag00',
}
FALLBACK_NAMES={('house','armed_services'):'House Armed Services Committee',('house','agriculture'):'House Agriculture Committee',('house','energy_commerce'):'House Energy and Commerce Committee',('house','financial_services'):'House Financial Services Committee',('house','ways_means'):'House Ways and Means Committee',('senate','agriculture'):'Senate Agriculture Committee',('senate','armed_services'):'Senate Armed Services Committee',('senate','banking'):'Senate Banking Committee',('senate','commerce'):'Senate Commerce Committee',('senate','energy_natural_resources'):'Senate Energy Committee',('senate','epw'):'Senate Environment Committee',('senate','finance'):'Senate Finance Committee',('senate','help'):'Senate HELP Committee',('senate','budget'):'Senate Committee on the Budget',('senate','hsgac'):'Senate Committee on Homeland Security and Governmental Affairs',('senate','homeland_security'):'Senate Committee on Homeland Security and Governmental Affairs'}
CHAMBER_UNIQUE={'ways_means':'house','energy_commerce':'house','financial_services':'house','natural_resources':'house','transportation':'house','oversight':'house','foreign_affairs':'house','education_workforce':'house','science':'house','house_administration':'house','finance':'senate','help':'senate','banking':'senate','commerce':'senate','energy_natural_resources':'senate','epw':'senate','foreign_relations':'senate','hsgac':'senate','indian_affairs':'senate','aging':'senate'}
def resolve_committee(chamber, key):
    ch=chamber or CHAMBER_UNIQUE.get(key)
    if not ch: return None, None, 'chamber_unknown'
    code=CMAP.get((ch,key))
    if code and code in code2ent: return code2ent[code], code, 'ok'
    fb=FALLBACK_NAMES.get((ch,key))
    if fb and fb in name2ent: return name2ent[fb], code, 'ok_uncoded'
    return None, code, 'no_entity'

members=json.load(open('data/members.json'))
bio2ent={e['external_ids']['bioguide']: e for e in members}
people=json.load(open('data/parsed_people.json'))
stats=collections.Counter(); reasons=collections.Counter()
for pk,p in people.items():
    for l in p['links']:
        if l['otype']=='member' and l['key']!='self':
            stats['member_links']+=1
            sm=re.search(r"\((?:[RDI][-\u2013]\s?)?([A-Z]{2})(?:[-\u2013]\s?\d{1,2})?\)|\b([A-Z]{2})-\d{1,2}\b|\b([RDI])-([A-Z]{2})\b", l['seg'])
            st=(sm.group(1) or sm.group(2) or sm.group(4)) if sm else None
            leg,why=resolve_member(l['key'], l['chamber'], l['y0'], l['y1'], p['first_year'], st)
            if leg:
                stats['member_resolved_bioguide']+=1
                l['bioguide']=leg['bioguide']; l['member_name']=leg['full']; l['fec_ids']=leg['fec']
                l['member_terms']=leg['terms']
                ent=bio2ent.get(leg['bioguide'])
                if ent: l['entity_id']=ent['id']; stats['member_resolved_entity']+=1
            else:
                l['resolve_fail']=why; reasons[why.split(':')[0]]+=1
        elif l['otype']=='member' and l['key']=='self':
            stats['self_member_links']+=1
            leg,why=resolve_member(p['name'], l['chamber'], None, None, p['first_year'])
            if leg:
                l['bioguide']=leg['bioguide']; l['member_name']=leg['full']; l['fec_ids']=leg['fec']; l['member_terms']=leg['terms']; stats['self_resolved']+=1
                ent=bio2ent.get(leg['bioguide'])
                if ent: l['entity_id']=ent['id']
            else: l['resolve_fail']=why
        elif l['otype']=='committee':
            stats['committee_links']+=1
            ent,code,why=resolve_committee(l['chamber'], l['key'])
            if ent:
                stats['committee_resolved']+=1; l['entity_id']=ent['id']; l['committee_name']=ent['name']; l['committee_code']=code; l['committee_chamber']=l['chamber'] or CHAMBER_UNIQUE.get(l['key'])
            else:
                l['resolve_fail']=why; reasons['committee_'+why]+=1
json.dump(people, open('data/resolved_people.json','w'))
print(sorted(stats.items())); print(sorted(reasons.items()))
# people-level
pc=collections.Counter()
for pk,p in people.items():
    has=[l for l in p['links'] if l['otype'] in ('member','committee') and l['key']!='self']
    res=[l for l in has if l.get('bioguide') or l.get('committee_code') or l.get('entity_id')]
    if has: pc['people_with_cong_link']+=1
    if res: pc['people_with_resolved_link']+=1
    if any(l.get('bioguide') for l in has): pc['people_with_resolved_member']+=1
    if any(l.get('entity_id') and l['otype']=='member' for l in has): pc['people_with_member_entity']+=1
    if any(l.get('entity_id') and l['otype']=='committee' for l in has): pc['people_with_committee_entity']+=1
print(sorted(pc.items()))
