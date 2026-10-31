#!/usr/bin/env python3
"""Synthetic only: no connection strings, existing resources or real backups."""
import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import tempfile
import time
import uuid

DOCKER_SELECTORS = ('DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH')
LABEL = 'org.iwrite.restore-drill'
IMAGE = 'postgres:16-alpine'
FIXTURE = """
CREATE TABLE workspace (id integer PRIMARY KEY, name text NOT NULL);
CREATE TABLE book (id integer PRIMARY KEY, workspace_id integer NOT NULL REFERENCES workspace(id),
                   title text NOT NULL, UNIQUE (workspace_id, id));
CREATE TABLE scene (id integer PRIMARY KEY, workspace_id integer NOT NULL, book_id integer NOT NULL,
                    body text NOT NULL, revision integer NOT NULL CHECK (revision > 0),
                    FOREIGN KEY (workspace_id, book_id) REFERENCES book(workspace_id, id));
INSERT INTO workspace VALUES (1, 'Synthetic A'), (2, 'Synthetic B');
INSERT INTO book VALUES (10, 1, 'Synthetic book A'), (20, 2, 'Synthetic book B');
INSERT INTO scene VALUES (100, 1, 10, 'Synthetic scene alpha.', 2), (200, 2, 20, 'Synthetic scene beta.', 1);
"""
# Independent expected rows and FK/check negative controls, not a count-only check.
ASSERTIONS = """
DO $$ BEGIN
 IF (SELECT jsonb_agg(to_jsonb(w) ORDER BY id) FROM workspace w) IS DISTINCT FROM
    '[{"id":1,"name":"Synthetic A"},{"id":2,"name":"Synthetic B"}]'::jsonb THEN
    RAISE EXCEPTION 'workspace data differs'; END IF;
 IF (SELECT jsonb_agg(to_jsonb(b) ORDER BY id) FROM book b) IS DISTINCT FROM
    '[{"id":10,"workspace_id":1,"title":"Synthetic book A"},{"id":20,"workspace_id":2,"title":"Synthetic book B"}]'::jsonb THEN
    RAISE EXCEPTION 'book data differs'; END IF;
 IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM scene s) IS DISTINCT FROM
    '[{"id":100,"workspace_id":1,"book_id":10,"body":"Synthetic scene alpha.","revision":2},{"id":200,"workspace_id":2,"book_id":20,"body":"Synthetic scene beta.","revision":1}]'::jsonb THEN
    RAISE EXCEPTION 'scene data differs'; END IF;
 BEGIN
   INSERT INTO scene VALUES (300, 2, 10, 'Synthetic invalid relation', 1);
   RAISE EXCEPTION 'cross-workspace FK missing';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
   INSERT INTO scene VALUES (300, 1, 10, 'Synthetic invalid revision', 0);
   RAISE EXCEPTION 'revision check missing';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
   INSERT INTO book VALUES (30, 999, 'Synthetic orphan');
   RAISE EXCEPTION 'workspace FK missing';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
"""


class DrillError(RuntimeError):
    pass


class Docker:
    def call(self, *args, data=None, check=True, output=None):
        env = {key: value for key, value in os.environ.items() if key not in DOCKER_SELECTORS}
        result = subprocess.run(
            ['docker', '--host=unix:///var/run/docker.sock', *args], env=env,
            input=data, stdout=output if output is not None else subprocess.PIPE,
            stderr=subprocess.PIPE, timeout=120,
        )
        if check and result.returncode:
            # Do not forward daemon/SQL stderr into evidence or logs.
            raise DrillError(f'Docker {args[0]} failed (exit {result.returncode})')
        return result


class Drill:
    def __init__(self, docker=None):
        self.docker = docker or Docker()
        self.run_id = uuid.uuid4().hex
        self.owned_names = []
        self.report = {'run_id': self.run_id, 'image': IMAGE, 'synthetic_only': True,
                       'started_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                       'timings_seconds': {}, 'cleanup_verified': False,
                       'storage': 'fresh tmpfs only', 'network': 'none'}

    def create(self, role):
        name = f'iwrite-restore-{self.run_id}-{role}'
        if self.docker.call('container', 'ls', '-aq', '--filter', f'name=^/{name}$').stdout.strip():
            raise DrillError('Fresh container name already exists; refusing reuse')
        # Intent recorded before create: a failed/ambiguous create is covered too.
        self.owned_names.append(name)
        self.docker.call('create', '--rm', '--name', name, '--label', f'{LABEL}={self.run_id}',
                         '--network', 'none', '--tmpfs', '/var/lib/postgresql/data:rw,noexec,nosuid,size=256m',
                         '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', '--env', 'POSTGRES_DB=drill', IMAGE)
        metadata = json.loads(self.docker.call('inspect', name).stdout)[0]
        self.report['image_id'] = metadata.get('Image', 'unknown')
        mounts = metadata['Mounts']
        planned_tmpfs = metadata['HostConfig'].get('Tmpfs', {})
        if (metadata['Config']['Labels'].get(LABEL) != self.run_id
                or metadata['HostConfig']['NetworkMode'] != 'none'
                or any(m['Type'] != 'tmpfs' for m in mounts)
                or '/var/lib/postgresql/data' not in planned_tmpfs):
            raise DrillError('Container isolation check failed')
        self.docker.call('start', name)
        mounts = json.loads(self.docker.call('inspect', name).stdout)[0]['Mounts']
        if any(m['Type'] != 'tmpfs' for m in mounts):
            raise DrillError('Running container storage isolation check failed')
        filesystem = self.docker.call('exec', name, 'stat', '-f', '-c', '%T', '/var/lib/postgresql/data').stdout.strip()
        if filesystem != b'tmpfs':
            raise DrillError('PostgreSQL data filesystem is not tmpfs')
        self.report.setdefault('tmpfs_verified_roles', []).append(role)
        deadline = time.monotonic() + 60
        while self.docker.call('exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'drill', check=False).returncode:
            if time.monotonic() >= deadline:
                raise DrillError('Fresh PostgreSQL readiness timed out')
            time.sleep(0.25)
        version = self.docker.call('exec', name, 'psql', '-U', 'postgres', '-d', 'drill', '-Atc',
                                   'SHOW server_version_num').stdout.strip()
        if not version.startswith(b'16'):
            raise DrillError('PostgreSQL 16 required')
        return name

    def sql(self, name, sql, check=True):
        return self.docker.call('exec', '-i', name, 'psql', '-X', '-U', 'postgres', '-d', 'drill',
                                '-v', 'ON_ERROR_STOP=1', '-q', data=sql.encode(), check=check)

    def cleanup(self):
        # Signals must not abort mandatory resource removal or its verification.
        # Record interruption immediately, then propagate it after restoring handlers.
        received = []
        def defer(signum, _frame):
            self.report['status'] = 'failed'
            name = signal.Signals(signum).name
            if name not in received:
                received.append(name)
            self.report['interrupted_signals'] = list(received)
        previous = {}
        try:
            for signum in (signal.SIGINT, signal.SIGTERM):
                previous[signum] = signal.signal(signum, defer)
            self._cleanup()
        finally:
            for signum, handler in previous.items():
                signal.signal(signum, handler)
            if received:
                raise KeyboardInterrupt

    def _cleanup(self):
        errors = []
        for name in reversed(self.owned_names):
            try:
                found = self.docker.call('container', 'ls', '-aq', '--filter', f'name=^/{name}$',
                                         '--filter', f'label={LABEL}={self.run_id}').stdout.decode().split()
                # IDs discovered only by exact intended name AND this run's label.
                for container_id in found:
                    self.docker.call('rm', '-f', '-v', container_id)
            except Exception:
                errors.append('owned container removal failed')
        try:
            if self.docker.call('container', 'ls', '-aq', '--filter', f'label={LABEL}={self.run_id}').stdout.strip():
                errors.append('owned container remains')
            if self.docker.call('volume', 'ls', '-q', '--filter', f'label={LABEL}={self.run_id}').stdout.strip():
                errors.append('owned volume remains')
        except Exception:
            errors.append('cleanup verification failed')
        self.report['cleanup_verified'] = not errors
        if errors:
            raise DrillError('; '.join(errors))

    def measure(self, stage, action):
        started = time.monotonic()
        try:
            return action()
        finally:
            self.report['timings_seconds'][stage] = round(time.monotonic() - started, 3)

    def run(self):
        started = time.monotonic()
        try:
            self.docker.call('info', '--format', '{{.ServerVersion}}')
            # TemporaryDirectory is private (0700); binary dump is never printed/retained.
            with tempfile.TemporaryDirectory(prefix='iwrite-synthetic-restore-') as directory:
                source = self.measure('source_start', lambda: self.create('source'))
                self.sql(source, FIXTURE)
                self.sql(source, ASSERTIONS)
                dump = Path(directory) / 'synthetic.dump'
                def backup():
                    with dump.open('xb') as output:
                        os.chmod(dump, 0o600)
                        self.docker.call('exec', source, 'pg_dump', '-U', 'postgres', '-d', 'drill',
                                         '--format=custom', '--no-owner', '--no-acl', output=output)
                self.measure('dump', backup)
                self.report['snapshot_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
                self.sql(source, 'DELETE FROM scene WHERE id=100;')
                if self.sql(source, ASSERTIONS, check=False).returncode == 0:
                    raise DrillError('Deletion negative control did not fail')
                target = self.measure('deletion_target_start', lambda: self.create('deletion-target'))
                def restore(name):
                    self.docker.call('exec', '-i', name, 'pg_restore', '-U', 'postgres', '-d', 'drill',
                                     '--exit-on-error', '--single-transaction', '--no-owner', '--no-acl', data=dump.read_bytes())
                    self.sql(name, ASSERTIONS)
                self.measure('deletion_restore_and_assert', lambda: restore(target))
                # A deliberately destructive toy migration, never an app/Flyway migration.
                self.sql(target, 'ALTER TABLE scene DROP COLUMN body;')
                if self.sql(target, ASSERTIONS, check=False).returncode == 0:
                    raise DrillError('Bad migration negative control did not fail')
                recovered = self.measure('migration_target_start', lambda: self.create('migration-target'))
                self.measure('migration_restore_and_assert', lambda: restore(recovered))
                self.report['scenarios'] = ['accidental_deletion', 'destructive_synthetic_migration']
                self.report['status'] = 'passed'
        except BaseException:
            self.report['status'] = 'failed'
            raise
        finally:
            try:
                self.measure('cleanup', self.cleanup)
            except BaseException:
                self.report['status'] = 'failed'
                raise
            finally:
                self.report['elapsed_seconds'] = round(time.monotonic() - started, 3)
                self.report['finished_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())


def main(argv=None):
    argparse.ArgumentParser(description=__doc__).parse_args(argv)
    drill = Drill()
    def interrupted(*_):
        raise KeyboardInterrupt
    previous = signal.signal(signal.SIGTERM, interrupted)
    code = 0
    try:
        drill.run()
    except (Exception, KeyboardInterrupt) as error:
        code = 1
        drill.report['status'] = 'failed'
        drill.report['error'] = str(error) if isinstance(error, DrillError) else 'Drill interrupted or runtime failure; check local Docker and rerun.'
    finally:
        signal.signal(signal.SIGTERM, previous)
        print(json.dumps(drill.report, sort_keys=True))
    return code


if __name__ == '__main__':
    raise SystemExit(main())
