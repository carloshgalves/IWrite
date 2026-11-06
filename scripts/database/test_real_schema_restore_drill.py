import contextlib
import io
import subprocess
import unittest
from unittest.mock import patch

import real_schema_restore_drill as module


class FakeDocker:
    def call(self, *args, **kwargs):
        data = b'synthetic dump' if 'pg_dump' in args else b''
        return subprocess.CompletedProcess(args, 0, data, b'')


class FakeDrill:
    last = None
    def __init__(self):
        FakeDrill.last = self
        self.docker = FakeDocker()
        self.report = {}
        self.cleaned = False
        self.source_digests = 0
        self.mismatch = False
    def create(self, role): return role
    def cleanup(self): self.cleaned = True
    def sql(self, container, sql):
        value = b''
        if sql == module.DIGEST:
            if container == 'source':
                self.source_digests += 1
                value = b'before' if self.source_digests == 1 else b'after deletion'
            else:
                value = b'wrong' if self.mismatch else b'before'
        return subprocess.CompletedProcess([], 0, value, b'')


class FakeStore:
    def __init__(self, directory): pass
    def provenance(self): return {'version': 'synthetic'}
    def init(self): pass
    def backup(self, dump): pass
    def restore(self): return b'synthetic dump'


class RealSchemaDrillTests(unittest.TestCase):
    def exercise(self, flyway, mismatch=False):
        def create():
            drill = FakeDrill()
            drill.mismatch = mismatch
            return drill
        output = io.StringIO()
        with patch.object(module, 'Drill', side_effect=create), patch.object(module, 'EncryptedStore', FakeStore), \
             patch.object(module, 'flyway', side_effect=flyway), contextlib.redirect_stdout(output):
            try:
                module.run()
            finally:
                self.assertTrue(FakeDrill.last.cleaned)
        return output.getvalue()

    def test_success_executes_migration_validation_and_failure(self):
        calls = []
        self.exercise(lambda _d, _c, mode, _m: calls.append(mode))
        self.assertEqual(calls, ['migrate', 'validate', 'authorization', 'failure', 'validate', 'validate'])

    def test_restore_difference_fails_and_cleans(self):
        with self.assertRaisesRegex(module.DrillError, 'restored data differs'):
            self.exercise(lambda *_: None, mismatch=True)

    def test_flyway_failure_cleans(self):
        def flyway(_d, _c, mode, _m):
            if mode == 'failure': raise module.DrillError('incorrect failure')
        with self.assertRaisesRegex(module.DrillError, 'incorrect failure'):
            self.exercise(flyway)


if __name__ == '__main__':
    unittest.main()
