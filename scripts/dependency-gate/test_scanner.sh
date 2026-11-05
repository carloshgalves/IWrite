#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
for version in 1.2.8 0.0.8; do
  python3 - "$work/package-lock.json" "$version" <<'PY'
import json,sys
path,version=sys.argv[1:]
json.dump({'name':'gate-fixture','version':'1.0.0','lockfileVersion':3,'requires':True,
 'packages':{'':{'name':'gate-fixture','version':'1.0.0','dependencies':{'minimist':version}},
 'node_modules/minimist':{'version':version,'resolved':f'https://registry.npmjs.org/minimist/-/minimist-{version}.tgz'}}},open(path,'w'))
PY
  trivy fs --quiet --include-dev-deps --format cyclonedx --output "$work/$version.cdx.json" --skip-db-update --skip-java-db-update --ignorefile '' "$work/package-lock.json"
  trivy sbom --quiet --skip-db-update --skip-java-db-update --ignorefile '' -f json -o "$work/$version.report.json" "$work/$version.cdx.json"
done
PYTHONPATH="$(cd "$(dirname "$0")" && pwd)" python3 - "$work" <<'PY'
import pathlib,sys
from compare import load_inventory,compare
p=pathlib.Path(sys.argv[1])
def read(v): return load_inventory(p / f'{v}.cdx.json',p / f'{v}.report.json','npm')
clean=read('1.2.8'); vulnerable=read('0.0.8')
assert not compare(clean,clean)['critical_introduced_or_escalated']
assert any(v['vulnerability']=='CVE-2021-44906' for v in compare(clean,vulnerable)['critical_introduced_or_escalated'])
print('PASS Trivy detects introduced CVE-2021-44906; clean control passes')
PY
