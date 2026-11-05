import unittest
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


if __name__ == '__main__':
    unittest.main()
