import unittest
import os
from pathlib import Path
import tempfile
import subprocess
import sys
import shutil
from encrypted_restore_drill import EncryptedStore, BackupError


class EncryptedStoreTests(unittest.TestCase):
    def test_missing_repository_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            store = EncryptedStore(Path(directory))
            with self.assertRaises(BackupError):
                store.restore()

    def test_cli_rejects_external_resources(self):
        script = Path(__file__).with_name('encrypted_restore_drill.py')
        for option in ('--url=postgres://existing', '--repository=/existing', '--volume=developer'):
            result = subprocess.run([sys.executable, str(script), option], capture_output=True)
            self.assertEqual(result.returncode, 2)


@unittest.skipUnless(shutil.which('restic'), 'restic required')
class RealResticTests(unittest.TestCase):
    def test_roundtrip_and_corruption_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            store = EncryptedStore(Path(directory))
            store.init()
            data = b'synthetic fixture only'
            store.backup(data)
            self.assertEqual(store.restore(), data)
            packs = list((store.repo / 'data').glob('*/*'))
            self.assertTrue(packs)
            for pack in packs:
                pack.chmod(0o600)
                pack.write_bytes(b'corrupt')
            with self.assertRaises(BackupError):
                store.restore()

    @unittest.skipIf(os.geteuid() == 0, 'root bypasses permission failure')
    def test_write_failure_on_read_only_repository(self):
        with tempfile.TemporaryDirectory() as directory:
            store = EncryptedStore(Path(directory))
            store.init()
            data_dir = store.repo / 'data'
            directories = [data_dir] + [p for p in data_dir.rglob('*') if p.is_dir()]
            for item in directories:
                item.chmod(0o500)
            try:
                with self.assertRaises(BackupError):
                    store.backup(b'synthetic write failure')
            finally:
                for item in directories:
                    item.chmod(0o700)

    def test_wrong_password_and_missing_snapshot_fail(self):
        with tempfile.TemporaryDirectory() as directory:
            store = EncryptedStore(Path(directory))
            store.init()
            with self.assertRaises(BackupError):
                store.restore()
            store.backup(b'synthetic')
            store.password.write_text('wrong', encoding='ascii')
            with self.assertRaises(BackupError):
                store.restore()

class ProvenanceTests(unittest.TestCase):
    def test_resolved_binary_and_hash_are_reported(self):
        import hashlib
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as directory:
            binary = Path(directory) / 'restic'
            binary.write_text('#!/bin/sh\necho restic-test-version\n')
            binary.chmod(0o700)
            with patch('encrypted_restore_drill.shutil.which', return_value=str(binary)):
                store = EncryptedStore(Path(directory))
                provenance = store.provenance()
            self.assertEqual(provenance['path'], str(binary.resolve()))
            self.assertEqual(provenance['sha256'], hashlib.sha256(binary.read_bytes()).hexdigest())
            self.assertEqual(provenance['version'], 'restic-test-version')

class InterruptionTests(unittest.TestCase):
    def test_signal_during_repository_cleanup_is_deferred(self):
        import encrypted_restore_drill as module
        import contextlib
        import io
        import os
        import signal
        from unittest.mock import patch
        for signum in (signal.SIGINT, signal.SIGTERM):
            with self.subTest(signal=signum):
                original = tempfile.TemporaryDirectory
                paths = []
                instances = []
                class InterruptedDirectory(original):
                    def cleanup(self):
                        paths.append(self.name)
                        instances.append(self)
                        os.kill(os.getpid(), signum)
                        return super().cleanup()
                class FakeDocker:
                    def call(self, *args, **kwargs):
                        return subprocess.CompletedProcess(args, 0, b'synthetic', b'')
                class FakeDrill:
                    def __init__(self):
                        self.docker = FakeDocker()
                        self.report = {}
                    def create(self, role): return role
                    def sql(self, *args): pass
                    def cleanup(self): self.report['cleanup_verified'] = True
                class FakeStore:
                    def __init__(self, directory): pass
                    def init(self): pass
                    def backup(self, data): pass
                    def restore(self): return b'synthetic'
                    def provenance(self): return {'path': '/synthetic', 'sha256': 'x', 'version': 'fixture'}
                def interrupted(*_): raise KeyboardInterrupt
                previous = signal.signal(signum, interrupted)
                try:
                    output = io.StringIO()
                    with patch.object(module.tempfile, 'TemporaryDirectory', InterruptedDirectory), \
                         patch.object(module, 'Drill', FakeDrill), patch.object(module, 'EncryptedStore', FakeStore), \
                         contextlib.redirect_stdout(output):
                        with self.assertRaises(KeyboardInterrupt): module.run()
                    import json
                    receipt = json.loads(output.getvalue())
                    self.assertEqual(receipt['status'], 'failed')
                    self.assertTrue(receipt['cleanup_verified'])
                    self.assertTrue(paths)
                    self.assertFalse(Path(paths[0]).exists())
                finally:
                    signal.signal(signum, previous)
                    for path in paths:
                        shutil.rmtree(path, ignore_errors=True)


    def test_interrupt_or_storage_failure_during_backup_cleans_repository(self):
        import encrypted_restore_drill as module
        import contextlib
        import io
        import json
        import signal
        from unittest.mock import patch
        for trigger in (signal.SIGINT, signal.SIGTERM, 'storage'):
            with self.subTest(trigger=trigger):
                paths = []
                class FakeDocker:
                    def call(self, *args, **kwargs):
                        return subprocess.CompletedProcess(args, 0, b'synthetic', b'')
                class FakeDrill:
                    def __init__(self): self.docker, self.report = FakeDocker(), {}
                    def create(self, role): return role
                    def sql(self, *args): pass
                    def cleanup(self): self.report['cleanup_verified'] = True
                class FailingStore:
                    def __init__(self, directory):
                        paths.append(Path(directory))
                        (Path(directory) / 'repository').mkdir()
                    def provenance(self): return {'path': '/synthetic', 'sha256': 'x', 'version': 'fixture'}
                    def init(self): pass
                    def backup(self, data):
                        if trigger == 'storage': raise BackupError('synthetic storage failure')
                        os.kill(os.getpid(), trigger)
                def interrupted(*_): raise KeyboardInterrupt
                signals = (signal.SIGINT, signal.SIGTERM)
                previous = {sig: signal.signal(sig, interrupted) for sig in signals}
                output = io.StringIO()
                try:
                    with patch.object(module, 'Drill', FakeDrill), patch.object(module, 'EncryptedStore', FailingStore), contextlib.redirect_stdout(output):
                        with self.assertRaises((KeyboardInterrupt, BackupError)): module.run()
                    self.assertEqual(json.loads(output.getvalue())['status'], 'failed')
                    self.assertTrue(json.loads(output.getvalue())['cleanup_verified'])
                    self.assertTrue(paths)
                    self.assertFalse(paths[0].exists())
                finally:
                    for sig, handler in previous.items(): signal.signal(sig, handler)
                    for path in paths: shutil.rmtree(path, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
