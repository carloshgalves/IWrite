#!/usr/bin/env python3
"""Refuse npm scans that omit a resolved name/version from package-lock."""
import json
import sys
from urllib.parse import unquote

lock = json.load(open(sys.argv[1]))
bom = json.load(open(sys.argv[2]))
if lock.get('lockfileVersion') not in (2, 3) or not isinstance(lock.get('packages'), dict):
    raise SystemExit('unsupported npm lockfile')
expected = set()
for path, data in lock['packages'].items():
    if not path:
        continue
    if 'node_modules/' not in path or data.get('link') or not data.get('version'):
        raise SystemExit(f'unsupported npm dependency entry: {path}')
    name = data.get('name') or path.rsplit('node_modules/', 1)[-1]
    expected.add((name, data['version']))
actual = set()
for component in bom.get('components', []):
    if component.get('type') != 'library':
        continue
    purl = unquote(component.get('purl', '').split('?', 1)[0])
    if not purl.startswith('pkg:npm/') or '@' not in purl:
        raise SystemExit('invalid npm SBOM PURL')
    actual.add(tuple(purl.removeprefix('pkg:npm/').rsplit('@', 1)))
if not expected or expected != actual:
    raise SystemExit(f'npm inventory mismatch: missing={len(expected - actual)} extra={len(actual - expected)}')
print(f'npm lockfile inventory verified: {len(expected)} unique package versions')
