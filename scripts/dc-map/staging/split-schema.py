# scripts/dc-map/staging/split-schema.py
#
# Splits the one-row result of export-schema.sql into ordered SQL files
# for load-schema.sh. Accepts the Supabase SQL connector's saved output
# (JSON with the rows between untrusted-data tags) or a plain JSON array.
#
#   python3 -I scripts/dc-map/staging/split-schema.py <result-file> <out-dir>

import json
import os
import re
import sys

src, out_dir = sys.argv[1], sys.argv[2]
text = open(src).read()
try:
    text = json.loads(text)['result']
except (ValueError, KeyError, TypeError):
    pass
m = re.search(r'(\[\s*\{.*\}\s*\])', text, re.S)
row = json.loads(m.group(1))[0]

cons = (row['cons'] or '').split('\n')
views = re.split(r'\n(?=CREATE OR REPLACE VIEW )', row['views'] or '')
files = {
    '01_seqs.sql': row['seqs'] or '',
    '02_tables.sql': row['tables'],
    '03_constraints.sql': '\n'.join(c for c in cons if ' FOREIGN KEY ' not in c),
    '04_indexes.sql': row['idx'] or '',
    '05_foreign_keys.sql': '\n'.join(c for c in cons if ' FOREIGN KEY ' in c),
    '06_functions.sql': row['fns'],
    '07_views.sql': '\n'.join(v.rstrip().rstrip(';') + ';' for v in views if v.strip()),
    '08_triggers.sql': row['trgs'] or '',
    '09_rls.sql': row['rls'] or '',
    '10_policies.sql': row['pols'] or '',
    # Supabase's local defaults grant every table and function to these
    # roles; production does not, so start from nothing and apply
    # production's grants (PUBLIC included).
    '11_grants.sql': 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated, service_role;\n'
                     'REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated, service_role;\n'
                     + (row['grants'] or '') + '\n' + (row['fgrants'] or ''),
}
os.makedirs(out_dir, exist_ok=True)
for name, sql in files.items():
    with open(os.path.join(out_dir, name), 'w') as f:
        f.write(sql + '\n')
print(f"{row['tables'].count('CREATE TABLE')} tables written to {out_dir}")
