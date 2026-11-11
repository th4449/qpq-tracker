import csv, json, collections, sys
# pas2: committee-to-candidate transactions. Keep candidate-directed types.
KEEP={'24K','24Z','24E','24A','24C','24F','24N'}
out={}
for cyc in ('22','24','26'):
    n=0
    with open(f'fec/pas2{cyc}/itpas2.txt', encoding='latin-1') as f:
        for line in f:
            p=line.rstrip('\n').split('|')
            if len(p)<22: continue
            cmte, tp, dt, amt, other, cand, memo, sub = p[0], p[5], p[13], p[14], p[15], p[16], p[19], p[21]
            if tp not in KEEP or not cand: continue
            if memo=='X': continue
            try: amt=float(amt)
            except: continue
            out.setdefault(cmte, []).append((cyc, tp, dt, amt, cand, other, sub, p[1]))
            n+=1
    print(cyc, n, file=sys.stderr)
json.dump(out, open('data/pas2.json','w'))
# committee master
cm={}
for cyc in ('22','24','26'):
    with open(f'fec/cm{cyc}/cm.txt', encoding='latin-1') as f:
        for line in f:
            p=line.rstrip('\n').split('|')
            if len(p)<15: continue
            cm[p[0]]=dict(name=p[1], dsgn=p[8], tp=p[9], party=p[10], org_tp=p[12], connected=p[13], cand=p[14], cyc=cyc)
json.dump(cm, open('data/cm.json','w'))
print('cm', len(cm), 'pacs with pas2', len(out), file=sys.stderr)
