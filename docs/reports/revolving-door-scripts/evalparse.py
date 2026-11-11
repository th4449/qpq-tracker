import sys; sys.path.insert(0, ".")
import json, re, sys, importlib
import rdparse
importlib.reload(rdparse)
s=json.load(open('data/sample500.json'))
gold={}
for line in open('gold.txt'):
    i,rest=line.split(':',1); i=int(i)
    items=[]
    for it in rest.strip().split(';'):
        it=it.strip()
        if not it or it=='none': continue
        role,key=it.split('|',1)
        items.append((role,key))
    gold[i]=items

def gold_links(items):
    out=set()
    for role,key in items:
        if key.startswith('exec') or '|' in key: continue
        parts=key.split(':')
        if parts[0] in ('rep','sen','?') and len(parts)==2:
            if parts[1] in ('?','self'): 
                if parts[1]=='self': out.add((role,'member','self'))
                continue
            out.add((role,'member',parts[1]))
        elif parts[0] in ('house','senate','x') and len(parts)==2:
            if parts[1]=='?': continue
            out.add((role,'committee',parts[1]))
        # party/leadership/exec ignored
    return out

def parser_links(text, person=None):
    out=set()
    for l in rdparse.parse(text, person):
        if l['otype']=='member':
            out.add((l['role'],'member',l['key']))
        elif l['otype']=='committee':
            out.add((l['role'],'committee',l['key']))
    return out

def key_match(g, p):
    # g, p: (role, otype, key)
    if g[1]!=p[1]: return False
    if g[1]=='committee': return g[2]==p[2]
    if g[2]=='self' or p[2]=='self': return g[2]==p[2]
    pk=p[2].replace('-',' ').replace("'", ''); gk=g[2].replace('-',' ').replace("'", '')
    return pk==gk or pk.endswith(' '+gk) or pk.split()[-1]==gk.split()[-1]

def score(idx, with_role):
    tp=fp=fn=0; misses=[]; extras=[]
    for i in idx:
        G=gold_links(gold[i]); P=parser_links(s[i]["text"], s[i]["person"])
        if not with_role:
            G={(None,o,k) for r,o,k in G}; P={(None,o,k) for r,o,k in P}
        matchedP=set(); 
        for g in G:
            hit=None
            for p in P:
                if p in matchedP: continue
                if (not with_role or g[0]==p[0]) and key_match(g,p): hit=p; break
            if hit: tp+=1; matchedP.add(hit)
            else: fn+=1; misses.append((i,g))
        for p in P:
            if p not in matchedP: fp+=1; extras.append((i,p))
    pr=tp/(tp+fp) if tp+fp else 0; rc=tp/(tp+fn) if tp+fn else 0
    return pr,rc,tp,fp,fn,misses,extras

if __name__=='__main__':
    show=len(sys.argv)>1
    for name,idx in [('dev',range(0,250)),('test',range(250,500)),('all',range(500))]:
        for wr in (False,True):
            pr,rc,tp,fp,fn,m,e=score(idx,wr)
            print(f"{name:4s} {'role+office' if wr else 'office     '} P={pr:.3f} R={rc:.3f} tp={tp} fp={fp} fn={fn}")
    if show:
        pr,rc,tp,fp,fn,m,e=score(range(0,250) if sys.argv[1]=='dev' else range(500), True)
        print('--- misses'); 
        for x in m: print(x, '||', s[x[0]]['text'][:160])
        print('--- extras')
        for x in e: print(x, '||', s[x[0]]['text'][:160])
