#!/usr/bin/env python3
"""Synthetic encrypted backup drill; never connect to existing databases or repositories."""
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import subprocess
import tempfile
import time

from restore_drill import Drill, DrillError, FIXTURE, ASSERTIONS


class BackupError(DrillError):
    pass


class EncryptedStore:
    def __init__(self, directory):
        self.root = Path(directory)
        self.repo = self.root / 'repository'
        self.password = self.root / 'password'

    def call(self, *args, data=None):
        env = {'PATH': os.defpath, 'HOME': str(self.root), 'RESTIC_PASSWORD_FILE': str(self.password),
               'RESTIC_REPOSITORY': str(self.repo), 'RESTIC_CACHE_DIR': str(self.root / 'cache')}
        try:
            result = subprocess.run([shutil.which('restic') or 'restic', *args], input=data, stdout=subprocess.PIPE,
                                    stderr=subprocess.PIPE, env=env, timeout=120)
        except (OSError, subprocess.TimeoutExpired) as error:
            raise BackupError('restic unavailable or timed out') from error
        if result.returncode:
            raise BackupError('encrypted backup operation failed')
        return result.stdout

    def init(self):
        fd = os.open(self.password, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w', encoding='ascii') as password:
            password.write(secrets.token_hex(32))
        self.call('init')

    def backup(self, dump):
        self.call('backup', '--stdin', '--stdin-filename', 'synthetic.dump', data=dump)
        self.call('check', '--read-data')

    def restore(self):
        self.call('check', '--read-data')
        return self.call('dump', 'latest', 'synthetic.dump')


def run():
    drill = Drill()
    started = time.monotonic()
    try:
        drill.docker.call('info', '--format', '{{.ServerVersion}}')
        with tempfile.TemporaryDirectory(prefix='iwrite-encrypted-synthetic-') as directory:
            store = EncryptedStore(directory)
            store.init()
            source = drill.create('source')
            drill.sql(source, FIXTURE)
            drill.sql(source, ASSERTIONS)
            dump = drill.docker.call('exec', source, 'pg_dump', '-U', 'postgres', '-d', 'drill',
                                     '--format=custom', '--no-owner', '--no-acl').stdout
            store.backup(dump)
            restored = store.restore()
            if hashlib.sha256(dump).digest() != hashlib.sha256(restored).digest():
                raise BackupError('restored dump integrity mismatch')
            target = drill.create('target')
            drill.docker.call('exec', '-i', target, 'pg_restore', '-U', 'postgres', '-d', 'drill',
                              '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', data=restored)
            drill.sql(target, ASSERTIONS)
            drill.report['dump_sha256'] = hashlib.sha256(dump).hexdigest()
            drill.report['restic_version'] = store.call('version').decode().strip()
            drill.report['status'] = 'passed'
    except BaseException:
        drill.report['status'] = 'failed'
        raise
    finally:
        try:
            drill.cleanup()
        except BaseException:
            drill.report['status'] = 'failed'
            raise
        finally:
            drill.report['elapsed_seconds'] = round(time.monotonic() - started, 3)
            drill.report['finished_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
            print(json.dumps(drill.report, sort_keys=True))


if __name__ == '__main__':
    import argparse
    argparse.ArgumentParser(description=__doc__).parse_args()
    def interrupted(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, interrupted)
    try:
        run()
    except (Exception, KeyboardInterrupt):
        raise SystemExit(1)
