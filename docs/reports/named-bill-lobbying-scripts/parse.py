import json,re
def load(path):
    t=open(path).read()
    for _ in range(3):
        try:
            o=json.loads(t)
        except Exception: break
        if isinstance(o,list) and o and isinstance(o[0],dict) and 'text' in o[0]: t=o[0]['text']
        elif isinstance(o,dict) and 'result' in o: t=o['result']
        else: break
    m=re.search(r'<untrusted-data-[0-9a-f-]+>\s*(\[.*\])\s*</untrusted-data',t,re.S)
    return json.loads(m.group(1))
