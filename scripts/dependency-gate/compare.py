#!/usr/bin/env python3
"""Fail closed on incomplete SBOM/Trivy input and newly critical findings."""
import json
import pathlib
import sys


def load_inventory(bom_path, report_path, ecosystem):
    bom = json.loads(pathlib.Path(bom_path).read_text())
    report = json.loads(pathlib.Path(report_path).read_text())
    if bom.get('bomFormat') != 'CycloneDX' or report.get('SchemaVersion') != 2:
        raise ValueError('invalid SBOM or Trivy report schema')
    prefix = 'pkg:maven/' if ecosystem == 'maven' else 'pkg:npm/'
    components = [c for c in bom.get('components', []) if c.get('type') == 'library']
    inventory = set()
    for component in components:
        purl = component.get('purl', '')
        if not purl.startswith(prefix) or '@' not in purl:
            raise ValueError('component missing ecosystem or version PURL')
        inventory.add(purl)
    if not inventory:
        raise ValueError('empty inventory')
    kind = 'jar' if ecosystem == 'maven' else 'npm'
    results = [x for x in report.get('Results', []) if x.get('Type') == kind]
    if not results:
        raise ValueError('missing scanner result')
    packages = set()
    findings = {}
    for result in results:
        for package in result.get('Packages', []):
            purl = package.get('Identifier', {}).get('PURL')
            if purl:
                packages.add(purl)
        for finding in result.get('Vulnerabilities', []):
            purl = finding.get('PkgIdentifier', {}).get('PURL')
            vuln = finding.get('VulnerabilityID')
            severity = finding.get('Severity')
            if not purl or not vuln or severity not in {'UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'}:
                raise ValueError('incomplete vulnerability finding')
            previous = findings.get((purl, vuln))
            rank = {'UNKNOWN': 0, 'LOW': 1, 'MEDIUM': 2, 'HIGH': 3, 'CRITICAL': 4}
            if previous is None or rank[severity] > rank[previous]:
                findings[(purl, vuln)] = severity
    if not inventory <= packages:
        raise ValueError(f'{ecosystem}: scanner omitted {len(inventory - packages)} SBOM components')
    if any(purl not in packages for purl, _ in findings):
        raise ValueError('finding is not associated with a scanned package')
    return inventory, findings


def compare(base, head):
    base_pkgs, base_findings = base
    head_pkgs, head_findings = head
    introduced = sorted((purl, vuln) for (purl, vuln), severity in head_findings.items()
                        if severity == 'CRITICAL' and base_findings.get((purl, vuln)) != 'CRITICAL')
    return {'added': sorted(head_pkgs - base_pkgs), 'removed': sorted(base_pkgs - head_pkgs),
            'critical_introduced_or_escalated': [dict(purl=p, vulnerability=v) for p, v in introduced],
            'existing_critical_count': sum(s == 'CRITICAL' for s in base_findings.values()),
            'head_critical_count': sum(s == 'CRITICAL' for s in head_findings.values())}


def main(root):
    root = pathlib.Path(root)
    results = {}
    for variant in ('maven', 'maven-production', 'npm', 'npm-production'):
        ecosystem = variant.split('-')[0]
        inputs = [load_inventory(root / side / (variant + '.cdx.json'),
                                 root / side / (variant + '.report.json'), ecosystem)
                  for side in ('base', 'head')]
        results[variant] = compare(*inputs)
    (root / 'comparison.json').write_text(json.dumps(results, indent=2) + '\n')
    print(json.dumps(results, indent=2))
    return int(any(v['critical_introduced_or_escalated'] for v in results.values()))

if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1]))
    except (IndexError, OSError, ValueError, TypeError, KeyError, json.JSONDecodeError) as exc:
        print(f'dependency gate: analysis incomplete: {exc}', file=sys.stderr)
        sys.exit(2)
