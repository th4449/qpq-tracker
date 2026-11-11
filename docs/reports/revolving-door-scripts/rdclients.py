import json, re, collections, sys
rows=json.load(open('data/positions.json'))
cm=json.load(open('data/cm.json'))
SUFFIX=r"\b(INC|INCORPORATED|CORP|CORPORATION|LLC|L\.L\.C|LLP|LP|L\.P|CO|COMPANY|COMPANIES|LTD|LIMITED|PLC|THE|OF|AND|NA|N\.A|SA|S\.A|GMBH|PTY|PTE)\b"
PACWORDS=r"\b(POLITICAL ACTION COMMITTEE|POLITICAL ACTION|PAC|FEDERAL PAC|FEDERAL|EMPLOYEES?|EMPLOYEE|GOOD GOVERNMENT (FUND|COMMITTEE)|COMMITTEE|CITIZENSHIP|VOLUNTARY|POLITICAL|ACTION|FUND|PROGRAM|FOR (A )?(BETTER|RESPONSIBLE|GOOD) GOVERNMENT|CIVIC|BETTER GOVERNMENT|POLITICAL INVOLVEMENT|RESPONSIBLE GOVERNMENT|GOVERNMENT|STATE AND FEDERAL|NATIONAL|ASSOCIATES|AND ITS AFFILIATES|AFFILIATES|SUBSIDIARIES|ITS)\b"
def norm(s):
    s=(s or '').upper()
    s=re.sub(r"\(.*?\)", " ", s)
    s=s.replace('&',' AND ').replace('/', ' ')
    s=re.sub(r"[^A-Z0-9 ]", " ", s)
    s=re.sub(SUFFIX, " ", s)
    s=re.sub(r"\s+", " ", s).strip()
    return s
def normpac(s):
    s=norm(s)
    s=re.sub(PACWORDS, " ", s)
    s=re.sub(r"\s+", " ", s).strip()
    return s
# index committees: regular PACs only (not candidate/party/super PAC)
by_conn=collections.defaultdict(set); by_pacname=collections.defaultdict(set)
pacs={}
for cid,c in cm.items():
    if c['tp'] not in ('Q','N'): continue        # qualified / non-qualified PACs
    if c['dsgn'] in ('P','A','J','D'): continue  # principal/authorized/joint fundraising/leadership
    if c['cand']: continue                        # candidate-sponsored
    pacs[cid]=c
    cn=norm(c['connected']); pn=normpac(c['name'])
    if cn and len(cn)>=4: by_conn[cn].add(cid)
    if pn and len(pn)>=4: by_pacname[pn].add(cid)
print('candidate PACs', len(pacs), file=sys.stderr)
clients={}
def client_label(name):
    m=re.search(r"\b(?:ON BEHALF OF|O/B/O|OBO)\s+(.+)$", name, re.I)
    return m.group(1).strip() if m else name
for r in rows:
    k=(r['client_id'], client_label(r['client_name'].strip()))
    clients.setdefault(k, 0); clients[k]+=1
print('distinct clients', len(clients), file=sys.stderr)
firsttok=collections.Counter()
for cid,c in pacs.items():
    cn=norm(c['connected']); pn=normpac(c['name'])
    for s in (cn,pn):
        if s: firsttok[s.split()[0]]+=1
GENERIC={'AMERICAN','NATIONAL','ASSOCIATION','SOCIETY','COUNCIL','ALLIANCE','COALITION','INSTITUTE','FOUNDATION','UNITED','GLOBAL','ENERGY','HEALTH','SERVICES','SYSTEMS','TECHNOLOGIES','TECHNOLOGY','PARTNERS','CAPITAL','FINANCIAL','INDUSTRIES','MEDICAL','SOLUTIONS','RESOURCES','POWER','AMERICANS','CENTER','FEDERATION'}
def sig_tokens(n): return [t for t in n.split() if t not in GENERIC and len(t)>2]
match={}
how=collections.Counter()
for (cid_l, name), n in clients.items():
    cn=norm(name)
    found=set(); method=None
    if cn in by_conn: found|=by_conn[cn]; method='exact_connected'
    if cn in by_pacname: found|=by_pacname[cn]; method=method or 'exact_pacname'
    if not found and len(sig_tokens(cn))>=1:
        # prefix / containment with token boundaries
        for idx,label in ((by_conn,'prefix_connected'),(by_pacname,'prefix_pacname')):
            for key,ids in idx.items():
                if key.startswith(cn+' ') or cn.startswith(key+' '):
                    short = key if len(key)<len(cn) else cn
                    st=sig_tokens(short)
                    ok = (len(st)>=2 and len(short)>=8) or (len(st)==1 and len(st[0])>=6 and firsttok[st[0]]<=2 and short.split()[0]==st[0])
                    if ok: found|=ids; method=method or label
            if found: break
    if found:
        match[str(cid_l)]={'client_name': name, 'pacs': sorted(found), 'method': method}
        how[method]+=1
    else: how['none']+=1
print(how, file=sys.stderr)
json.dump(match, open('data/client_pacs.json','w'))
