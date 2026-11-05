import copy
import json
import tempfile
import unittest
from pathlib import Path
from compare import compare, load_inventory


def fixture(purl, severity=None):
    bom = {'bomFormat': 'CycloneDX', 'components': [{'type': 'library', 'purl': purl}]}
    result = {'Type': 'npm', 'Packages': [{'Identifier': {'PURL': purl}}]}
    if severity:
        result['Vulnerabilities'] = [{'PkgIdentifier': {'PURL': purl}, 'VulnerabilityID': 'CVE-SYNTHETIC', 'Severity': severity}]
    return bom, {'SchemaVersion': 2, 'Results': [result]}


class GateTest(unittest.TestCase):
    def load(self, bom, report):
        with tempfile.TemporaryDirectory() as tmp:
            b, r = Path(tmp)/'bom', Path(tmp)/'report'
            b.write_text(json.dumps(bom)); r.write_text(json.dumps(report))
            return load_inventory(b, r, 'npm')

    def test_introduced_critical_and_upgrade_blocked(self):
        old = self.load(*fixture('pkg:npm/test@1.0'))
        new = self.load(*fixture('pkg:npm/test@2.0', 'CRITICAL'))
        self.assertEqual(len(compare(old, new)['critical_introduced_or_escalated']), 1)

    def test_existing_and_clean_pass_but_existing_visible(self):
        current = self.load(*fixture('pkg:npm/test@1.0', 'CRITICAL'))
        result = compare(current, current)
        self.assertFalse(result['critical_introduced_or_escalated'])
        self.assertEqual(result['head_critical_count'], 1)
        clean = self.load(*fixture('pkg:npm/test@2.0'))
        self.assertFalse(compare(current, clean)['critical_introduced_or_escalated'])

    def test_production_promotion_fails_despite_existing_dev_finding(self):
        vulnerable = self.load(*fixture('pkg:npm/test@1.0', 'CRITICAL'))
        other = self.load(*fixture('pkg:npm/other@1.0'))
        self.assertFalse(compare(vulnerable, vulnerable)['critical_introduced_or_escalated'])
        self.assertTrue(compare(other, vulnerable)['critical_introduced_or_escalated'])

    def test_maven_sbom_is_compared(self):
        purl = 'pkg:maven/example/library@2.0?type=jar'
        bom, report = fixture(purl, 'CRITICAL')
        report['Results'][0]['Type'] = 'jar'
        with tempfile.TemporaryDirectory() as tmp:
            b, r = Path(tmp)/'bom', Path(tmp)/'report'
            b.write_text(json.dumps(bom)); r.write_text(json.dumps(report))
            scanned = load_inventory(b, r, 'maven')
        self.assertTrue(compare((set(), {}), scanned)['critical_introduced_or_escalated'])

    def test_severity_escalation_blocked(self):
        a = self.load(*fixture('pkg:npm/test@1.0', 'HIGH'))
        b = self.load(*fixture('pkg:npm/test@1.0', 'CRITICAL'))
        self.assertTrue(compare(a, b)['critical_introduced_or_escalated'])

    def test_missing_package_invalid_scan_or_severity_fails(self):
        bom, report = fixture('pkg:npm/test@1.0', 'CRITICAL')
        for mutate in ('missing', 'empty', 'severity'):
            bad = copy.deepcopy(report)
            if mutate == 'missing': bad['Results'][0]['Packages'] = []
            if mutate == 'empty': bad['Results'] = []
            if mutate == 'severity': del bad['Results'][0]['Vulnerabilities'][0]['Severity']
            with self.subTest(mutate=mutate), self.assertRaises(ValueError): self.load(bom, bad)

if __name__ == '__main__': unittest.main()
